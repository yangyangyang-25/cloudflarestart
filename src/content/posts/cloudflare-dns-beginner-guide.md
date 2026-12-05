---
title: "Cloudflare DNS Beginner Guide"
description: "How Cloudflare DNS actually behaves: proxy status, TTL, the records a static site needs, and how to verify each one from the terminal."
pubDate: 2026-06-07
modDate: 2026-12-04
author: "Jun Yang"
category: "DNS and Domains"
articleType: "pillar"
tags: ["DNS and Domains", "CloudflareStart"]
draft: false
seoTitle: "Cloudflare DNS Beginner Guide"
seoDescription: "How Cloudflare DNS actually behaves: proxy status, TTL, the records a static site needs, and how to verify each one from the terminal."
---

Cloudflare DNS looks like a table of records and behaves like a table of records with one column that changes everything: the proxy toggle. A record with the proxy on resolves to a Cloudflare address and the request is forwarded; a record with it off resolves to whatever address you entered and the request goes straight there.

That single switch determines whether caching, security headers, Workers, and the WAF apply to a hostname. Most confusion about Cloudflare DNS comes from not knowing which state a record is in.

```bash
curl -s --max-time 8 https://cloudflarestart.pages.dev/robots.txt | head -5
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-dns-beginner-guide/evidence.png" alt="Terminal output showing DNS record resolution for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A resolver answer is the only view that includes the TTL and the proxy state as the outside world experiences them.</figcaption></figure>

## The records a static site actually needs

Four record types cover a static site, and most sites need three of them.

An **A record** at the apex pointing to the host's address, proxied. An **AAAA record** at the apex for IPv6, also proxied, if the host publishes an IPv6 address. A **CNAME** at `www` pointing to the apex, proxied. And optionally a **CNAME** for a verification or a third-party service, which usually must stay unproxied.

```text
Type   Name    Content                Proxy
A      @       192.0.2.1              Proxied
AAAA   @       2001:db8::1            Proxied
CNAME  www     example.com            Proxied
CNAME  _verify third-party.example     DNS only
```

The `@` symbol is the apex, the bare domain. A CNAME at the apex is not allowed by the DNS specification, which is why Cloudflare offers CNAME flattening rather than letting you create one — and why the A record is the usual choice at the apex.

## Understand what the proxy actually changes

With the proxy on, three things change at once, and each has consequences.

The **resolved address** becomes a Cloudflare anycast address rather than your origin. That is what allows caching and filtering, and it is also why an `nslookup` for a proxied hostname does not show your server.

The **TTL** becomes automatic, because Cloudflare manages the edge and can change addresses without waiting for resolvers. The TTL field is disabled in the dashboard for a proxied record, which surprises people who want to set it.

The **certificate** is issued by Cloudflare at the edge, which means the visitor sees a Cloudflare certificate for your domain rather than your origin's. That is fine and it means the origin's certificate is only used between Cloudflare and the origin.

With the proxy off, all three revert: the address is yours, the TTL is yours, and the certificate is whatever the origin presents.

## Decide the proxy state per hostname, not per zone

The proxy is a per-record setting, which means a zone can have both states at once. That is usually correct rather than a compromise.

Proxy the hostnames visitors use: the apex, `www`, and any custom domain the site serves. Leave unproxied the hostnames that must resolve to a specific third party: verification records, mail-related records, and anything where the third party checks the resolved address.

The rule that resolves most cases: if the record points at a service that inspects DNS, keep it unproxied. If it points at a server you control, proxy it.

## Verify from the terminal, not the dashboard

The dashboard shows what you configured. The resolver shows what the world sees, and the two disagree for the length of the TTL after a change.

```bash
# What the authoritative nameserver says
dig +short example.com @ns1.cloudflare.com

# What a public resolver says, after cache
dig +short example.com @1.1.1.1

# The full answer, including the TTL and whether it is a CNAME
dig example.com A +noall +answer

