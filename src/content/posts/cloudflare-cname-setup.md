---
title: "CNAME Setup with Cloudflare DNS"
description: "Create a CNAME record that points at a hosted service, understand why it must sometimes stay unproxied, and verify the chain from your zone to the target."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "DNS and Domains"
articleType: "tutorial"
tags: ["DNS and Domains", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "CNAME Setup with Cloudflare DNS"
seoDescription: "Create a CNAME record that points at a hosted service, understand why it must sometimes stay unproxied, and verify the chain from your zone to the target."
---

A `CNAME` record says "this name is an alias for that name". It is the only record type that expresses delegation without copying an address, which makes it the natural way to point a subdomain at a hosted service.

Cloudflare adds one wrinkle: the proxy toggle. A proxied `CNAME` stops being visible as a `CNAME` to the outside world, because the edge answers with its own address. That is usually what you want for a site and usually what breaks a service that verifies DNS.

```bash
curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" --max-time 8 https://cloudflarestart.pages.dev/blog/
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-cname-setup/evidence.png" alt="Terminal output resolving a CNAME chain from a subdomain to its target" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A CNAME answer names the target, which is the property that makes it safe to point at a host that may change addresses.</figcaption></figure>

## What a CNAME can and cannot do

Three rules constrain every `CNAME`.

It cannot exist at the apex alongside other records, which is why apex aliases need flattening. It cannot point at an IP address; the target must be a name. And it cannot be the target of a `CNAME` that loops back, which the dashboard will reject but a scripted API call will happily create.

Within those rules, a `CNAME` is the most maintainable record you can write. The target's operator can change addresses without notifying you, and your record keeps working because the resolution happens at query time.

The cost is an extra lookup. Resolving `blog.example.com` returns a `CNAME` to `target.host.com`, and the resolver then resolves that name. The extra hop is invisible in practice and measurable in a `dig +trace`.

## Create the record for a static host

The shape is the same for every static host that gives you a hostname.

```text
Type    Name    Content                     Proxy      TTL
CNAME   blog    project.pages.dev           Proxied    Auto
CNAME   docs    docs-host.example.net       DNS only   Auto
```

The first is a site you serve yourself: proxied, so caching and headers apply. The second is a service that inspects DNS to verify ownership: unproxied, so the verification sees the real target.

The verification case is the one that generates support tickets. A proxied `CNAME` resolves to a Cloudflare address, the service checks for its own target, finds a Cloudflare address instead, and refuses to issue a certificate or activate the domain. The record looks correct in the dashboard and fails at the provider.

## Decide the proxy state from the provider's behaviour

There is a simple test that resolves most cases: does the provider need to see the target name in DNS?

If yes — certificate issuance by a third party, domain verification for a SaaS, mail authentication — the record stays unproxied. If no, and the target is a server you control or a host that serves your content, proxying adds caching and protection at no cost.

A middle case is a provider that both verifies DNS and serves traffic. Those usually require the verification record to be a separate `TXT` while the `CNAME` stays proxied. Reading the provider's instructions for the record type is faster than experimenting with the toggle.

## The TTL belongs to the alias, not the target

A `CNAME` has its own TTL, and it applies to the alias record. After the resolver follows the alias, it also caches the target's answer under the target's TTL.

That means the effective lifetime of a resolved name is the shorter of the two, and changing the alias does not invalidate a cached target. A migration that changes the `CNAME` target can still be served from a resolver's cached copy of the old target for the remainder of that target's TTL.

The practical consequence is that lowering the TTL on the alias alone is not enough before a migration. Both records need a short TTL, and the one you do not control is the one that decides how long the change takes to become visible.

## Check the chain, not just the endpoint

A `CNAME` can be valid at the first hop and broken at the second, and the endpoint check will not tell you which.

```bash
dig blog.example.com CNAME +short
dig blog.example.com A +short
dig +trace blog.example.com | tail -12
```

The first command names the target. The second returns an address, either the target's or Cloudflare's depending on the proxy state. The third shows every hop, which is the only view that reveals a chain of two or three `CNAME`s where one link has expired.

A chain longer than three hops is a smell. It adds latency to every cold resolution and increases the chance that one operator's change breaks your name.

## What changes when the record is proxied

Three things stop being visible.

The `CNAME` itself disappears from the public answer, replaced by an `A` and `AAAA` for a Cloudflare address. The TTL becomes Cloudflare's, not yours. And the certificate presented to the visitor is Cloudflare's for your hostname, not the target's.

That last point matters for a service that expects its own certificate to be presented, such as a provider that pins a certificate or validates SNI against its own name. Those services must stay unproxied, and the error they produce when proxied is a TLS failure that looks like a misconfiguration on your side.

## Verification

Check four things after creating the record.

The `CNAME` resolves from a public resolver, not just from the dashboard's preview. The target resolves to an address. The hostname serves the expected content over HTTPS with a valid certificate. And if the record is unproxied, the resolved address belongs to the target rather than to Cloudflare.

```bash
curl -sI https://blog.example.com | head -3
```

A `200` or a `301` means the chain works end to end. A `522` means the edge reached the target and the target did not answer, which points at the host rather than at DNS.

## Limitations and recommendation

This tutorial covers `CNAME` records for subdomains pointing at hosted services. It does not cover apex flattening, `CAA` records that restrict certificate issuance, or DNSSEC, each covered separately.

The recommendation is to decide the proxy state from whether the provider inspects DNS, keep chains short, and verify with a trace rather than a single lookup. A record that answers correctly at the endpoint can still be one expired hop away from failing.

Continue with [apex domain setup](/blog/cloudflare-apex-domain-setup/) and [DNS troubleshooting](/blog/cloudflare-dns-troubleshooting/).
