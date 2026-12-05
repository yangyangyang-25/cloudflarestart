---
title: "Deploy a Static Site to Cloudflare Pages"
description: "A complete deployment walkthrough: connect a repository, set the build, attach a domain, verify the result, and roll back a bad deploy without rebuilding."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Cloudflare Pages"
articleType: "tutorial"
tags: ["Cloudflare Pages", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Deploy a Static Site to Cloudflare Pages"
seoDescription: "A complete deployment walkthrough: connect a repository, set the build, attach a domain, verify the result, and roll back a bad deploy without rebuilding."
---

Deploying a static site to Pages takes about ten minutes, and most of that is waiting for the first build. The steps are the same for every framework; only the build command and output directory change.

What follows is the sequence, with the verification that belongs after each step rather than at the end. A deployment that is checked only when it is finished is a deployment where a wrong setting has three chances to hide.

<figure class="evidence-figure"><img src="/images/evidence/deploy-static-site-cloudflare-pages/evidence.png" alt="Terminal output showing a completed Pages deployment and its served pages" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A finished deployment is a manifest of files; the page count and the presence of the sitemap are what distinguish a real deploy from an empty one.</figcaption></figure>

## Connect the repository

Create a Pages project and connect a Git provider. Cloudflare installs a GitHub App or an equivalent integration, and the repository has to be visible to that installation.

A repository in an organisation often needs the App installed for the organisation rather than for the personal account, which is why a repository can be missing from the list while being visible in the browser.

Access is per repository, and it is worth granting only the ones that will deploy. A broader grant is a standing permission to read private code.

## Set the build

Three fields, and the values come from the framework.

```text
Framework preset   Astro
Build command      npm run build
Output directory   dist
```

The preset fills the command and directory and is a convenience, not a constraint. If the preset is wrong, the manual values override it.

Set the Node version explicitly at this point rather than after a failure. An environment variable `NODE_VERSION` with a major version is enough, and it belongs in the project settings rather than in a shell profile that the build container never reads.

The first build runs immediately. Its log is the most informative artefact of the whole process: it names the runtime, the install command, the build output, and the number of files uploaded.

## What the first build log tells you

The first log is worth reading in full because it reports four values that no other screen shows together: the Node version, the install command, the build command's exit status, and the number of files uploaded.

A file count of zero is a successful build with a wrong output directory. A file count far below the expected page count means the build wrote to a nested directory and only part of the output was picked up. A file count in the tens of thousands means an artefact directory was included by mistake, which will slow every deploy.

The log also names the branch and the commit. A deploy that appears to have run but shows the old content is often a deploy of a different commit than the one that was pushed.

## Attach the domain

Add the custom domain in the project's settings. If the zone is in the same account, the DNS record is created automatically and the certificate is issued within a few minutes.

If the zone is elsewhere, the project gives a `CNAME` target to add at the other provider. The certificate still issues from Cloudflare, but validation may take longer because it depends on the other provider's propagation.

Decide which hostname is canonical before attaching both. Attaching the apex and `www` without a redirect produces two hostnames serving identical content, which is a duplicate-content problem rather than a deployment problem, and it is easier to fix before indexing than after.

## Verify in the right order

Verification follows the request path: name, connection, status, content.

The hostname resolves to a Cloudflare address, which confirms the proxy. The certificate is valid for the hostname, confirmed by a request without `-k`. The homepage returns `200`. The HTML contains the production canonical URL. And the sitemap exists and names the production hostname.

```bash
curl -sI https://cloudflarestart.pages.dev/ | head -3
curl -s https://cloudflarestart.pages.dev/sitemap-index.xml | head -5
```

A `200` with a `pages.dev` canonical means the site's configured URL was never set to the custom domain. That is a content bug that appears only after the domain is attached, because before that the preview name was correct.

## Roll back without rebuilding

Every deployment is retained, and the dashboard can promote an earlier one. That is a pointer change, not a rebuild, so it takes seconds even for a large site.

The rollback is worth practising once before it is needed. A deploy that broke a page is not the moment to discover that the previous deployment was overwritten by a force push, or that the rollback button is in a menu nobody has opened.

For a deployment triggered by a merge, the safer sequence is usually to revert the commit and let the pipeline deploy the revert. That keeps the repository and the live site in agreement, which a dashboard rollback does not.

## What to check after the first week

Three signals are worth reading once real traffic arrives.

The cache hit ratio for static assets, which should be high and is the number that decides whether the site is cheap to run. The `4xx` rate, which reveals broken internal links and a missing `404` handling. And the build minutes consumed, which reveals a pipeline that deploys more often than the content changes.

A site that deploys on every push to a shared branch will burn its build quota on changes that never reach production. Restricting production deploys to the main branch is the fix, and it is a setting rather than a workflow change.

## Verification

Run the sequence end to end after the domain is attached, not just the homepage.

```bash
for p in / /blog/ /rss.xml /sitemap-index.xml /robots.txt; do printf "%-18s " "$p"; curl -s -o /dev/null -w "%{http_code}\n" "https://cloudflarestart.pages.dev$p"; done
```

Five `200`s mean the deployment is complete. A `404` for `rss.xml` means the feed was never generated, which is a build output problem rather than a routing one.

## Limitations and recommendation

This walkthrough covers a static deployment from a Git repository. It does not cover direct uploads, monorepo root settings, or Functions, each covered separately.

The recommendation is to set the runtime before the first build, verify in request order, and practise a rollback once. The deployment itself is the easy part; the verification is what makes it a deployment rather than an upload.

Continue with [build settings](/blog/cloudflare-pages-build-settings/) and the [production checklist](/blog/cloudflare-production-checklist/).
