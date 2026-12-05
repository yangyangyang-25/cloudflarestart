---
title: "Cloudflare Cache Rules Guide for Beginners"
description: "How Cache Rules differ from the old Page Rules, how matching and priority work, and a two-rule configuration that covers a static site without purging on deploy."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Caching"
articleType: "tutorial"
tags: ["Caching", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Cache Rules Guide for Beginners"
seoDescription: "How Cache Rules differ from the old Page Rules, how matching and priority work, and a two-rule configuration that covers a static site without purging on deploy."
---

Cache Rules replaced Page Rules for cache behaviour, and the difference is not cosmetic. Page Rules applied one setting per URL pattern with a limited number of rules. Cache Rules match on a much wider set of request properties and express cache behaviour as a small group of settings that can be layered.

The practical benefit for a static site is that the three asset classes can be described precisely instead of approximated with a wildcard.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-cache-rules-guide/evidence.png" alt="Terminal output showing cache rule evaluation and asset paths for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. Rule design starts from the asset paths the build emits, because a rule can only match what actually exists in the output.</figcaption></figure>

## The three settings a cache rule controls

A rule has a match expression and an action, and the action is really three independent switches.

**Cache eligibility** decides whether the response may be stored at all. The options are to cache everything, to cache nothing, or to leave the decision to the origin's headers.

**Edge TTL** decides how long the edge keeps the copy. It can be set explicitly, or set to respect the origin, or set to bypass the cache entirely for that request.

**Browser TTL** decides what the edge tells the visitor's browser. It can be the same as the edge TTL, longer, shorter, or left to the origin.

Most misconfigurations come from setting eligibility without setting the TTLs, which produces a rule that stores a copy and then serves it for the platform default rather than the intended duration.

## Priority is first match, not best match

Rules evaluate in order and the first match wins. That is the opposite of how most firewall products behave, and it is the single most common source of surprise.

The consequence: a broad rule placed first shadows every specific rule after it. A "cache everything" rule at position one makes an asset rule at position two unreachable, and the dashboard gives no warning.

The layout that works is specific to general.

```text
1  http.request.uri.path matches "^/_astro/"        → eligible, edge 1y, browser 1y
2  http.request.uri.path matches "^/images/"        → eligible, edge 30d, browser 7d
3  http.request.uri.path matches "\\.html$"         → eligible, edge 5m, browser respect origin
4  (no rule)                                        → default behaviour
```

Order the list by how narrow the match is, not by how important the rule feels.

## Match on what the build actually emits

A rule written against an imagined path structure will silently do nothing. The paths come from the framework, and they are worth listing before writing an expression.

```bash
find dist -type f | sed 's|.*/||' | sed 's/.*\.//' | sort | uniq -c | sort -rn | head
find dist -type d -maxdepth 2 | sort | head
```

The first command shows which extensions dominate. The second shows the directory layout. For most static builds, hashed assets live under a single directory and everything else is HTML, which is exactly the split the two-rule configuration needs.

A site that emits unhashed CSS at a stable path needs a third rule with a shorter TTL, because a year-long cache on a file whose name never changes is a page that cannot be updated.

## What the cache key includes

Two requests that look identical to you may produce different cache keys, and the key is what the edge uses to decide whether a stored copy is reusable.

By default the key includes the hostname, the path, and the query string. It does not include cookies, headers, or the request method. That default is why a cached page can be served to a visitor who expected a personalised version: the edge saw the same key.

Three adjustments matter for a static site.

Ignoring a tracking query parameter keeps the cache effective when links carry campaign tags. Without it, every `?utm_source=` variant is a separate entry and a separate miss.

Varying on a cookie is necessary only when the response actually differs by cookie. Adding it without need multiplies the entries and drops the hit rate.

Including a header in the key is the bluntest tool and should be reserved for a genuine content negotiation case, such as serving a different format by `Accept`.

## Avoid the rule that caches HTML for a year

Caching HTML for a year is the fastest way to make a static site score well on a synthetic test and fail in production. The page cannot be updated without a purge, and a purge only clears the edge, not the browsers that already stored the copy.

If a long HTML TTL is genuinely required — a site that deploys once a quarter and serves enormous traffic — then the purge has to be part of the deploy pipeline, triggered on every build. Without that step, the cache is a stale-content generator.

The default that behaves well is a short edge TTL with `respect origin` for the browser, which lets the build's `Cache-Control` header do the work. The rule then only needs to make HTML eligible, not to decide its lifetime.

## What a rule cannot fix

A cache rule changes the edge's behaviour. It cannot make a non-cacheable response cacheable if the origin sends `Set-Cookie` or `private`, and it cannot vary a cached copy by cookie without an explicit cache key.

It also cannot help with a request that never reaches the edge. A DNS record that is not proxied bypasses every rule, and the dashboard will show no cache status at all.

## Verification

Check three things after saving a rule.

The rule order in the dashboard matches the intended specificity, with the narrowest first. A request to a hashed asset returns `cf-cache-status: HIT` on the second attempt with an `age` header. A request to an HTML page returns a short `max-age` and does not return `HIT` with a large `age`.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -i 'cf-cache-status\|cache-control'
curl -sI https://cloudflarestart.pages.dev/sitemap-index.xml | grep -i 'cf-cache-status\|age'
```

A rule that is saved but not matching shows up as `DYNAMIC` on a path you expected to be cached, which is the signal to check the expression rather than the TTL.

## Limitations and recommendation

This tutorial covers cache rules for a static site. It does not cover cache keys, Cache Reserve, or the interaction between rules and Workers, each of which changes behaviour in ways worth reading separately.

The recommendation is to write rules from the actual output tree, order them narrow to broad, and keep HTML on a short TTL with `respect origin`. A cache rule is a description of the build, and it should be revised when the build changes.

Continue with [cache setup for static sites](/blog/cloudflare-cache-static-site/) and [cache troubleshooting](/blog/cloudflare-cache-troubleshooting/).
