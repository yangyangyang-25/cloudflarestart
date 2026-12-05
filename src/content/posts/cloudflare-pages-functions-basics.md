---
title: "Cloudflare Pages Functions Basics"
description: "When a static site needs one dynamic route: how file-based Functions routing works, what a Function can and cannot do, and the moment a Worker is the better choice."
pubDate: 2026-12-05
modDate: 2026-12-05
author: "Jun Yang"
category: "Cloudflare Pages"
articleType: "tutorial"
tags: ["Cloudflare Pages", "Implementation"]
draft: false
seoTitle: "Cloudflare Pages Functions Basics"
seoDescription: "When a static site needs one dynamic route: how file-based Functions routing works, what a Function can and cannot do, and the moment a Worker is the better choice."
---

```bash
find src/pages -name "*.astro" | wc -l
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-pages-functions-basics/evidence.png" alt="Terminal output counting the static routes in this project" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A Functions directory sits beside these static routes rather than replacing them; the two are deployed together.</figcaption></figure>

A Pages project is static files plus, optionally, a `functions/` directory. The directory turns specific paths into Workers without changing how everything else is served.

That is the whole model, and it is worth understanding before adding a function, because the decision is not "add a backend" but "make one route dynamic".

## Routing is the file path

A file at `functions/api/contact.ts` handles requests to `/api/contact`. A file at `functions/index.ts` handles the root. A directory with a parameter, `functions/users/[id].ts`, captures a segment.

There is no router configuration. The path is the route, which makes the mapping obvious and makes a typo a 404 rather than a misconfiguration.

`onRequest` is the exported handler. It receives a context with the request, the environment, and helpers for responding with JSON or a redirect.

```ts
export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const body = await request.json();
  return Response.json({ ok: true, received: Object.keys(body).length });
};
```

The exported name selects the method. `onRequestPost` handles only `POST`; `onRequest` handles every method. A route that exports only `onRequestPost` returns `405` for a `GET`, which is the correct behaviour and a common surprise. A health check that sends a `GET` will report the endpoint as broken while the form works perfectly.

## What a Function can do

A Function is a Worker, so it has the Worker runtime: no filesystem, no long-lived memory, and bindings for storage and services.

That is enough for the things a static site usually needs: accepting a form submission, verifying a token, calling an API with a secret, returning a small JSON payload, or adding a header conditionally.

It is not enough for a long-running job, a database connection pool that outlives a request, or anything that needs to write to disk. Those are the cases where the answer is a different platform rather than a bigger Function.

## What it costs in latency

A Function runs on request, at the edge location nearest the visitor. For a route that does one fetch and returns, the added latency over a static file is the execution time plus the upstream call.

That is fine for a form endpoint called once per visit. It is not fine for a route that a page loads on every render, because the page becomes as slow as the function.

The practical rule: a Function should be a leaf. A page that needs three of them has a design problem, not a performance problem, and the fix is to build the data at deploy time or to move the composition into one endpoint.

## Bindings are declared, not imported

A Function reads configuration from `env`, which contains the bindings declared for the Pages project.

A KV namespace, an R2 bucket, a D1 database, and a secret all appear as properties. A missing binding is `undefined` at runtime rather than an error at build time, which is why the first test of a new Function should log the keys it expects.

```ts
if (!env.CONTACT_QUEUE) {
  return Response.json({ error: "binding missing" }, { status: 500 });
}
```

That check is worth keeping. A Function that fails with a clear message is debuggable; one that throws on `undefined.send` is not.

## When a Worker is better

Two situations point away from Functions.

The route needs to run before the static asset is served, or needs to intercept every request on the hostname. That is a Worker with a route, because a Function only handles the paths its files map to.

The project is mostly dynamic and only incidentally has static files. A Worker with an assets binding is the simpler shape, because the routing is code rather than a directory tree.

For a content site with one form endpoint, Functions are the right tool: they deploy with the site, share its domain, and require no separate routing.

The cost is coupling. A Function deploys when the site deploys, so a change to the endpoint is a change to the site, and a failed build blocks both. That is acceptable for one endpoint and annoying for a service with its own release cadence.

## Test locally before deploying

`wrangler pages dev dist` serves the built output with the Functions attached, which is the only local setup that matches production routing.

A unit test of the handler is useful and does not replace that check, because the failure mode of a Function is usually the route rather than the code: a file in the wrong directory, a method not exported, a binding not declared.

## Verification

Check four things after adding a Function.

The route returns the expected response for the method it exports. A request with a different method returns `405` rather than the handler's output. The binding the handler reads is present in the environment. And the static pages still load, which confirms the Functions directory did not shadow them.

```bash
curl -s -X POST https://example.com/api/contact -d '{}' -H 'content-type: application/json'
```

A `404` here usually means the file is not where the route expects, not that the code failed.

## Limitations and recommendation

This guide covers Pages Functions for a mostly static site. It does not cover Durable Objects, Queues, or the details of the Workers runtime, each of which has its own constraints.

The recommendation is to add a Function only for a route that genuinely needs one, keep it a leaf that does one thing, and check bindings explicitly. A static site with one endpoint is still a static site.

The thing to avoid is the slow expansion: one endpoint becomes three, then a session check on every page, and the project has become a server application that happens to serve static files. Each addition is cheap; the accumulation is not.

Continue with the [Pages beginner guide](/blog/cloudflare-pages-beginner-guide/) and the [Workers beginner guide](/blog/cloudflare-workers-beginner-guide/).
