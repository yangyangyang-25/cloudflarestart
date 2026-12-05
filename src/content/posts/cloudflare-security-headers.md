---
title: "Security Headers with Cloudflare"
description: "Which security headers a static site actually needs, what each one protects against, where to set them so they survive the cache, and how to verify the shipped response."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Security Headers"
articleType: "pillar"
tags: ["Security Headers", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Security Headers with Cloudflare"
seoDescription: "Which security headers a static site actually needs, what each one protects against, where to set them so they survive the cache, and how to verify the shipped response."
---

Security headers are the cheapest hardening available to a static site, and also the easiest thing to configure into a false sense of safety. A header set in the wrong layer never reaches the visitor; a header set too aggressively breaks the page; a header set once and never checked drifts out of date.

The useful way to approach them is by threat, not by alphabet. Each header answers a specific question about what the browser is allowed to do with your page, and the answer only matters if the header arrives on the response the browser actually uses.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-security-headers/evidence.png" alt="Terminal output listing response headers captured from this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The response header block is the only evidence that matters: a configuration panel shows intent, and the wire shows what shipped.</figcaption></figure>

## The four headers that carry most of the value

A static site with no user input has a small attack surface, and four headers cover most of it.

**`Content-Security-Policy`** restricts where scripts, styles, images, and frames may come from. It is the only header that meaningfully mitigates cross-site scripting, and the only one that routinely breaks a working page when written carelessly.

**`Strict-Transport-Security`** tells the browser to refuse plain HTTP for a period. It closes the window where a first request can be intercepted before the redirect to HTTPS.

**`X-Content-Type-Options: nosniff`** stops the browser from guessing a content type. Without it, a file served as `text/plain` can be interpreted as HTML in some contexts.

**`Referrer-Policy`** controls how much of your URL is sent to third parties. For a site that links out, this is the difference between leaking a full path and sending only the origin.

The rest — `X-Frame-Options`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` — are worth adding when the site uses frames, device APIs, or cross-origin popups, and are noise otherwise.

## Where to set them so they actually ship

There are three layers that can add a header, and they are not equivalent.

**The origin build** writes headers into `_headers`, a plain text file that Pages reads. This is the right layer for a static site: the header is versioned with the content, reviewed in the same diff, and cannot drift from the deployment.

**A Worker** can rewrite headers per request. This is the right layer when the header depends on the path, the user, or a feature flag.

**A Transform Rule in the dashboard** can add a header at the edge. This is the layer people reach for first and the one that is easiest to forget, because it lives outside the repository and has no review.

The failure mode is duplication. A header set in both `_headers` and a Transform Rule arrives twice, and for `Content-Security-Policy` two headers means the browser enforces the intersection, which is almost never what the author intended.

```text
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Strict-Transport-Security: max-age=31536000; includeSubDomains
```

Two limits on the `_headers` file are worth knowing before writing one. It supports a small number of rules, and when two rules match the same path the more specific path wins rather than the one written first. That means a catch-all `/*` block is safe at the top of the file as long as every narrower block is genuinely narrower.

The file also applies only to responses served from the static output. A Pages Function's response bypasses it entirely, which is a common reason a header appears on every page except the one that needed it.

## Write a CSP that does not break the page

A CSP is a list of directives, and the practical approach is to start from what the page actually loads.

`default-src 'self'` covers most static sites. `img-src 'self' data:` allows inline data URIs, which many frameworks emit for small icons. `style-src 'self' 'unsafe-inline'` is usually necessary because component styles are inlined; removing it requires nonces or hashes, which a static build can generate but rarely does.

`script-src 'self'` is the directive worth protecting. Adding `'unsafe-inline'` to it removes most of the protection CSP offers, because an injected inline script is exactly what the header is meant to stop.

The workflow that works is report-only first. Send `Content-Security-Policy-Report-Only`, watch the violations for a week, then promote the policy to enforcing. A policy written in one pass and shipped enforcing will break something, and the breakage will be reported by a user rather than by a monitor.

## HSTS has a one-way door

`Strict-Transport-Security` is cached by the browser for the duration in `max-age`, and the browser will refuse plain HTTP for that host until the timer expires. There is no server-side way to undo it early.

That makes the rollout order matter. Start with a short `max-age`, confirm HTTPS works on every subdomain, then raise it. Adding `includeSubDomains` before every subdomain has a valid certificate locks out the ones that do not.

`preload` is a further commitment: it submits the domain to a list baked into browsers, and removal takes months. It is appropriate for a domain you intend to keep on HTTPS permanently, and inappropriate as a first experiment.

## The headers that are usually noise

Three headers get copied into every template and rarely earn their place.

`X-Frame-Options: DENY` prevents the page from being framed. A site with no interactive content gains little, and the same protection is available through the `frame-ancestors` directive, which is part of the CSP and therefore one header to review instead of two.

`Permissions-Policy` disables device APIs. For a site that requests none of them, the header documents an intention that the code already enforces by not calling the API. It becomes useful when a third-party script might call one, and that is a narrow case.

`Cross-Origin-Embedder-Policy: require-corp` is the most disruptive of the set. It blocks every cross-origin resource that does not opt in with CORP or CORS, which includes many images and fonts. It is required for `SharedArrayBuffer` and for nothing else a static site does.

The pattern behind all three: a header earns its place when it blocks something the page could otherwise be tricked into doing. A header that only restates the absence of a feature is a line to maintain without a threat to justify it.

## What these headers do not do

Security headers change browser behaviour. They do not authenticate users, rate limit requests, or protect an origin that is reachable directly.

If the origin address is public and not firewalled, an attacker can bypass the edge entirely and see the response without any of these headers. That is why the origin should accept traffic only from Cloudflare, through an authenticated origin pull or an IP allowlist.

They also do not protect against a compromised build. A header injected by the same pipeline that serves the page can be removed by the same pipeline. Headers reduce the impact of a class of bugs; they are not a trust boundary.

## Verification

Check four things, and check them on the deployed response rather than in the dashboard.

Every header you intended appears exactly once. The CSP is the enforcing variant, not the report-only one. `strict-transport-security` has the `max-age` you expect and no `preload` unless you meant it. And a page that loads third-party fonts or analytics still renders, which is the practical test that the CSP is not too tight.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -iE 'content-security-policy|strict-transport|x-content-type|referrer-policy'
```

A missing header on this output is a missing header, regardless of what the rules page shows.

## Limitations and recommendation

This guide covers headers for a static site served through Cloudflare. It does not cover cookie attributes, CORS configuration, or Subresource Integrity, each of which addresses a different problem.

The recommendation is to keep the header set in `_headers` beside the content, start the CSP in report-only mode, and roll HSTS out with a short `max-age` before committing to a long one. Verify with a request, not with a screenshot of a settings page.

Continue with [CSP basics](/blog/cloudflare-csp-basics/) and [HSTS setup](/blog/cloudflare-hsts-setup/).
