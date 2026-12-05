---
title: "Cloudflare Cache Troubleshooting"
description: "Diagnose a cache that never hits or never refreshes: read cf-cache-status, tell a rule from a header, and fix the four configurations that produce each symptom."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Caching"
articleType: "troubleshooting"
tags: ["Caching", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Cache Troubleshooting"
seoDescription: "Diagnose a cache that never hits or never refreshes: read cf-cache-status, tell a rule from a header, and fix the four configurations that produce each symptom."
---

Cache problems come in two directions. A site that never hits the cache is slow and expensive; a site that never misses is stale. Both produce a dashboard that looks configured, because the rule exists in both cases.

The `cf-cache-status` header is the instrument. It answers which branch the edge took, and the answer narrows the cause to a handful of settings.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-cache-troubleshooting/evidence.png" alt="Terminal output showing cache status values across several paths for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. Comparing several paths at once separates a rule that is wrong from a response that is ineligible.</figcaption></figure>

## Read the status before reading the rules

Five values matter, and each points somewhere different.

`HIT` means a stored copy was served. `MISS` means the edge did not have one and fetched from the origin, which is the expected first request. `EXPIRED` means a copy existed and the edge chose to revalidate. `BYPASS` means a rule excluded the request from the cache. `DYNAMIC` means the response was never eligible.

`DYNAMIC` on every request is the most common finding, and it usually means HTML: the default cacheable extension list does not include it. That is not a misconfiguration, it is the default, and the fix is a rule rather than a repair.

`BYPASS` points at a rule with cache eligibility set to bypass. `MISS` on every request, repeatedly, points at a response that cannot be stored.

## Symptom: the cache never hits

Four causes, in order of frequency.

The **response is not eligible**. A `Set-Cookie` header, `Cache-Control: private`, or `Vary: *` prevents storage. A framework that sets a session cookie on every response makes the whole site uncacheable, and the fix is at the origin.

A **rule matches the wrong path**. An expression written against `/_assets/` when the build emits `/assets/` matches nothing, and the site behaves as if no rule exists.

The **request never reaches the edge**. An unproxied DNS record bypasses Cloudflare, so no cache status appears at all.

The **key changes per request**. A query string with a timestamp, or a rule that varies on a header the client sends differently each time, produces a new entry for every request.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -i 'cf-cache-status\|cache-control\|set-cookie\|vary'
```

## Symptom: the cache never refreshes

Four causes, and the first is the one that hides.

The **TTL is longer than the publishing cadence**. A year on HTML is a page that cannot be updated without a purge, and a purge only reaches the edge.

A **rule with a long TTL matches more than intended**. Rules evaluate in order, so a broad rule placed first shadows the specific rule behind it. The dashboard shows both rules and no warning.

The **browser kept the copy**. Even a correct edge configuration cannot recall a copy a browser stored under a long `max-age`. The fix is a shorter browser TTL, not a purge.

A **service worker** served the page from its own cache. That cache is invisible to Cloudflare and survives a hard reload in some browsers. Unregistering it is the only reliable test.

## The browser panel shows a different answer

A `curl` request and a browser request are not the same request, and the difference explains a class of reports that cannot be reproduced from a terminal.

The browser sends `Accept-Encoding`, a `User-Agent`, and cookies. It may also send conditional headers that turn a `200` into a `304`, and it reuses connections in ways a fresh `curl` does not.

That is why a page can be stale in a browser and fresh in `curl` with no configuration error. The browser is serving its own copy, and the network panel will say `(disk cache)` or `(memory cache)` rather than showing a request at all.

The practical order is to check `curl` first and the browser second. If `curl` shows the new content and the browser does not, the edge and the origin are correct and the remaining cache is local. If both show the old content, the problem is upstream of both.

A third view is worth having: a request from a different network, which removes a corporate proxy or an ISP cache from the equation. Those caches are rare for HTTPS and common enough for a redirect chain that they are worth ruling out before editing a rule.

## Tell a rule from a header

A rule and an origin header can produce the same response, and the fix differs.

The header is visible in the response: `cache-control` names what the origin asked for. The rule is not visible in the response, only in the dashboard and in the resulting behaviour.

If the response header says `max-age=0` but the `age` is 3600, a rule is overriding the origin. If the header says `max-age=86400` and the `age` grows, the origin is the cause and the rule is irrelevant.

That single comparison resolves most cache disputes, because it separates what was asked for from what was applied.

## Verification

Check four things after a fix.

The asset path returns `HIT` on a second request with a growing `age`. The HTML path returns a short `max-age` and an `age` within it. A path outside the rule returns `DYNAMIC`, which confirms the rule is not too broad. And a deploy produces a new `age` of zero on the HTML within one minute.

```bash
for p in / /sitemap-index.xml /robots.txt; do printf "%-18s " "$p"; curl -sI "https://cloudflarestart.pages.dev$p" | grep -i 'cf-cache-status' | tr -d '\r'; done
```

Three different statuses are a sign the rules are discriminating. Three identical ones suggest a single catch-all rule.

## Limitations and recommendation

This article covers the edge cache for a proxied static site. It does not cover Cache Reserve, tiered caching, or the Workers Cache API, each of which adds a layer that the dashboard does not show.

The recommendation is to read `cf-cache-status` and `age` before changing a rule, compare the response header against the configured TTL, and test more than one path. A cache fix aimed at the wrong layer looks like a fix until the next deploy.

Continue with [cache rules](/blog/cloudflare-cache-rules-guide/) and [caching HTML safely](/blog/cloudflare-cache-html/).
