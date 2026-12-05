---
title: "Modify Headers with a Cloudflare Worker"
description: "Add, rewrite, and remove response headers in a Worker without breaking the body: the immutable-header rule, the status preservation trick, and how to test it."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Workers Basics"
articleType: "tutorial"
tags: ["Workers Basics", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Modify Headers with a Cloudflare Worker"
seoDescription: "Add, rewrite, and remove response headers in a Worker without breaking the body: the immutable-header rule, the status preservation trick, and how to test it."
---

Modifying a header in a Worker looks like three lines of code and fails in two specific ways: the response headers are immutable, and constructing a new response from the old body can drop the status or corrupt a streamed body.

Both failures are easy to avoid once you know the shape of the fix, and both are invisible until a header you added does not appear or a page returns the wrong status code.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-worker-headers/evidence.png" alt="Terminal output showing response headers modified by a Worker" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The header block after the Worker runs is the only evidence that the modification survived the response path.</figcaption></figure>

## Why the obvious version throws

A `Response` object's headers are guarded. Reading them is fine; setting one on a response that came from `fetch` throws a `TypeError` because the headers are immutable.

The fix is to build a new response that copies the body, the status, and the status text, and then mutate the new response's headers.

```js
const original = await fetch(request);
const response = new Response(original.body, original);
response.headers.set("X-Frame-Options", "DENY");
return response;
```

`new Response(body, init)` accepts a `Response` as the init object, which copies status, status text, and headers. That is the shortest correct form, and it is worth remembering because the longer form is easy to get wrong.

The longer form — `new Response(original.body, { status: original.status, headers: original.headers })` — drops `statusText` and loses the `webSocket` property on a 101 response. It also copies the headers into a mutable set, which is what you want, but the omission of `statusText` shows up in logs.

## Adding versus overwriting

`set` replaces a header. `append` adds a second one with the same name, which for most headers is a bug and for `Set-Cookie` is the only correct way to send two cookies.

```js
response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
response.headers.delete("X-Powered-By");
```

The `append` case is worth flagging because a Worker that adds a security header the origin also sets will produce two values. For `Content-Security-Policy` the browser enforces the intersection, and for `Cache-Control` the result depends on the cache. `set` is the safe default.

Removing a header is a real use case: a framework that advertises itself in `X-Powered-By` is telling an attacker which version to target, and the header is trivial to strip at the edge.

## Preserving the body

A response body is a stream and can be read once. Copying it into a new response is fine; reading it with `text()` and reconstructing it is not, because that buffers the whole body and breaks streaming for large responses.

```js
// Wrong for large or streamed responses
const text = await original.text();
return new Response(text, original);
```

The buffered version also drops the `Content-Length` consistency, because the string may differ in length from the bytes if the original was compressed.

The exception is when the Worker needs to modify the body itself, such as rewriting an HTML string. In that case buffering is unavoidable, and the header change should happen in the same pass so the two stay consistent.

## Request headers are a different object

The same immutability rule applies on the way in, and the fix is different because a request cannot simply be reconstructed with the same body.

A `Request`'s headers are immutable once the request has been constructed. To change one, build a new request from the old one and pass the modified headers explicitly.

```js
const headers = new Headers(request.headers);
headers.set("X-Forwarded-Host", new URL(request.url).host);
const forwarded = new Request(request, { headers });
const response = await fetch(forwarded);
```

`new Request(request, init)` copies the method, URL, and body, and applies the init overrides. That is the supported form; cloning the request and then setting a header throws for the same reason it does on a response.

One caveat: a request with a body can only be consumed once, and reconstructing it does not create a second copy. A Worker that reads the body and then forwards the request will forward an empty body unless it reconstructs the request from the buffered content.

## Order matters relative to the cache

A Worker that runs before the cache can change what gets stored; a Worker that runs after it can only change what is returned.

That ordering is a property of the route, not of the code. A header added by a Worker that runs after the cache is applied per response, which is fine. A header added before the cache becomes part of the stored object, and changing the Worker does not update the stored copies until they expire.

For security headers the second behaviour is usually what you want, because it keeps the header on the cached response rather than computing it per request. For a header that varies by user, the first behaviour is required, and caching has to be disabled for that route.

## Test the header, not the code

The only reliable test is a request to the deployed Worker with the response headers printed. A local `wrangler dev` run proves the code executes; it does not prove the route is attached or that a later layer did not overwrite the header.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -iE 'x-frame|referrer-policy|x-powered-by'
```

Three outcomes are possible for each header: present with the expected value, absent, or present twice. The second means the Worker did not run for that path; the third means two layers are setting it.

## Verification

Check four things after deploying a header change.

The header appears exactly once with the expected value. The response status is unchanged from before the Worker was attached. The body is byte-identical for a static page, confirmed by comparing a hash before and after. And a route that should bypass the Worker does not carry the header.

```bash
curl -s https://cloudflarestart.pages.dev/ | shasum | cut -c1-12
```

A changed hash on a page the Worker only touches headers means the body is being buffered or re-encoded somewhere in the chain.

## Limitations and recommendation

This tutorial covers response headers for a Worker in front of a static site. It does not cover request header modification, WebSocket upgrade responses, or `Set-Cookie` handling, each of which has its own constraints.

The recommendation is to construct the new response from the original as the init object, use `set` rather than `append`, and verify on the deployed route rather than locally. A header change is a one-line fix with a two-line failure mode.

Continue with [Worker routes](/blog/cloudflare-worker-routes/) and [security headers](/blog/cloudflare-security-headers/).
