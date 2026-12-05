---
title: "Apex Domain Setup with Cloudflare"
description: "How to point a bare domain at a static host on Cloudflare: why the apex cannot be a real CNAME, how flattening works, and the record set that survives a redirect policy."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "DNS and Domains"
articleType: "tutorial"
tags: ["DNS and Domains", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Apex Domain Setup with Cloudflare"
seoDescription: "How to point a bare domain at a static host on Cloudflare: why the apex cannot be a real CNAME, how flattening works, and the record set that survives a redirect policy."
---

The apex is the bare domain, `example.com` without a subdomain. It is the hostname people type, the one printed on business cards, and the one DNS makes awkward to point at a hosted service.

The awkwardness is in the specification. A `CNAME` record cannot coexist with other records at the same name, and the apex always has other records — `NS`, `SOA`, and usually `MX`. So the apex cannot be a real alias, and pointing it at a host that gives you a hostname rather than an address requires a workaround.

```bash
curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" --max-time 8 https://cloudflarestart.pages.dev/
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-apex-domain-setup/evidence.png" alt="Terminal output showing apex resolution and redirect behaviour for this site" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The apex answer and the redirect chain together show whether the bare domain reaches the host and which hostname the site treats as canonical.</figcaption></figure>

## Three ways to point an apex somewhere

Cloudflare supports three approaches, and they differ in who resolves what.

**An A record to a fixed address.** The oldest approach. It works when the host publishes a stable IP, and it breaks when the host rotates addresses without telling you. Many static hosts publish an address range for exactly this purpose.

**CNAME flattening.** You create a `CNAME` at the apex, which the dashboard allows even though the specification does not. Cloudflare resolves the target at query time and returns an address, so the outside world sees an A or AAAA answer while your configuration stays an alias.

**An A record to the host's anycast range.** Some hosts publish a small set of addresses that are safe to hardcode. This is the most stable form of the A record approach and the one least likely to need maintenance.

For a static site on a host that gives you a hostname, flattening is the right default: the configuration expresses intent, and an address change on the host side does not require an edit.

## Create the record

The record set for a static site is small.

```text
Type    Name    Content                  Proxy     TTL
CNAME   @       project.pages.dev        Proxied   Auto
CNAME   www     example.com              Proxied   Auto
```

Two records, both proxied. The apex flattens to the host's address; `www` is a real `CNAME` pointing at the apex, which keeps one canonical name in the configuration.

If the host requires a verification record, it goes in as a `TXT` at a name the host specifies, and it stays unproxied because `TXT` records are never proxied.

A common mistake is creating an `A` record for the apex and a `CNAME` for `www` pointing at the host separately. That produces two independent paths to the host, and when the host changes one address the two hostnames diverge without any error.

## Decide which hostname is canonical

Both `example.com` and `www.example.com` will resolve, and one of them has to be canonical for search engines and for cookies.

The choice is mostly convention. An apex canonical is shorter and matches how people say the name; a `www` canonical keeps cookies scoped to a subdomain and makes it easier to point other subdomains at other services later.

Whatever you choose, the other hostname should redirect to it with a `301`, not serve the same content. Two hostnames serving identical content is a duplicate-content problem, and it also splits analytics between two properties.

On Cloudflare, the redirect belongs in a Redirect Rule or a Bulk Redirect rather than in the application, because the application never sees the request for the non-canonical hostname if the redirect happens at the edge.

## Understand what flattening does to verification

Flattening resolves the target when the query arrives, which means the answer depends on the target resolving. If the host's hostname stops resolving, the apex stops resolving, and the failure appears as an `NXDOMAIN` for a domain whose records look correct.

That is different from an A record, which keeps answering with a stale address even after the host has moved. A stale address produces a connection error; a broken flattening target produces a name error. The two failures look different in a browser and point at different causes.

The practical consequence: when the apex stops resolving, check the target hostname first, not the record. `dig` against the target is the fastest way to tell a host-side problem from a zone-side one.

```bash
dig +short example.com @1.1.1.1
dig +short project.pages.dev @1.1.1.1
```

If the second command returns nothing, the problem is upstream of your zone.

## What the certificate covers

A certificate issued for `example.com` does not automatically cover `www.example.com` unless the certificate request included both names. Cloudflare's universal certificate covers the apex and one level of subdomain, which is enough for `www` and not enough for `blog.eu.example.com`.

That matters when the apex is the canonical hostname and the redirect goes the other way. A visitor who types `www` hits a certificate that must be valid for `www` before the redirect can happen, because TLS completes before HTTP.

If the certificate does not cover a hostname, the browser shows an error rather than the redirect. That is the failure that makes a redirect rule look broken when the rule is fine.

## Verification

Check four things after creating the records.

The apex resolves to a Cloudflare address rather than the host's address, which confirms the proxy is on. `www` resolves through the `CNAME` and reaches the same content. A request to the non-canonical hostname returns a `301` to the canonical one, not a `200`. And the certificate is valid for both names, confirmed by a request that does not use `-k`.

```bash
curl -sI https://example.com | head -3
curl -sI https://www.example.com | grep -i '^location\|^HTTP'
```

A `301` with a `location` header naming the canonical hostname is the expected pair. A `200` on both means the redirect is missing and both hostnames are serving.

## Limitations and recommendation

This tutorial covers an apex on a host that provides a hostname. It does not cover apex records for a host that requires a fixed IP, mail records at the apex, or DNSSEC, each of which has separate constraints.

The recommendation is to use a flattened `CNAME` at the apex, point `www` at the apex rather than at the host, and redirect the non-canonical hostname at the edge. Verify the certificate covers both names before trusting the redirect.

Continue with [CNAME setup](/blog/cloudflare-cname-setup/) and the [DNS beginner guide](/blog/cloudflare-dns-beginner-guide/).
