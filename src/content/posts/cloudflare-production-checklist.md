---
title: "Cloudflare Production Checklist for Static Sites"
description: "A pre-launch checklist for a static site on Cloudflare: DNS, TLS, caching, headers, redirects, and the checks that catch a misconfiguration before a visitor does."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Security Headers"
articleType: "tutorial"
tags: ["Security Headers", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare Production Checklist for Static Sites"
seoDescription: "A pre-launch checklist for a static site on Cloudflare: DNS, TLS, caching, headers, redirects, and the checks that catch a misconfiguration before a visitor does."
---

A static site on Cloudflare has perhaps a dozen settings that can be wrong, and most of them fail quietly. A missing header does not break the page. A wrong cache TTL does not break the page. A redirect loop only appears when someone follows an old link.

This checklist is ordered by what a visitor experiences, from the name resolving to the bytes arriving. Each item has a check that produces evidence rather than a feeling.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-production-checklist/evidence.png" alt="Terminal output showing production readiness checks for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The checklist is executed against the built output, so a passing run is evidence about the deployment rather than about the repository.</figcaption></figure>

## Name resolution and TLS

The first four checks decide whether a request reaches the site at all.

The apex and `www` both resolve, and one redirects to the other with a `301`. A proxied record returns a Cloudflare address, which confirms the proxy is on and the cache and headers will apply.

The certificate is valid for every hostname served, including the non-canonical one, because TLS completes before the redirect. A certificate that covers only the apex produces an error on `www` rather than a redirect.

`http://` requests return a `301` to `https://` on the same hostname. A redirect that changes the hostname at the same time splits the HSTS policy and costs an extra round trip.

```bash
curl -sI http://cloudflarestart.pages.dev | head -3
```

## Redirects and canonical URLs

The second group decides what search engines index.

Every page has a canonical URL with the production hostname. A sitemap exists and its entries use that hostname rather than the `pages.dev` preview name. `robots.txt` allows crawling and points at the sitemap.

Old paths return `301` rather than `302`, and they point at a live page rather than at another redirect. A chain of two redirects is a slow page and a weak signal; the target should be final.

A `404` page exists and returns a `404` status. A site that returns `200` for a missing page is telling search engines that every URL is valid.

## Caching

The third group decides whether the site is fast without being stale.

Hashed assets return `cf-cache-status: HIT` on a second request with an `age` above zero. HTML returns a short `max-age` or `DYNAMIC`, never a long one. The `cache-control` header on HTML matches what the build wrote, which confirms the edge is respecting the origin.

A deploy changes the HTML and the asset filenames together. If a deploy changes only the HTML, the assets are not hashed and a long cache on them will serve old code.

## Headers and transport

The fourth group is hardening, and it is the group most often skipped.

`Strict-Transport-Security` is present with a `max-age` you chose. `X-Content-Type-Options: nosniff` is present. `Referrer-Policy` is set to something narrower than the default. `Content-Security-Policy` is present and enforcing, not report-only.

Compression is enabled for text responses, and the response carries `content-encoding: br` or `gzip`. A site without compression ships three times the bytes it needs to.

```bash
curl -sI -H 'Accept-Encoding: br' https://cloudflarestart.pages.dev/ | grep -i 'content-encoding\|content-security\|strict-transport'
```

## Content and metadata

The fifth group is what a crawler reads.

Every page has a unique title and description. Open Graph tags name the production URL, not `localhost`. The RSS feed validates and its channel title matches the site name. The sitemap contains no `404` entries and no preview hostnames.

Images have `alt` text and explicit dimensions, which prevents layout shift. Fonts are self-hosted or preconnected, and the page does not block rendering on a third-party request.

## The checks worth automating

Three of these are worth a script that runs on every deploy, because they are cheap and they catch regressions.

A request that asserts the status code of the homepage, the canonical tag, and the presence of the security headers. A crawl of the sitemap that asserts every entry returns `200`. And a check that the built output contains no `localhost` or `pages.dev` strings outside the intended places.

The rest are worth a quarterly review rather than a per-deploy gate, because they change when the platform changes rather than when the content does.

## Three failures this checklist catches

The items above are abstract until they map to something that actually happens. Three examples, each from a real class of mistake.

**The site is fast for the owner and slow for everyone else.** The owner's browser has the assets cached from local development; a first-time visitor downloads an uncompressed bundle because compression was never enabled. The `content-encoding` check is the one that catches it, and it has to be run with an `Accept-Encoding` header rather than from a browser that already negotiated.

**The new article does not appear for hours.** The HTML is cached with a long TTL because a rule was written for "everything" before the asset rules. The owner sees the new page because their browser revalidated; other visitors get the stored copy. The `cf-cache-status` and `age` checks on the HTML response catch it in one command.

**A subdomain stops resolving after a security change.** HSTS was rolled out with `includeSubDomains` before a staging host had a certificate. The apex is fine, the staging host is unreachable, and the error is a TLS failure that looks like a DNS problem. Checking every subdomain before enabling the directive is the step that prevents it.

Each failure shares a shape: the owner's environment hides the problem, and only a request from outside reveals it.

## Verification

Run the checklist against the production hostname, not the preview, and record the output rather than the impression.

```bash
for p in / /blog/ /sitemap-index.xml /robots.txt /rss.xml /missing-page; do printf "%-18s " "$p"; curl -s -o /dev/null -w "%{http_code}\n" "https://cloudflarestart.pages.dev$p"; done
```

The expected sequence is `200`, `200`, `200`, `200`, `200`, `404`. A `200` for the missing page means the 404 handling is wrong, and a `301` for the sitemap means a redirect rule is catching too much.

## Limitations and recommendation

This checklist covers a static site on Cloudflare Pages with a custom domain. It does not cover Workers routes, form handling, or analytics, each of which adds its own failure modes.

The recommendation is to run the checklist once before launch, automate the three cheap assertions, and repeat the full pass after any change to DNS, cache rules, or headers. A setting that is correct today is a setting that was verified today.

Continue with [security headers](/blog/cloudflare-security-headers/) and [cache setup](/blog/cloudflare-cache-static-site/).
