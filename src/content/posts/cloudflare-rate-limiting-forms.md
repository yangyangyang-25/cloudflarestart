---
title: "Rate Limiting a Static Site's Form Endpoint"
description: "A token stops bots, not floods. How to add rate limiting to a form endpoint, where the counter lives, and the failure mode that locks out real users."
pubDate: 2026-12-05
modDate: 2026-12-05
author: "Jun Yang"
category: "Security Headers"
articleType: "tutorial"
tags: ["Security Headers", "Implementation"]
draft: false
seoTitle: "Rate Limiting a Static Site's Form Endpoint"
seoDescription: "A token stops bots, not floods. How to add rate limiting to a form endpoint, where the counter lives, and the failure mode that locks out real users."
---

```bash
grep -n "form-action" public/_headers || echo "no form-action directive"
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-rate-limiting-forms/evidence.png" alt="Terminal output checking the form action directive in the headers file" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A form endpoint is a public URL; the header file documents where forms may submit, and the rate limit is what protects the endpoint itself.</figcaption></figure>

A static site's only writable surface is usually one endpoint: the form handler. It is public, it costs money to run, and it is the thing an attacker will find first.

A CAPTCHA raises the cost of an automated submission. It does not stop a script that solves it once and then posts a thousand times, and it does not stop a human with a grudge. That is the gap a rate limit fills.

## Count something that identifies the caller

A rate limit needs a key. Three are available, and each has a failure mode.

**IP address** is the simplest and the least precise. A household, an office, and a mobile carrier's NAT all share one, so a limit tuned for one person can lock out a hundred.

**A verified token** such as a Turnstile result is more precise but is issued per interaction, not per person, so it cannot count attempts over time.

**A form field**, such as the email address submitted, is precise and easy to rotate. It also lets an attacker vary the field to bypass the limit.

The practical combination is IP plus a short window: permissive enough that a shared address is not locked out, tight enough that a script cannot post hundreds of times a minute.

## Where the counter lives

A Worker has no persistent memory between requests, so the counter needs storage. Three options, in increasing order of effort.

**A KV namespace** with a key per IP and a TTL equal to the window. Reading and writing is eventually consistent, which means a burst can slip a few requests through. For a contact form, that is acceptable.

**A Durable Object** gives a strongly consistent counter per key, which is exact and adds a class of infrastructure to the project.

**A Rate Limiting binding**, where available, does the counting at the edge without a storage call. It is the least code and the least control.

For one form endpoint, KV is usually enough. The point is to stop a flood, not to enforce an exact quota.

## Reject early and cheaply

The order of operations decides how much work an attacker can cause.

The rate limit check should happen before parsing the body, before verifying a token, and before any fetch to another service. Each of those costs something, and a rejected request should cost almost nothing.

```ts
const key = `rl:${ip}:${Math.floor(Date.now() / 60000)}`;
const seen = Number(await env.RATE.get(key)) || 0;
if (seen > 5) return new Response("Too many requests", { status: 429 });
await env.RATE.put(key, String(seen + 1), { expirationTtl: 120 });
```

The bucket key includes the minute, so the counter resets without a cleanup job. A sliding window is more precise and more code; a fixed window is fine for a form.

## The failure mode that locks out users

A rate limit keyed on IP with a low threshold will block a shared network: a school, a coworking space, a mobile carrier. The user sees a `429` and has no way to understand why.

Three mitigations. Set the threshold high enough that a normal person cannot reach it, which for a contact form is a handful per minute. Return a `Retry-After` header so a client knows when to try again. And log the rejections with the key, so a support question can be answered with data.

A second failure is a limit that counts successful submissions rather than attempts, which lets an attacker burn through the endpoint by sending invalid payloads.

A third is a limit applied after the token verification. The verification is a network call to another service, so the endpoint pays for every request before deciding whether to reject it, which is the opposite of what a limit is for.

## What the limit does not cover

A rate limit per IP does not stop a distributed flood. It raises the cost and reduces the volume from any single source, which is what a small site can afford.

It does not validate content. A form that accepts a megabyte of text per submission needs a body size limit as well, or the storage cost arrives before the rate limit does.

It also does not distinguish a person from a script that solves the challenge. A determined attacker can stay under the threshold indefinitely, and the only signal is a slow trickle of submissions that look plausible until someone reads them.

And it does not replace a token. A bot that solves the challenge once can still post at the allowed rate, which is why the two controls are complementary rather than alternatives.

## Verification

Check four things after adding a limit.

A burst of requests above the threshold returns `429` rather than `200`. The response includes a `Retry-After` header. A normal single submission still succeeds. And the rejection happens before any expensive work, confirmed by the response time of a rejected request.

```bash
for i in 1 2 3 4 5 6 7; do curl -s -o /dev/null -w "%{http_code} " -X POST https://example.com/api/contact -d 'x=1'; done; echo
```

The sequence should show `200` for the first few and `429` for the rest, with the transition at the configured threshold.

## Limitations and recommendation

This guide covers rate limiting for a single form endpoint on a static site. It does not cover WAF rules, bot management, or limits applied at the CDN layer, each of which is configured outside the code.

The recommendation is to count per IP in a short window, reject before doing any work, and return `Retry-After` with the rejection. A limit that locks out a shared network is a worse outcome than the flood it prevents.

Continue with [Turnstile on a static form](/blog/cloudflare-turnstile-static-form/) and the [security headers guide](/blog/cloudflare-security-headers/).
