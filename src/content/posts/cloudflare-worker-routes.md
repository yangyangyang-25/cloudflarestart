---
title: "Cloudflare Worker Routes Explained"
description: "How Worker routes match a request, why the most specific pattern wins, what happens when the DNS record is not proxied, and how to attach a route without a conflict."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Workers Basics"
articleType: "tutorial"
tags: ["Workers Basics", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Worker Routes Explained"
seoDescription: "How Worker routes match a request, why the most specific pattern wins, what happens when the DNS record is not proxied, and how to attach a route without a conflict."
---

A route is the only thing that makes a Worker run for real traffic. Without one, the Worker exists at its `workers.dev` hostname and nowhere else, which is a useful staging surface and not a deployment.

The mechanics are simple: a route is a pattern of hostname and path, and Cloudflare evaluates patterns for a zone. The details are where people get stuck, because a route that looks correct can match nothing or match everything.

```bash
curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" --max-time 8 https://cloudflarestart.pages.dev/blog/cloudflare-worker-routes/
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-worker-routes/evidence.png" alt="Terminal output showing Worker route configuration and request matching" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A route is only effective on a proxied hostname, so the configuration and the DNS record have to be read together.</figcaption></figure>

## Pattern syntax in practice

A route is written as `hostname/path*`, where the hostname may start with `*.` and the path may end with `*`.

```text
example.com/*              every request on the apex
www.example.com/api/*      requests under /api on www
*.example.com/*            every subdomain, one level
```

Three properties are worth memorising.

The wildcard at the start of a hostname matches exactly one label. `*.example.com` matches `blog.example.com` and does not match `a.b.example.com`. A route for a nested name has to name it.

The path wildcard matches the rest of the path including slashes. `example.com/api/*` matches `/api/users/1` and not `/api`.

A route without a path is not valid; the pattern always includes something after the hostname.

## The most specific route wins

When several routes match a request, Cloudflare picks the most specific one rather than the first in the list. Specificity is measured by the length of the pattern, so a longer literal prefix beats a shorter wildcard.

That is the opposite of cache rules, which evaluate in order. Mixing the two mental models is a reliable source of "the wrong Worker ran" reports.

Two Workers cannot own the same pattern. Attempting to attach a route that another Worker already owns fails with a conflict, and the message names the existing Worker. The fix is to remove the old route rather than to add a more specific one, unless the intent is genuinely to split the path.

## The proxy is part of the route

A route only applies to traffic that reaches Cloudflare. An unproxied DNS record bypasses the edge entirely, so the Worker never runs and no invocation appears in the logs.

This is the most common reason a correctly configured route does nothing. The dashboard shows the route, the code is deployed, and `wrangler tail` shows nothing because the request never arrived.

```bash
dig +short example.com @1.1.1.1
```

An answer in the Cloudflare address ranges means the proxy is on. An answer that is the origin's address means the route cannot apply, regardless of the pattern.

## Workers Routes versus Custom Domains

There are two ways to attach a Worker to a hostname, and they differ in what they own.

A **route** attaches the Worker to a pattern on a zone that already exists in the account. The DNS record stays yours, the certificate is the zone's, and several routes can point at different Workers.

A **Custom Domain** attaches the Worker to a hostname it owns outright. Cloudflare creates the DNS record and the certificate, and the hostname cannot simultaneously serve a Pages project or another Worker.

For a site that is mostly static with one dynamic path, routes are the better fit: the static host keeps the hostname, and the Worker takes only the path it needs. For a Worker that serves an entire site, a Custom Domain is simpler and avoids a route that accidentally shadows the static assets.

## Local development does not use routes

`wrangler dev` serves the Worker on a local port and ignores the route configuration entirely. Every request to that port reaches the handler, whatever the pattern says.

That is convenient and misleading: a path that the Worker ignores in production is a path it will happily process locally, and a bug in the pattern is invisible until the deploy.

The way to test the pattern without deploying is a preview URL. `wrangler dev --remote` runs the Worker against the real edge with a generated hostname, and `wrangler versions upload` produces a preview that can be requested with the same paths production will see.

The cheapest habit is to assert the pattern in a test: take the URL you expect to match and the one you expect to miss, and check both against the deployed hostname after a deploy.

## Order of operations at the edge

A request passes through several layers, and the Worker's position among them is decided by the route.

The request arrives, the cache is consulted, the Worker runs if a route matches, and the response is cached according to the resulting headers. A Worker that runs before the cache can populate it; a Worker that runs after it can only modify what was returned.

That ordering explains a class of bugs where a Worker's header appears on a cached response but not on a fresh one, or the reverse. The fix is usually to make the Worker's output cacheable rather than to move the route.

## Verification

Check four things after attaching a route.

The route appears in the Worker's settings and names the expected pattern. A request to the pattern appears in `wrangler tail` with the expected status. A request outside the pattern does not appear, which confirms the pattern is not too broad. And the DNS record for the hostname is proxied.

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://cloudflarestart.pages.dev/
```

A `200` with no corresponding tail entry means the route is not matching, not that the Worker returned early.

## Limitations and recommendation

This tutorial covers routes on a zone in the same account. It does not cover Workers for Platforms, dispatch namespaces, or service bindings, each of which changes how a request is routed.

The recommendation is to write the narrowest pattern that covers the need, confirm the record is proxied, and use `wrangler tail` rather than the dashboard to confirm an invocation. A route is a claim about traffic, and the tail is the only proof.

Continue with the [Workers beginner guide](/blog/cloudflare-workers-beginner-guide/) and the [Worker Cache API](/blog/cloudflare-worker-cache-api/).
