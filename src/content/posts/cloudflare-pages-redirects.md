---
title: "Redirects on Cloudflare Pages"
description: "Why a redirect rule silently does nothing: the _redirects file's syntax, its precedence against static files, the 301 versus 302 decision, and how to test it."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Cloudflare Pages"
articleType: "troubleshooting"
tags: ["Cloudflare Pages", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Redirects on Cloudflare Pages"
seoDescription: "Why a redirect rule silently does nothing: the _redirects file's syntax, its precedence against static files, the 301 versus 302 decision, and how to test it."
---

A redirect that does not fire is usually a file that is not where the platform looks for it, or a rule that is shadowed by a real file at the same path.

Pages reads `_redirects` from the root of the output directory. In Astro that means `public/_redirects`, because `public/` is copied verbatim into `dist/`. A file placed at the repository root is not deployed and has no effect, and nothing in the build log mentions it.

```bash
sed -n '1,8p' public/_redirects
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-pages-redirects/evidence.png" alt="Terminal output showing redirect rules and their response status for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A redirect is only proven by the status code and the location header, not by the presence of the rule in the file.</figcaption></figure>

## The file format and its two traps

Each line is a source, a destination, and an optional status code.

```text
/old-page/    /new-page/    301
/blog/:slug   /posts/:slug  301
```

Two traps account for most failures.

A **trailing slash** is part of the match. `/old-page/` does not match `/old-page`, and the two are different paths to the platform. Writing the rule without the slash and linking to it with the slash produces a `404` that looks like the rule was ignored.

A **splat or placeholder** has to be used consistently. `/blog/:slug` captures one segment; `/blog/*` captures the rest of the path including slashes. Mixing them produces a destination that drops part of the URL.

Comments start with `#` and blank lines are ignored, which makes the file readable and is worth doing once it has more than a handful of rules.

Query strings are preserved by default. A redirect from `/search` to `/find` carries `?q=term` along, which is usually the desired behaviour and occasionally the reason a cached page reappears under a new path. A rule that needs to drop the query string has to name the destination without one and accept that the parameters are lost.

## Static files win unless forced

Pages serves a static file that exists at the requested path before consulting the redirect rules. That is the behaviour that makes a rule appear to do nothing when the old page is still in the output.

```text
/old-page/    /new-page/    301
```

does not fire if `dist/old-page/index.html` exists. The file is served, the visitor sees the old content, and the rule is inert.

The fix is to remove the old page from the build. In a static site generator that means deleting the source file or excluding it from the collection, not editing the rule.

The `200` status is the escape hatch: a rule with status `200` rewrites the request rather than redirecting it, and it takes precedence over a static file. That is useful for proxying a path to a function and confusing when used accidentally, because the browser keeps the old URL.

## 301, 302, and the cost of getting it wrong

A `301` is permanent and cacheable. A browser that receives one may keep it indefinitely, and some browsers keep it for the life of the profile.

That caching is not governed by the response's `cache-control`. The redirect is stored by the browser's navigation layer, which is why a `301` that pointed somewhere wrong during testing can survive a hard reload and a cleared cache in the usual sense.

That is why a `301` used during testing is dangerous: if the destination is wrong, the correction is invisible to anyone who already received the redirect. A `302` is the right status until the destination is confirmed.

For a path that has moved permanently and will not move again, `301` is correct and is what search engines expect. For an A/B test or a temporary landing page, `302` is correct and `301` will outlive the campaign.

## Chains, loops, and the third case

A redirect chain is a rule whose destination is itself redirected. It costs a round trip per hop and weakens the signal to search engines.

A loop is a chain that returns to the start, and the browser reports it as `ERR_TOO_MANY_REDIRECTS` after a fixed number of hops.

The third case is the one that is hard to see: a rule that redirects to a path which a Worker then redirects again. Neither file shows a chain, and the browser shows two hops. The fix is to check the destination with a request that follows redirects and count the `location` headers.

```bash
curl -sIL https://cloudflarestart.pages.dev/old-page/ | grep -iE '^HTTP|^location'
```

Two `location` headers mean one hop too many.

## Test with the status, not with the browser

A browser follows redirects and shows the destination, which hides the status and the hop count. The only reliable test is a request that does not follow.

```bash
curl -sI https://cloudflarestart.pages.dev/old-page/ | head -3
```

The expected output is a `301` with a `location` naming the destination. A `200` means the static file won, a `404` means the rule did not match, and a `308` means a platform-level redirect is handling the path before the file is read.

## Verification

Check four things after adding a rule.

The status is the one intended, not the platform default. The `location` names the final destination rather than another redirect. The destination returns `200`. And the old path no longer exists in the build output, so the rule is not competing with a file.

```bash
curl -sIL https://cloudflarestart.pages.dev/old-page/ | grep -cE '^HTTP'
```

A count of two is one redirect and a final response. A count above two is a chain worth collapsing.

## Limitations and recommendation

This article covers `_redirects` on Pages. It does not cover Redirect Rules configured in the dashboard, bulk redirects, or redirects that depend on a request header, each of which is a different mechanism.

The recommendation is to keep the file in `public/`, write the trailing slash exactly as the links do, delete the old page from the build, and test with `curl -I` rather than a browser. A redirect is a status code before it is a rule.

Continue with [deploying a static site](/blog/deploy-static-site-cloudflare-pages/) and [build settings](/blog/cloudflare-pages-build-settings/).
