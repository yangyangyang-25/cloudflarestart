---
title: "Content Security Policy Basics for Static Sites"
description: "Build a CSP that a static site can actually keep: the directives that matter, how to roll it out in report-only mode, and the two mistakes that silently disable it."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Security Headers"
articleType: "tutorial"
tags: ["Security Headers", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Content Security Policy Basics for Static Sites"
seoDescription: "Build a CSP that a static site can actually keep: the directives that matter, how to roll it out in report-only mode, and the two mistakes that silently disable it."
---

A Content Security Policy is a list of sources the browser is allowed to load from. It is the only header that limits what an injected script can do, and it is also the header most likely to break a working page when written in one pass.

For a static site the policy is usually short. The difficulty is not writing it, it is knowing which directives are actually enforced and which ones the page quietly depends on.

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-csp-basics/evidence.png" alt="Terminal output showing the served content security policy header for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The served header is the policy the browser enforces; a policy in the repository that never reaches the response enforces nothing.</figcaption></figure>

## Start from the resources the page loads

Four categories cover a static site: scripts, styles, images, and fonts. Each has a directive, and each has a default that is too permissive.

`script-src` is the important one. A static site's own JavaScript is same-origin, so `'self'` is usually enough. Third-party analytics adds one host. Inline scripts — a theme initialiser, a hydration bootstrap — require either a hash, a nonce, or `'unsafe-inline'`, and the third option cancels most of the protection.

`style-src` is harder in practice. Component frameworks inline styles, and a static build cannot easily produce a nonce. `'unsafe-inline'` for styles is a common and defensible compromise, because style injection is a much weaker primitive than script injection.

`img-src` needs `data:` if the build emits inline SVG or small data URIs. `font-src` needs the font host if fonts are self-hosted under the same origin, which is the case for most modern builds.

## Write the policy from the actual output

The reliable way to write a first draft is to inspect what the built HTML references.

```bash
grep -o 'src="[^"]*"' dist/index.html | sort -u | head -20
grep -o 'href="[^"]*\.css"' dist/index.html | sort -u | head -10
```

The output names every external origin the page depends on. A policy built from this list has a much better chance of working on the first deploy than one copied from a template.

The draft for a typical site:

```text
default-src 'self';
script-src 'self' https://static.cloudflareinsights.com;
style-src 'self' 'unsafe-inline';
img-src 'self' data:;
font-src 'self';
frame-ancestors 'none';
base-uri 'self';
form-action 'self'
```

`frame-ancestors 'none'` replaces `X-Frame-Options` and lives inside the policy, which keeps framing control in one place. `base-uri` and `form-action` are cheap additions that close two injection paths the other directives do not cover.

## How directives inherit

CSP has a fallback mechanism, and it explains why a policy can look complete and still allow something.

`default-src` applies to every fetch directive that is not explicitly listed. If the policy sets `default-src 'self'` and nothing else, scripts, styles, images, and fonts are all restricted to the same origin. That is a reasonable starting point.

The moment a directive is listed, it stops inheriting. A policy with `default-src 'self'` and `script-src 'self' https://cdn.example.com` allows the CDN for scripts and keeps `'self'` for everything else. That is the intended way to loosen one category without loosening all of them.

Two directives do not inherit from `default-src` at all: `base-uri` and `form-action`. Leaving them out means no restriction, even when `default-src` is strict. That is why they appear explicitly in most well-written policies.

`frame-ancestors` also does not inherit, and it is the directive that controls who may embed your page. A policy that sets `default-src 'self'` and no `frame-ancestors` still allows framing by anyone.

The practical rule: list every directive that matters rather than relying on inheritance, because the exceptions are exactly the ones that protect against injection.

## Ship it in report-only mode first

`Content-Security-Policy-Report-Only` makes the browser report violations without blocking anything. That is the only safe way to discover what the page actually loads, because the list from `grep` misses resources injected at runtime.

A week of reports is usually enough. The pattern to look for is a repeated violation from a host you did not know about — a font CDN, a preview image service, an analytics beacon — and each one is either added to the policy or removed from the page.

The trap is shipping report-only and never promoting it. A report-only header protects nothing, and it is easy to forget because nothing breaks. Put the promotion in the same checklist as the deploy, or the policy becomes documentation.

## Two mistakes that disable the policy

**Two CSP headers on one response.** When a response carries two `Content-Security-Policy` headers, the browser enforces both, which is the intersection of the two policies. If one comes from `_headers` and another from a Transform Rule, the result is stricter than either and usually broken in a way that is hard to trace.

**`'unsafe-inline'` in `script-src`.** It allows every inline script, including an injected one, which is the exact case the header exists to prevent. If a page needs one inline script, a hash is the correct fix: the build can compute the digest and the policy can name it.

A third mistake is subtler: a policy that allows `https:` for scripts. It reads as "any HTTPS origin", which is barely better than no policy for the purpose of stopping injected script tags.

## Verification

Check three things after promoting the policy.

The served header is the enforcing variant and appears exactly once. A page load produces no console violations for the site's own resources. And a deliberately disallowed inline script is blocked, which proves the policy is being enforced rather than ignored.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -ci 'content-security-policy'
```

A count of one is the expected answer. A count of two means two layers are setting the header and the effective policy is the intersection.

## Limitations and recommendation

This tutorial covers a policy for a static content site. It does not cover nonce-based policies for server-rendered pages, `trusted-types`, or violation reporting endpoints, each of which needs infrastructure a static site may not have.

The recommendation is to derive the policy from the built HTML, ship it report-only for a week, then promote it and remove `'unsafe-inline'` from `script-src` wherever a hash will do. A policy nobody verified is a comment.

Continue with [security headers](/blog/cloudflare-security-headers/) and [HSTS setup](/blog/cloudflare-hsts-setup/).
