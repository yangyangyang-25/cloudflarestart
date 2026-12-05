---
title: "Cloudflare Pages Astro Setup Guide"
description: "Deploy an Astro site to Cloudflare Pages: the build command, the output directory, the adapter question, and the three settings that break a first deploy."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Cloudflare Pages"
articleType: "tutorial"
tags: ["Cloudflare Pages", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Pages Astro Setup Guide"
seoDescription: "Deploy an Astro site to Cloudflare Pages: the build command, the output directory, the adapter question, and the three settings that break a first deploy."
---

Astro and Pages fit together well because both assume the output is a directory of files. The integration is mostly configuration: three fields in the dashboard, one runtime pin in the repository, and a decision about whether the site needs server rendering at all.

The last decision is the one that causes the most confusion, so it is worth stating plainly: a fully static Astro site needs no adapter. Adding one changes the deployment target and the failure modes.

```bash
grep -nE 'site|base|output' astro.config.mjs
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-pages-astro-setup/evidence.png" alt="Terminal output showing the Astro build output directory and generated pages" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The build log names the output directory and the page count, which are the two values the Pages configuration has to match.</figcaption></figure>

## The three dashboard fields

A Pages project created from a Git repository asks for a build command, an output directory, and optionally a root directory.

For an Astro site the values are:

```text
Build command      npm run build
Output directory   dist
Root directory     /            (or the package path in a monorepo)
```

Those three are correct for the default Astro setup, and they are correct for this site. The mistakes come from changing one without the other: a build command that outputs to `build` while the output field still says `dist` produces a deploy with no files and a successful build log.

The root directory matters in a monorepo. Setting it tells Pages where to install dependencies and where to run the command. A `cd packages/site && npm run build` inside the build command works locally and fails in Pages, because the install step ran at the repository root and the nested package has no dependencies installed.

## Pin the Node version

Astro 5 requires a modern Node runtime, and the platform default moves. A build that works today can fail after a platform update with an error inside a dependency rather than in your code.

Two ways to pin it, and either is sufficient.

An environment variable `NODE_VERSION` in the Pages project settings. Or an `engines` field in `package.json`, which Pages reads when the variable is absent.

```json
{
  "engines": { "node": ">=20" }
}
```

The `engines` field has the advantage of being in the repository, so a local checkout and a deploy agree. The environment variable has the advantage of being changeable without a commit. Setting both is fine as long as they do not contradict.

## Decide whether the site needs an adapter

An Astro site with no server-rendered routes builds to static HTML and needs nothing else. `output: "static"` is the default, and the adapter is unnecessary.

A site with a server endpoint, a form handler, or per-request rendering needs the Cloudflare adapter and a change to the output mode. That is a different deployment: the functions are Workers, the static assets are still static, and the build now produces both.

```bash
npx astro add cloudflare
```

The command edits the configuration and installs the adapter. The result builds a `_worker.js` alongside the assets, and Pages deploys both. The failure mode to know: an adapter added for one endpoint makes every route eligible for server rendering, and a page that used to be a static file may become a function invocation.

If the site is a content site, keep it static. A static page served from the edge cache is faster and cheaper than the same page rendered per request, and the difference is measurable.

## Configure the site URL before the first deploy

Astro uses `site` for canonical URLs, sitemap entries, and RSS links. If it is unset, the sitemap contains relative URLs and the canonical tags are missing, which is a problem that only shows up after indexing.

```js
// astro.config.mjs
export default defineConfig({
  site: "https://example.com",
});
```

Set it to the production hostname, not the `pages.dev` name, if a custom domain is the canonical one. A sitemap full of `pages.dev` URLs tells search engines to index the preview host.

The same value should match the `siteUrl` used by the site configuration, or the two will disagree in structured data.

## What the build cache reuses

Pages caches the dependency install between builds, keyed on the lockfile. That is why a second deploy of an unchanged commit finishes in seconds while the first took minutes.

Two things defeat it.

A build that writes outside the output directory — a script that generates files into `src/` — changes the input tree on every run and invalidates the cache. Generated files belong in the build output, not in the source tree.

A lockfile that is regenerated by the install step rather than respected by it. `npm ci` fails when the lockfile and `package.json` disagree, which surfaces the problem. `npm install` rewrites the lockfile silently and produces a different dependency tree than the one you tested.

The cache also does not include the Astro build output. Every deploy rebuilds every page, which is why a large site takes as long as its slowest page rather than as long as its changed pages.

## Set headers and redirects as files

Pages reads `_headers` and `_redirects` from the output directory. In Astro they live in `public/`, which copies them verbatim into `dist/`.

```text
# public/_headers
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
```

```text
# public/_redirects
/old-path/  /new-path/  301
```

Both files are part of the deployment and are reviewed with the content, which is the property that keeps edge configuration from drifting away from the repository.

## Verification

Check five things after the first deploy.

The build log shows the expected page count, not zero. The output directory in the log is `dist`. The deployed homepage returns `200` and the HTML contains the canonical URL with the production hostname. `sitemap-index.xml` exists and its entries use the production hostname. And a second deploy of an unchanged commit completes faster, which confirms the dependency cache is working.

```bash
curl -s https://cloudflarestart.pages.dev/sitemap-index.xml | head -5
```

A sitemap that names `pages.dev` instead of the custom domain means `site` was not configured or was configured after the build was cached.

## Limitations and recommendation

This tutorial covers a static Astro deployment. It does not cover the adapter's server rendering, image optimisation at the edge, or incremental builds, each of which has its own configuration.

The recommendation is to keep the site static unless a route genuinely needs a server, pin Node in the repository, and set `site` before the first production deploy. Those three steps prevent the failures that look like platform bugs.

Continue with [build settings](/blog/cloudflare-pages-build-settings/) and [deploying a static site](/blog/deploy-static-site-cloudflare-pages/).
