---
title: "Cloudflare Pages Build Settings Checklist"
description: "The build settings that decide whether a Pages deploy succeeds: command, output directory, root, runtime, environment variables, and the cache behaviour behind them."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Cloudflare Pages"
articleType: "tutorial"
tags: ["Cloudflare Pages", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Pages Build Settings Checklist"
seoDescription: "The build settings that decide whether a Pages deploy succeeds: command, output directory, root, runtime, environment variables, and the cache behaviour behind them."
---

A Pages build has six settings that matter, and five of them are strings you type once and forget. The sixth is the environment, which changes underneath you.

The checklist below is ordered by how often each setting causes a failure, starting with the ones that produce a successful build and an empty deploy.

```bash
node -e "console.log(JSON.stringify(require('./package.json').scripts, null, 2))"
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-pages-build-settings/evidence.png" alt="Terminal output listing build configuration values and generated output for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The configuration values are read from the repository so the checklist can be compared against what the platform will actually run.</figcaption></figure>

## Output directory: the contract

The output directory is where Pages looks for files to deploy. If it is wrong, the build succeeds and the site is empty or serves a directory listing.

Astro writes to `dist`. Next writes to `out` in static export mode and `.next` otherwise. Vite writes to `dist`. Hugo writes to `public`. VitePress writes to `.vitepress/dist`.

The value must be the directory that contains `index.html` at its root, not the parent and not a nested folder. A common error is pointing at `dist/assets`, which deploys the assets and no pages.

## Build command: one command, no shell tricks

The command runs in a non-interactive shell from the root directory. Chained commands work, but each link is a failure point and the log reports only the exit code.

```bash
npm run build
```

is preferable to

```bash
npm install && npm run build
```

because the platform already installs dependencies before running the command. Repeating the install doubles the build time and can rewrite the lockfile.

The command should be the same one used locally. A command that only exists in the dashboard is a build that cannot be reproduced.

## Root directory: for monorepos only

The root directory tells Pages where the project lives. For a single-package repository it is `/` or empty.

For a monorepo it is the package path, such as `apps/site`. Two consequences follow: dependencies are installed from that directory's lockfile, and the build command runs there. A `cd` inside the build command is not equivalent, because the install step still ran at the repository root.

If the repository has a workspace lockfile at the root, the root directory should stay at `/` and the build command should target the package, so the workspace resolution works as it does locally.

## Runtime: pin it or inherit a moving target

The build image ships several Node versions and selects one by `NODE_VERSION`, then by `engines`, then by a default.

```bash
node --version
cat .nvmrc 2>/dev/null || echo "no .nvmrc"
```

A repository with a `.nvmrc` but no `engines` field and no environment variable is not pinned for Pages. The `.nvmrc` is a convention for local tools; the platform does not read it.

The failure this produces is specific: a build that starts failing on a date nobody changed anything, with a syntax error in a dependency that requires a newer runtime.

## Environment variables: build time versus runtime

A variable set in the Pages project is available to the build. A variable needed by a Function is available at runtime only if it is also bound to the function's environment.

The distinction matters because a value read at build time is baked into the output. A public API base URL read during the build becomes a string in the HTML; changing it requires a rebuild. A secret read at runtime stays out of the output and can change without one.

Preview and production environments have separate variable sets. A preview deploy that cannot reach an API is usually missing a variable that exists only in production, and the fix is to define it for both scopes rather than to promote the preview.

## Preview and production are two configurations

Every setting above exists twice: once for production and once for preview deployments. They are edited in the same page but stored separately, and a value changed in one does not follow the other.

The failure this produces is a preview that builds differently from production. A different build command, a missing environment variable, or a different root directory produces a preview URL that looks right and proves nothing about the deploy that will go live.

The habit that prevents it: treat the production settings as the source of truth, and copy them to preview when they change rather than editing one and assuming the other follows. A preview is only a rehearsal if it runs the same configuration.

Branch-specific overrides are the exception. A preview branch that points at a staging API is intentional and should be documented, because it is also the reason a preview can pass while production fails.

## Build cache: what it does and does not cover

Pages caches dependencies between builds, keyed on the lockfile. It does not cache the framework's build output, so every deploy rebuilds every page.

Two habits keep the cache effective. Commit the lockfile, and do not run a command that rewrites it during the build. A build that runs `npm install` instead of respecting `npm ci` produces a different tree on every run and a cache that never hits.

The cache is also scoped per branch. A preview branch starts cold, which is why the first preview build is slower than the production build of the same commit.

## Verification

Check six things against the build log of a fresh deploy.

The log names the Node version. The install step reports `npm ci` rather than `npm install`. The build command matches the repository. The output directory in the log contains `index.html`. The deployed URL serves the homepage rather than a listing. And a rebuild of the same commit finishes faster, which confirms the cache.

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://cloudflarestart.pages.dev/
```

## Limitations and recommendation

This checklist covers a static build on Pages. It does not cover build image system dependencies, monorepo workspace protocols, or function bundling, each of which has separate documentation.

The recommendation is to keep the six settings in the repository where possible, pin the runtime explicitly, and read the first deploy's log line by line. A build setting is only correct if the log confirms it.

Continue with [Astro setup](/blog/cloudflare-pages-astro-setup/) and [deploying a static site](/blog/deploy-static-site-cloudflare-pages/).