# Check a specific record type at a subdomain
dig www.example.com CNAME +short
```

Two things to look for. A proxied record returns a Cloudflare address in the `104.x` or `172.67.x` ranges, not your origin address. And the TTL on a proxied record is 300 or lower regardless of what you set, because the edge manages it.

## Understand the TTL you cannot set

For an unproxied record, TTL is the number of seconds a resolver may cache the answer. For a proxied record, Cloudflare sets it automatically, usually 300 seconds, and the dashboard field is read-only.

That matters when planning a migration. An unproxied record with a TTL of 86400 takes up to a day to change for some resolvers. A proxied record changes at the edge within minutes, because Cloudflare controls both the answer and the cache.

The practical consequence: proxied records are easier to migrate, and unproxied records should have their TTL lowered to 300 at least a day before a planned change.

## The three states a record can be in

When something does not work, identify the state first. Three possibilities, and each has a different fix.

**Proxied and correct.** The address resolves to Cloudflare, the edge forwards to the origin, and the page loads. Nothing to fix.

**Proxied and the origin is unreachable.** The visitor sees a Cloudflare error page (521, 522, 523) rather than a browser error. That is a specific signature: the edge is fine and the origin is not.

**Not proxied and the address is wrong.** The visitor sees a browser error or a connection timeout, because the request never reached Cloudflare. That is the state that looks like a DNS problem and is actually a record problem.

The error page itself distinguishes the cases. A Cloudflare-branded error means the request reached the edge; a browser-level failure means it did not.

## Decide whether to use Cloudflare as the registrar

Using Cloudflare for DNS does not require using it as the registrar, and the two decisions are independent.

Keeping the registrar elsewhere is fine and adds one step to a nameserver change: the registrar's panel holds the nameserver delegation, and Cloudflare's panel holds the records. Two places to look, and the delegation is the one that breaks first during a migration.

Using Cloudflare as the registrar removes that step and adds a dependency. For a small site the convenience usually wins, because the failure mode of split control is a nameserver change that was applied in one panel and not the other.

## Change the record, then wait for two caches

A DNS change is not one event. It is a propagation through two independent caches, and they expire on different schedules.

The **resolver cache** holds the answer for the record's TTL. Lowering the TTL to 300 a day before a change means most resolvers pick up the new answer within five minutes of the switch. Leaving it at 86400 means some visitors keep the old address for a day, and there is nothing to do but wait.

The **browser connection cache** is the one people forget. A browser that already opened a connection to the old address may reuse it for a while, and an operating system resolver may hold its own copy independent of the browser. Clearing the browser cache does not clear either.

That is why a migration "works for me but not for my colleague" for an hour after the switch. The two machines are reading different caches, and neither is wrong.

The practical rule: change the record during a low-traffic window, lower the TTL beforehand, and judge the result from a resolver that you know queried after the change rather than from your own browser. A `dig` against `1.1.1.1` is a better witness than a page reload.

## Verification

Check four things after any DNS change, in this order.

The record exists with the intended proxy state, confirmed in the dashboard. The authoritative nameserver returns the expected answer, confirmed with `dig @ns1.cloudflare.com`. A public resolver returns the same answer after the TTL, confirmed with `dig @1.1.1.1`. And the hostname serves the expected content over HTTPS, confirmed with a request that follows redirects.

```bash
curl -sI https://example.com | head -3
```

A `200` or a `301` to the canonical hostname means the chain works. A `522` means the edge cannot reach the origin, which is an origin problem rather than a DNS one.

## Limitations and recommendation

This guide covers the record types a static site needs. It does not cover DNSSEC, mail records, or the CNAME setup for a third-party SaaS, each of which has its own constraints and its own failure modes.

The recommendation is to decide the proxy state per hostname, verify with `dig` against both the authoritative server and a public resolver, and read the error page to tell an edge problem from an origin problem.

Continue with [CNAME setup](/blog/cloudflare-cname-setup/) and [DNS troubleshooting](/blog/cloudflare-dns-troubleshooting/).
