---
title: "Cloudflare Workers Beginner Guide"
description: "A working model of Cloudflare Workers: the request lifecycle, what the runtime does not have, bindings, routes, and the deployment loop from the command line."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Workers Basics"
articleType: "pillar"
tags: ["Workers Basics", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Workers Beginner Guide"
seoDescription: "A working model of Cloudflare Workers: the request lifecycle, what the runtime does not have, bindings, routes, and the deployment loop from the command line."
---

A Worker is a JavaScript function that receives a request and returns a response. That is the whole product. Everything that surprises a beginner comes from the environment that function runs in, which is deliberately not Node.

There is no filesystem, no `process.env` populated from a shell, no long-lived memory you can rely on, and no server to keep warm. What replaces those things is a set of bindings: typed objects passed into the function that represent storage, secrets, queues, and other services.

Once you accept that the runtime is a sealed box with named holes in it, Workers become predictable. Before that, every error looks like a platform bug.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-workers-beginner-guide/evidence.png" alt="Terminal output showing a Worker module structure and deployment configuration" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A Worker project is small by construction: one entry module, one configuration file, and the bindings the code is allowed to touch.</figcaption></figure>

## The request lifecycle in five steps

The runtime receives a request at an edge location. It looks up which Worker is bound to that hostname and path. It starts an isolate, or reuses a warm one. It calls your `fetch` handler with the request and an environment object. It takes the response you return and sends it.

Five steps, and three of them have consequences worth knowing.

**Isolates, not containers.** A Worker runs in a V8 isolate rather than a container. Startup is measured in milliseconds, which is why there is no cold start problem in the usual sense. The trade-off is that the isolate can be discarded at any time, so module-level state is a cache, not storage.

**Location is where the request arrives.** The code runs near the visitor, not near your data. A Worker that queries a database in one region pays the latency of crossing to that region on every request. That is fine for a cache lookup and painful for a chatty query.

**One request per invocation.** No background work survives the response unless you use `waitUntil`. A `setTimeout` after the response is not guaranteed to run, which breaks code copied from a Node server.

## What the runtime does not have

The list is short and each item has a replacement.

No filesystem: static assets come from the assets binding or from R2. No `process.env`: secrets arrive as bindings on the environment object. No native modules: a package that depends on a binary will not run, which is why some npm libraries work and others fail at import time.

No raw TCP by default: `fetch` works, and database drivers that need a socket need a driver written for the runtime or an HTTP-based protocol. No `eval` of untrusted strings in the deployed environment, by policy rather than by accident.

The practical test before adding a dependency: does it touch the filesystem, a socket, or a native addon? If yes, it will not deploy unchanged.

```bash
# Packages that will not run on the edge, found before deploying
grep -R "require('fs')\|from 'fs'\|require('net')" node_modules/*/package.json 2>/dev/null | head -5 || echo "no direct fs usage in top-level packages"
```

## Configuration is code

The `wrangler.toml` file, or `wrangler.jsonc`, declares the name, the entry point, the compatibility date, and every binding. That file is the deployment.

The **compatibility date** is not decoration. It selects the runtime behaviour, including which Node APIs are emulated and how certain standards are interpreted. A Worker pinned to an old date behaves like the platform did on that date, which is how a deploy stays stable while the platform changes.

Bindings are declared, not imported. A KV namespace, an R2 bucket, a D1 database, a queue, and a secret all appear as properties on the second argument of the handler. If a binding is missing from the configuration, the property is `undefined` at runtime and the error is a type error rather than a helpful message.

```toml
name = "example-worker"
main = "src/index.js"
compatibility_date = "2026-01-01"

[vars]
SITE_NAME = "example"

[[kv_namespaces]]
binding = "CACHE"
id = "00000000000000000000000000000000"
```

## Routes decide whether the Worker runs at all

A Worker with no route is reachable only at its `workers.dev` hostname. A route attaches it to a pattern on a zone you control.

Patterns match on hostname and path, and the most specific pattern wins. A route of `example.com/*` catches everything; `example.com/api/*` catches a subtree. A Worker can also run before the cache or after it, and that ordering is a property of the route, not of the code.

The common beginner failure is a route that matches but a DNS record that is not proxied. An unproxied record bypasses Cloudflare entirely, so the Worker never sees the request and the dashboard shows no invocations.

## Secrets are not environment variables

The single most common first-week mistake is writing `process.env.API_KEY` and deploying. In the runtime that expression is either undefined or an emulated value that does not contain the secret, depending on the compatibility flags.

A secret is created with `wrangler secret put NAME` and arrives as a property of the environment object passed to the handler. The difference matters for two reasons: the secret never enters the repository or the bundle, and it is available to the code only through an argument, which makes it visible in a function signature rather than hidden in a global.

`vars` in the configuration file are different: they are plaintext, they are uploaded with the Worker, and they are visible in the dashboard. A value that would be embarrassing in a screenshot belongs in a secret, not in `vars`.

Local development reads secrets from a `.dev.vars` file that must be gitignored. A missing entry there produces a working production deploy and a broken local run, or the reverse, and the error message rarely names the missing key.

## Deploying is a three-command loop

The loop is `login`, `dev`, `deploy`, and it is worth learning from the CLI rather than the dashboard because the CLI shows what was uploaded.

`wrangler dev` runs the Worker locally with a simulated runtime, including local versions of KV and R2. `wrangler deploy` uploads the bundle and prints the routes it attached. `wrangler tail` streams live logs from the deployed version, which is the only practical way to debug a production-only failure.

```bash
npx wrangler deploy --dry-run --outdir dist
```

A dry run prints the bundle size and the bindings without publishing. Bundle size is the number to watch: a Worker has a compressed size limit, and a dependency tree pulled in by a single import can cross it without any warning in the editor.

## When a Worker is the wrong tool

A Worker is the right tool for request rewriting, header injection, authentication checks, A/B routing, and small APIs over HTTP services.

It is the wrong tool for a long-running job, a scheduled batch over millions of rows, a process that needs a writable disk, or anything that expects to hold a connection open. Those needs are served by Queues plus a consumer, by Durable Objects for coordination, or by a container host.

The honest test: if the logic needs more than a few hundred milliseconds of CPU or more than one network hop to a database, the edge model is fighting the workload.

## Verification

Check four things after the first deploy.

The dry run prints a bundle under the size limit and the expected bindings. A request to the route returns the response your handler produced, confirmed with `curl`. `wrangler tail` shows the invocation with the expected `colo` and status. And a request to an unproxied hostname does not appear in the tail, which confirms the route is attached to the proxied record only.

```bash
curl -s -o /dev/null -w "%{http_code} %{time_total}\n" https://cloudflarestart.pages.dev/
```

## Limitations and recommendation

This guide covers the request and deployment model. It does not cover Durable Objects, Queues, or the details of the compatibility flags, each of which deserves its own reading.

The recommendation is to treat bindings as the only interface to the outside world, pin the compatibility date, and use a dry run to catch bundle size before it becomes a failed deploy. Those three habits cover the failures that look like platform bugs and are actually configuration.

Continue with [Worker routes](/blog/cloudflare-worker-routes/) and the [Workers Cache API](/blog/cloudflare-worker-cache-api/).
