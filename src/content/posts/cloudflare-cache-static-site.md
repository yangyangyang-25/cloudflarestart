---
title: "Cloudflare Cache Setup for Static Sites"
description: "How to configure Cloudflare caching for a static site: what the edge caches by default, which files need a different rule, and how to verify a hit without guessing."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Caching"
articleType: "pillar"
tags: ["Caching", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Cache Setup for Static Sites"
seoDescription: "How to configure Cloudflare caching for a static site: what the edge caches by default, which files need a different rule, and how to verify a hit without guessing."
---

A static site is the easiest caching problem there is, and most Cloudflare setups still get it wrong. Not because the configuration is hard, but because the default behaviour is narrower than people assume and the dashboard does not show what was actually cached.

The useful mental model is a single question asked per request: does the edge have a copy, and is that copy allowed to be used for this request? Everything else — cache rules, TTLs, purge, `cf-cache-status` — is bookkeeping around that question.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-cache-static-site/evidence.png" alt="Terminal output showing cache status headers and asset inventory for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The asset tree is what the edge sees: hashed filenames can be cached for a year, and everything else has to be revalidated.</figcaption></figure>

## What Cloudflare caches without any configuration

By default, Cloudflare caches responses for a fixed list of file extensions. HTML is not on that list, and that single omission explains most of the confusion.

The default cacheable set covers images, fonts, stylesheets, scripts, and a handful of document types. A request for `/images/hero.webp` is cached. A request for `/` or `/blog/` is not, even though both are static files on disk.

That default is deliberate. HTML changes most often and is the file most likely to be personalised, so the platform treats it as dynamic until told otherwise. A static site owner has to opt in, and the opt-in is a cache rule rather than a page rule in the modern dashboard.

```bash
# What the edge thinks it can cache, by extension
grep -c 'index.html' dist/sitemap-0.xml 2>/dev/null || find dist -name '*.html' | wc -l
```

## Decide per asset class, not per site

Three classes of asset behave differently, and treating them the same is what produces stale pages or useless caching.

**Hashed build assets** — files whose name contains a content hash, such as `_astro/index.abc123.css`. These can be cached for a year with `immutable`, because a change to the file produces a new name. There is no invalidation problem.

**Unhashed media** — images, fonts, and PDFs that keep a stable path. These can be cached for a week or a month. A change to the file needs a purge, and that is acceptable because media changes rarely.

**HTML** — the entry point. Cache it for a short time, or not at all, and rely on revalidation. The cost of caching HTML badly is a visitor seeing last week's article, which is worse than an extra origin request.

A site that caches everything for a year will look fast in a synthetic test and be wrong in production. A site that caches nothing will be correct and slow. The three-class split is the compromise that is both.

## Write the rule that matches the split

Cache rules in the dashboard match on URL patterns and set three things: eligibility, edge TTL, and browser TTL.

A workable set for a static site is two rules.

The first matches the hashed asset path and sets a long edge TTL with browser TTL equal to edge TTL. The second matches HTML — either by extension or by the absence of one — and sets a short edge TTL with `respect origin` for the browser.

Order matters: the first matching rule wins in the modern rules engine, so the specific rule has to come before the general one. A rule set that puts "cache everything" first will swallow the asset rule and apply one TTL to both.

```text
Priority 1  Path matches  /_astro/*        Edge TTL 1 year    Browser TTL 1 year
Priority 2  Path ends in   .html or /      Edge TTL 5 min     Browser TTL respect origin
Priority 3  (default)                      No change
```

The `respect origin` setting is the one people skip. Without it, Cloudflare overrides the `Cache-Control` the build wrote, and the origin header becomes decorative.

## What the origin header should say

The edge respects what the build wrote only when the rule says `respect origin`, and that makes the origin header part of the configuration rather than a detail of the framework.

A workable set for HTML is `public, max-age=0, must-revalidate`. It tells every cache that the copy is storable but must be checked before reuse. The browser revalidates, gets a `304` when nothing changed, and the visitor sees a fresh page at the cost of one conditional request.

For hashed assets, `public, max-age=31536000, immutable` is correct precisely because the filename changes with the content. `immutable` tells the browser not to revalidate even on a reload, which is safe only under that naming guarantee.

`stale-while-revalidate` is the directive that buys the most for a content site: the edge serves the stored copy immediately and refreshes it in the background. A visitor never waits for the refresh, and the next visitor gets the new version.

The mistake to avoid is `no-store` on HTML as a blanket fix for staleness. It removes the page from every cache including the browser's back-forward cache, and turns a revalidation into a full download on every navigation.

## Understand what a purge can and cannot do

A purge removes copies from Cloudflare's edge. It does not remove copies from browsers, from intermediary proxies, or from a service worker. That distinction decides whether a purge fixes a stale page.

For HTML, a purge is usually enough, because the browser was told to revalidate.

For a hashed asset, a purge is almost never needed and almost never helps: the old file is still referenced by cached HTML somewhere, and removing it produces a 404 for that visitor.

For an unhashed image, a purge plus a changed filename is the reliable fix. Purging alone leaves the browser copy in place until its TTL expires.

There is also a rate limit on purge operations per day on the free plan, which is another reason not to purge on every deploy.

## Measure with the header, not with a feeling

`cf-cache-status` is the only trustworthy signal, and it appears on responses that passed through the edge.

`HIT` means the edge served a stored copy. `MISS` means it did not have one and fetched from the origin. `EXPIRED` means it had one and chose to revalidate. `BYPASS` means a rule excluded the request. `DYNAMIC` means the response was never eligible.

A page that shows `DYNAMIC` on every request is not cached at all, which is the default for HTML and the most common misdiagnosis: the site "feels" uncached because it is.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -i 'cf-cache-status\|cache-control\|age'
```

Run it twice. The second request is the one that tells you whether the first was stored.

## When caching makes a site worse

Caching is not free, and three situations make it a net loss.

A site that changes several times an hour cannot use a long HTML TTL without a purge pipeline, and building that pipeline costs more than the origin requests it saves.

A site that serves different content to logged-in and anonymous visitors must vary on a cookie or a header, and a misconfigured rule will serve one visitor's page to another. That is a correctness bug, not a performance trade-off.

A site with a build that emits non-deterministic output — timestamps in the footer, random IDs — produces a new HTML file on every build even when nothing changed, which defeats revalidation.

## Verification

Check four things, in this order, after any cache change.

The asset response carries `cf-cache-status: HIT` on the second request and an `age` header above zero. The HTML response carries either `DYNAMIC` or a short `max-age`, never a year. The `cache-control` header on the HTML matches what the build wrote, which confirms `respect origin` is in effect. And a purge of a single URL changes that URL from `HIT` to `MISS` without affecting other paths.

```bash
for p in / /blog/ /_astro/; do printf "%s " "$p"; curl -sI "https://cloudflarestart.pages.dev$p" | grep -i 'cf-cache-status' || echo none; done
```

## Limitations and recommendation

This guide covers cache rules for a static site behind Cloudflare's proxy. It does not cover Cache Reserve, tiered caching, or the Workers Cache API, each of which changes the economics rather than the correctness.

The recommendation is to split assets into hashed, unhashed, and HTML, write two rules in that priority order, and verify with `cf-cache-status` on a second request. A cache configuration you have not measured is a guess with a dashboard.

Continue with [cache rules in detail](/blog/cloudflare-cache-rules-guide/) and [cache troubleshooting](/blog/cloudflare-cache-troubleshooting/).
