---
title: "Cloudflare Pages Beginner Guide"
description: "What Cloudflare Pages actually does for a static site: the build pipeline, preview deployments, custom domains, and the limits that decide when it stops being enough."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Cloudflare Pages"
articleType: "pillar"
tags: ["Cloudflare Pages", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Pages Beginner Guide"
seoDescription: "What Cloudflare Pages actually does for a static site: the build pipeline, preview deployments, custom domains, and the limits that decide when it stops being enough."
---

Cloudflare Pages is two products wearing one name. The first is a static asset host on Cloudflare's edge network. The second is a build service that watches a Git repository, runs a command, and uploads whatever lands in an output directory.

Most beginners evaluate only the second half, because that is the half with a dashboard and a button. The half that determines whether a site stays fast and cheap is the first one: the assets are served from the edge cache, and the build service only decides what those assets are.

Understanding the split explains almost every surprise a new user hits, from a build that succeeds locally and fails in the dashboard to a deploy that shows the old page for a few minutes.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-pages-beginner-guide/evidence.png" alt="Terminal output listing the build configuration and generated asset tree for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The output directory is the entire contract between the build step and the host: anything outside it is not deployed, and anything inside it is public.</figcaption></figure>

## The build is a container, not your laptop

Pages runs the build in a container with a fixed image, a fixed Node version, and no access to your machine. That is the first source of divergence.

Three variables decide whether the build matches what you see locally.

The **Node version** is set by an environment variable, `NODE_VERSION`. Without it, the build uses the platform default, which moves over time. A project that pins Node 20 locally and builds on the default can fail on a dependency that requires a newer runtime, or produce different output from a bundler that changed behaviour between major versions.

The **install command** is `npm ci` when a lockfile is present, and `npm install` when it is not. `npm ci` fails hard when the lockfile and `package.json` disagree, which is the behaviour you want: a mismatch that installs silently locally becomes a broken deploy.

The **build command** is whatever you type into the dashboard, and it runs from the repository root. A monorepo needs a root directory setting, not a `cd` inside the command, because the cache and the file watcher both assume the root.

```bash
# The two settings that cause most first-deploy failures
node --version
grep -n '"packageManager"\|"engines"' package.json || echo "no runtime pin"
```

If `package.json` has no `engines` field and the dashboard has no `NODE_VERSION`, the build is running on an unspecified runtime. That is a deploy that will break on a date you did not choose.

## What a deployment actually is

A deployment is an immutable snapshot of the output directory plus a manifest. Two consequences follow, and both matter more than they sound.

**Rollbacks are free.** Every previous deployment keeps its assets, so rolling back is a pointer change rather than a rebuild. A bad deploy is recoverable in seconds even when the build itself takes four minutes.

**Every branch can have a URL.** Pages builds non-production branches and gives each one a preview hostname. A pull request gets a live URL before merge, which is the single most useful feature for content sites: you can read the article on a real device before it is public.

Preview deployments are public by default unless you enable access control. For a draft article that is a real leak, and the fix is either an access policy or a branch convention that keeps drafts out of the repository.

## Custom domains and the DNS record they create

Attaching a domain to a Pages project creates a DNS record in the same account, and the record type depends on the hostname.

A `www` hostname gets a `CNAME` pointing at the project's `pages.dev` name, proxied. An apex gets a flattened `CNAME`, because the DNS specification does not allow a real `CNAME` at the apex and Cloudflare resolves it internally instead.

The certificate is issued automatically and renewed automatically, which is the part that removes the most work compared with a VPS. It also means the certificate is not yours to export: if you later move off Pages, the certificate does not come with you.

One domain can serve one project. Two projects cannot share a hostname, and a hostname already attached to a Worker route will conflict. When a domain "will not attach", the usual cause is an existing record for the same name in the same zone.

## Caching is decided by the asset, not by you

Pages serves hashed assets with a long cache lifetime and unhashed entry points with a short one. The build output determines which is which, and the framework adapter determines the hashing.

For a plain static site, this is simple: `index.html` is revalidated, files under `_astro/` or `assets/` carry a content hash in the filename and are cached for a year. That is why a deploy appears instantly for new visitors and takes a few minutes for returning ones: their browser is holding the old HTML, and the old HTML points at old asset filenames that still exist.

This is also why you should not "fix" a stale page by purging everything. A purge of the HTML is enough, and purging assets forces every visitor to redownload files that did not change.

## The limits that decide when Pages stops being enough

The free tier allows 500 builds per month and one concurrent build. That is generous for a site that deploys on merge and tight for a repository that deploys on every push to a busy branch.

A deployment accepts up to 20,000 files and 25 MiB per file. A site with a large image library hits the file count before it hits the size limit, and the fix is to move images to R2 or to a resizing service rather than to compress harder.

Functions run as Workers, which means they inherit Worker limits: CPU time per request, no persistent filesystem, and a request body limit. A "Pages Function" is not a small server; it is a Worker with a file-based router.

When the site needs a database, a queue, or a long-running process, the answer is Workers with bindings rather than Pages with functions. Pages remains the right host for the static part, and the two can share a domain.

## When to choose Pages and when to choose something else

Choose Pages when the output is files, the build is reproducible, and the traffic is read-heavy. That covers most content sites, documentation, and marketing pages.

Choose Workers when a request needs to compute something the build cannot: authentication, per-user HTML, an API call to a private service.

Choose neither when the site needs a persistent process, a writable filesystem, or a database connection pool that outlives a request. Those are the cases where a container host is genuinely simpler, and forcing them into the edge model produces more moving parts, not fewer.

## Verification

Check five things after the first deploy, in this order.

The build log names the Node version it used. The output directory in the log matches the directory you configured. The deployed URL serves the page you expect, not a directory listing. The custom domain resolves and presents a valid certificate. And a second deploy of an unchanged commit reuses the build cache rather than reinstalling every dependency.

```bash
curl -sI https://cloudflarestart.pages.dev | head -5
```

A `200` with `cf-cache-status: HIT` or `MISS` means the edge answered. A `522` means the edge could not reach the origin, which for Pages usually means the project has no successful production deployment yet.

## Limitations and recommendation

This guide covers the static hosting path. It does not cover Pages Functions in depth, access control for preview deployments, or the build image's system dependencies, each of which has its own constraints.

The recommendation is to pin the Node version explicitly, treat the output directory as the contract, and read a deploy as an immutable snapshot rather than as a file sync. Those three habits prevent most of the failures beginners attribute to the platform.

Continue with [deploying a static site](/blog/deploy-static-site-cloudflare-pages/) and the [build settings reference](/blog/cloudflare-pages-build-settings/).
