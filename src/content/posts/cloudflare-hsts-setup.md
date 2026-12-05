---
title: "HSTS Setup in Cloudflare"
description: "Roll out Strict-Transport-Security without locking yourself out: max-age progression, when includeSubDomains is safe, and what preload actually commits you to."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "Security Headers"
articleType: "tutorial"
tags: ["Security Headers", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "HSTS Setup in Cloudflare"
seoDescription: "Roll out Strict-Transport-Security without locking yourself out: max-age progression, when includeSubDomains is safe, and what preload actually commits you to."
---

`Strict-Transport-Security` tells a browser that this hostname must only be reached over HTTPS, for a period measured in seconds. During that period the browser rewrites any `http://` request to `https://` before sending it, which closes the window where a first request can be intercepted.

The header is simple to send and difficult to withdraw. That asymmetry is the entire reason it deserves a rollout plan rather than a copy-pasted line.

```bash
grep -n -i 'strict-transport' public/_headers || echo "HSTS is not set in _headers"
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-hsts-setup/evidence.png" alt="Terminal output showing the strict transport security header and HTTPS response for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The header is only meaningful on an HTTPS response; a copy served over plain HTTP is ignored by the browser.</figcaption></figure>

## What the browser remembers

The browser stores the policy per hostname, with the `max-age` as an expiry. It applies to the exact hostname that sent the header, and to subdomains only when `includeSubDomains` is present.

Three consequences follow.

The policy survives a server-side change. Removing the header does not clear it; the browser keeps enforcing until the stored expiry passes. That is why a mistaken `max-age` of one year is a year-long commitment.

The policy is per browser profile, not per device or per account. A test in a clean profile proves nothing about what existing visitors have stored.

The policy is ignored on a response delivered over plain HTTP, which means the header cannot bootstrap itself. The first HTTPS visit is what installs it.

## Roll out in three steps

The safe progression has three stages, each of which can be stopped.

**Stage one: a short max-age.** Send `max-age=300` and confirm the site works over HTTPS on every hostname that will be covered. Five minutes is long enough to test and short enough to wait out if something breaks.

**Stage two: a longer max-age without subdomains.** Raise to `max-age=31536000` once the apex and `www` are confirmed. Leaving out `includeSubDomains` at this stage keeps an unready subdomain from being locked out.

**Stage three: subdomains, then preload if wanted.** Add `includeSubDomains` only after every subdomain serves a valid certificate. Add `preload` only if the domain will stay on HTTPS permanently.

```text
Strict-Transport-Security: max-age=300
```

Start with that single line. The temptation to ship the final value on day one is the reason most HSTS incidents happen.

## Check every subdomain before including them

`includeSubDomains` applies the policy to names that may not be served by Cloudflare at all: a mail host, an internal tool, a staging environment on a different provider.

```bash
for h in www blog docs mail status; do printf "%-8s " "$h"; curl -sI "https://$h.example.com" -o /dev/null -w "%{http_code}\n" || echo fail; done
```

Any hostname that fails here will be unreachable in a browser that has stored the policy, and the failure is a certificate error rather than a redirect. A subdomain pointing at a provider that only serves HTTP becomes permanently broken for those visitors.

The list to check is every name in the zone, not the ones you remember. A DNS export is the reliable source.

## What preload commits you to

The preload list is compiled into browsers. Being on it means a fresh browser profile enforces HTTPS for your domain before it has ever visited, which removes the first-visit window entirely.

The cost is removal. Taking a domain off the list requires a submission and a browser release cycle, measured in months. During that time the domain cannot serve plain HTTP to anyone.

Preload is appropriate for a domain whose entire purpose is a website and whose subdomains are all HTTPS. It is inappropriate for a domain used for mail, for internal services, or for anything that might need plain HTTP during a migration.

## Why the redirect still matters

HSTS removes the plain HTTP request only after a browser has stored the policy. A first-time visitor, a browser with a cleared profile, and a client that ignores the header all still make the plain request.

That first request is what the redirect handles. A `301` from `http://` to `https://` is not redundant with HSTS; it is the mechanism that covers the visits HSTS cannot.

The order matters too. If the redirect goes to a different hostname than the one that sent the header, the browser stores nothing for the original name, and the next plain request repeats the whole exchange. A redirect chain from apex to `www` to HTTPS is three round trips on a first visit and none of them installs a policy for the apex.

The combination that works: redirect on the same hostname, then serve the header on that hostname's HTTPS response. Both steps, in that order.

## Where to set the header

For a static site on Pages, `_headers` is the right place: the header ships with the deployment, is reviewed in the same diff, and cannot drift from the content.

The dashboard's HSTS toggle does the same thing at the zone level and applies to every hostname the zone serves, including ones you did not consider. That breadth is convenient for a single-site domain and dangerous for a domain with subdomains you do not control.

Setting both produces one header, because the platform merges them, but the effective `max-age` is the one from the stricter source. Two places to look is one place too many.

## Verification

Check four things after each stage.

The header appears on an HTTPS response and names the `max-age` you set. A plain HTTP request returns a `301` to HTTPS rather than content, which is the redirect the browser would skip on a subsequent visit. Every subdomain that will be covered resolves with a valid certificate. And the browser's stored policy, visible in the security panel, matches the header rather than an older value.

```bash
curl -sI https://cloudflarestart.pages.dev/ | grep -i strict-transport
```

If the header is missing here, the browser has nothing to store regardless of what the dashboard shows.

## Limitations and recommendation

This tutorial covers HSTS for a site served through Cloudflare. It does not cover certificate transparency, `CAA` records, or the interaction between HSTS and a redirect chain, each of which affects whether the first request is protected.

The recommendation is to start at five minutes, raise the value only after every hostname is verified, and treat preload as a permanent decision rather than a checkbox. The header protects against one specific attack and punishes impatience with a year of consequences.

Continue with [security headers](/blog/cloudflare-security-headers/) and the [production checklist](/blog/cloudflare-production-checklist/).
