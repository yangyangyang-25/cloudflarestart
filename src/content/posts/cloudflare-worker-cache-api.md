---
title: "Cloudflare Worker Cache API Basics"
description: "Use the Workers Cache API deliberately: how it differs from the edge cache, what a cache key does, and the two patterns that prevent stale responses in a Worker."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Workers Basics"
articleType: "tutorial"
tags: ["Workers Basics", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Worker Cache API Basics"
seoDescription: "Use the Workers Cache API deliberately: how it differs from the edge cache, what a cache key does, and the two patterns that prevent stale responses in a Worker."
---

The Cache API inside a Worker is `caches.default`, and it behaves like a small key-value store of HTTP responses rather than like the edge cache that serves your static assets.

The distinction matters because the two caches are separate. A response stored through the Cache API is not visible to the dashboard's purge by URL in every case, and a response cached by the edge is not automatically readable from the Worker's cache object.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-worker-cache-api/evidence.png" alt="Terminal output showing a Worker cache handler and its stored response" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The cache lookup and the store call are the two operations that matter; everything else in the handler is the fallback path.</figcaption></figure>

## The three operations

The API has `match`, `put`, and `delete`. There is no list, no inspection, and no TTL parameter.

```js
export default {
  async fetch(request, env, ctx) {
    const cache = caches.default;
    const hit = await cache.match(request);
    if (hit) return hit;

    const response = await fetch(request);
    if (response.ok) {
      const copy = new Response(response.body, response);
      copy.headers.set("Cache-Control", "public, max-age=300");
      ctx.waitUntil(cache.put(request, copy));
    }
    return response;
  },
};
```

Three details in that snippet carry the whole pattern.

`match` takes a request, and the request's URL and method are the key. A different query string is a different key, which is either what you want or a cache that never hits.

`put` requires a response whose body can be consumed. Cloning is necessary because the original is returned to the client.

`waitUntil` keeps the isolate alive long enough to finish the write. A `put` without it may be cancelled when the response is sent.

## TTL comes from the header, not the call

The Cache API has no expiry argument. The stored response's `Cache-Control` header decides how long the copy lives, and a response with no such header is stored according to the platform's default rather than forever.

That is why the snippet rewrites the header before storing. The origin's header may be `no-store`, which is correct for the origin and wrong for a Worker that has decided the content is cacheable.

Two directives are worth knowing here. `s-maxage` overrides `max-age` for shared caches, and the Worker cache is a shared cache. `stale-while-revalidate` lets a stored copy be served while a refresh runs, which is the cheapest way to keep a slow upstream from blocking a visitor.

## Key design decides the hit rate

The default key is the full URL. Three adjustments are common and each has a cost.

Normalising the query string — sorting parameters, dropping tracking ones — raises the hit rate and risks serving a response built for different parameters.

Using a synthetic key, such as a `Request` built from a canonical URL, decouples the cache from the incoming request. That is how a Worker caches an API response under a key that ignores headers the upstream does not use.

Including the method in the key is automatic, and `POST` responses are not cacheable through this API in practice. A cache in front of a mutation is a correctness bug.

## Two patterns that prevent staleness

**Serve stale, refresh behind.** Check the cache, return the stored copy immediately, and trigger a refresh with `waitUntil` when the copy is older than a threshold. The visitor never waits, and the next visitor gets the new version. The cost is that one visitor sees data one generation old.

**Version the key.** Include a build identifier or a schema version in the synthetic key. A deploy that changes the response shape bumps the version, and the old entries become unreachable rather than wrong. This is the pattern to use when the cached value is derived rather than fetched.

The pattern to avoid is caching a response that depends on a cookie or an authorization header under the plain URL key. The first authenticated visitor's response becomes everyone's response, which is a data leak rather than a stale page.

## Debugging a cache that never hits

A Worker cache that always misses has four usual causes, and each has a distinct signature.

The stored response was not cacheable. A `Set-Cookie` header, a `private` directive, or a `Vary: *` makes the entry unusable, and the `put` appears to succeed while nothing is retained.

The key changes on every request. A timestamp in the URL, a random query parameter, or a header included in a synthetic key produces a new entry each time. Logging the key is the fastest way to see it.

The `put` is not awaited. Without `waitUntil`, the isolate may terminate before the write completes, which produces intermittent hits that look like a cache with a very short TTL.

The response body was already consumed. Reading the body to inspect it before storing leaves nothing to store, and `put` stores an empty entry or throws.

A useful habit is to add a header on the hit path and one on the miss path, so the response itself reports which branch ran.

## What the Cache API cannot do

It cannot cache a streaming response that never completes, a response with a status other than `200` in most cases, or a response larger than the platform limit.

It cannot be purged by tag. There is no tag-based invalidation in this API, so a Worker that needs to invalidate a group of entries has to version the key or delete each entry it knows about.

It also does not share state across colos. A `put` in one location does not populate another, which is why the first request in a new region is always a miss.

## Verification

Check three things after adding a cache layer.

A second request to the same URL returns the stored copy, confirmed by a response header the Worker adds on a hit. A request with a different query string is a separate entry rather than a hit. And a request after the TTL expires goes back to the origin, confirmed by the absence of the hit marker.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -i 'cf-cache-status\|age'
```

A `HIT` here may come from the edge cache rather than from the Worker, which is why the Worker should add its own marker header rather than relying on the platform's.

## Limitations and recommendation

This tutorial covers the Cache API for a request handler. It does not cover Cache Reserve, tiered caching, or the interaction between a Worker cache and a cache rule, each of which changes which layer answers.

The recommendation is to rewrite `Cache-Control` before storing, keep the key explicit, and use `waitUntil` for every write. A cache in a Worker is a decision about correctness first and speed second.

Continue with [Worker routes](/blog/cloudflare-worker-routes/) and the [Workers beginner guide](/blog/cloudflare-workers-beginner-guide/).
