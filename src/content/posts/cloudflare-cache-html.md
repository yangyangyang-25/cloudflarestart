---
title: "Cache HTML Safely on Cloudflare"
description: "Why HTML caching goes wrong and how to do it without serving stale articles: the directives that work, the purge that does not, and the check that catches it."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Caching"
articleType: "troubleshooting"
tags: ["Caching", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cache HTML Safely on Cloudflare"
seoDescription: "Why HTML caching goes wrong and how to do it without serving stale articles: the directives that work, the purge that does not, and the check that catches it."
---

The symptom is familiar: a new article is published, the build succeeds, the deploy is green, and visitors still see the previous version. The owner reloads and sees the new page, which makes the problem look intermittent rather than systematic.

The cause is almost always HTML cached longer than the content changes, and the reason the owner does not see it is that their browser has a different copy from everyone else's.

```bash
curl -sI --max-time 8 https://cloudflarestart.pages.dev/ | grep -i 'cache-control\|age' | tr -d '\r'
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-cache-html/evidence.png" alt="Terminal output showing HTML response headers and cache status for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The `age` header is the number that distinguishes a fresh copy from one the edge has been serving for hours.</figcaption></figure>

## Confirm the layer before changing anything

Three caches can hold the stale page, and they have different fixes. Identify which one before touching a rule.

The **browser cache** is per visitor. A hard reload in a clean profile shows the new page while a normal reload does not, which points here.

The **edge cache** is shared. A request with `cf-cache-status: HIT` and an `age` above the deploy time points here.

The **build output** is the origin. If the deployed HTML does not contain the new text at all, no cache is involved and the problem is the build or the deploy.

```bash
curl -s https://cloudflarestart.pages.dev/ | grep -c "expected phrase"
curl -sI https://cloudflarestart.pages.dev/ | grep -i 'cf-cache-status\|age'
```

The first command asks whether the origin has the content; the second asks whether the edge is serving a copy. Running both takes ten seconds and removes most of the guesswork.

## The directive that prevents the problem

HTML should be storable but revalidated. That is `public, max-age=0, must-revalidate`, or the slightly more forgiving `public, max-age=0, s-maxage=300`.

The `max-age=0` applies to the browser: it may keep the copy but must check before using it. The `s-maxage` applies to shared caches, which includes the edge, and allows a short window where a stored copy is served without a request to the origin.

`stale-while-revalidate` is the addition that makes this pleasant. The edge serves the stored copy immediately and refreshes it in the background, so a visitor never waits for a rebuild and the next visitor gets the new version.

What not to use: `no-store`, which removes the page from every cache and turns a cheap revalidation into a full download on every navigation.

## The purge that does not fix it

A purge clears the edge. It does not clear browsers, service workers, or intermediary proxies.

So a purge fixes a stale edge copy and does nothing for a stale browser copy. If the HTML was served with `max-age=86400`, the browser keeps it for a day regardless of how many times the edge is purged.

The reliable fix for an already-cached browser is a changed URL, not a purge. That is why a deploy pipeline that changes hashed asset filenames is trustworthy and one that does not is not.

There is also a purge rate limit on the free plan, which is another reason not to build a workflow that depends on purging every deploy.

## Recovering a page that is already stale

When a long TTL has already been served, the recovery has an order.

Purge the URL at the edge first. That removes the shared copy and makes the next request fetch from the origin, which confirms whether the origin has the new content at all.

Then check the browser. A visitor whose browser stored the page under a day-long `max-age` will not see the change until that expires or the URL changes. There is no server-side action that reaches that copy, and telling users to clear their cache is not a fix.

The durable recovery is a URL change for the affected pages, which a static site can do by changing the canonical path and redirecting the old one. That is heavy for one page and appropriate for a whole section.

After the recovery, change the directive that caused it. A purge without a TTL change leaves the same problem waiting for the next deploy.

## When a long HTML TTL is legitimate

There are cases where caching HTML for an hour is correct: a site that deploys rarely, serves very high traffic, and can tolerate an hour of staleness. In that case the purge has to be part of the deploy, triggered automatically, and the deploy has to be the only path to a content change.

The failure mode to watch for is a site that adopts a long TTL for performance and keeps a manual publishing workflow. The two are incompatible, and the symptom is a stale page that nobody can explain because the deploy looked successful.

## Verification

Check four things after adjusting the HTML cache.

The response carries `cache-control` with a short `max-age` and, if configured, a short `s-maxage`. The `cf-cache-status` is `MISS` or `DYNAMIC` on the first request after a deploy and `HIT` with a small `age` afterwards. The `age` never exceeds the intended TTL. And a change to the HTML appears for a clean-profile visitor within one TTL.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -i 'cache-control\|age\|cf-cache-status'
```

An `age` larger than the configured TTL means a different layer is caching, usually a rule that matches more than intended. An `age` that resets to zero on every request means nothing is being stored at all, which is the opposite problem and points at eligibility rather than duration.

## Limitations and recommendation

This article covers HTML caching for a static site behind Cloudflare's proxy. It does not cover service workers, which add a cache the edge cannot purge, or HTML served by a Worker, which follows the Worker's own headers.

The recommendation is to serve HTML with a zero browser TTL and a short shared TTL, purge only when necessary, and confirm the layer before changing a setting. Most stale-page reports are a browser copy, and no edge configuration can reach it.

Continue with [cache rules](/blog/cloudflare-cache-rules-guide/) and [cache troubleshooting](/blog/cloudflare-cache-troubleshooting/).
