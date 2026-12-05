---
title: "Cloudflare DNS Troubleshooting Checklist"
description: "Work from the resolver backwards: the four DNS failures that look identical in a browser, and the dig output that separates a wrong record from a wrong delegation."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "DNS and Domains"
articleType: "troubleshooting"
tags: ["DNS and Domains", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Cloudflare DNS Troubleshooting Checklist"
seoDescription: "Work from the resolver backwards: the four DNS failures that look identical in a browser, and the dig output that separates a wrong record from a wrong delegation."
---

A DNS problem in a browser looks the same regardless of cause: the page does not load, and the message is generic. Four different failures produce that message, and they have four different fixes.

The way to tell them apart is to query at each layer, from the delegation down to the record, and stop at the first layer that returns something unexpected.

```bash
curl -s -o /dev/null -w "%{http_code}\n" --max-time 8 https://cloudflarestart.pages.dev/does-not-exist/
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-dns-troubleshooting/evidence.png" alt="Terminal output showing resolver answers for a failing hostname" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. An answer from the authoritative server and an answer from a public resolver disagreeing is the signature of a TTL that has not expired.</figcaption></figure>

## Layer one: is the zone delegated

The first question is whether the registrar points at Cloudflare's nameservers at all. If it does not, nothing in the Cloudflare dashboard has any effect.

```bash
dig NS example.com +short
```

The answer should be two Cloudflare nameservers. An answer naming a different provider means the delegation was never completed, or was reverted by the registrar.

This is the failure that appears after a registrar change, a domain transfer, or a renewal that reset the nameservers. The dashboard looks correct because the records are still there; they are simply not being served.

## Layer two: does the record exist

With the delegation correct, the authoritative server is the source of truth.

```bash
dig example.com @ns1.cloudflare.com +short
dig www.example.com @ns1.cloudflare.com +short
```

An empty answer means the record does not exist at that name, or exists at a different name. A `CNAME` created for `blog` does not answer for `www`, and the dashboard's list makes that easy to misread.

An answer that is an address rather than a name tells you the proxy is on, because a proxied record is answered with a Cloudflare address. That is expected for a site and unexpected for a record that was meant to stay unproxied.

## Layer three: is the public resolver agreeing

The authoritative answer and the resolver answer can differ for the length of the TTL. That is not a bug, and it is the most common source of "it works for me".

```bash
dig example.com @1.1.1.1 +short
dig example.com @8.8.8.8 +short
```

If the authoritative server has the new answer and the public resolvers have the old one, the change is propagating. Waiting is the fix, and lowering the TTL beforehand is the prevention.

If the public resolvers have an answer and the authoritative server does not, something is wrong with the delegation rather than with the cache.

## Layer four: does the connection work

An answer that resolves is not a page that loads. The last layer is the connection.

A Cloudflare error page (521, 522, 523) means the request reached the edge and the origin did not answer. That is an origin problem: the address in the record is wrong, the origin is down, or a firewall is blocking Cloudflare's addresses.

A browser-level error with no Cloudflare branding means the request never reached the edge, which points back at DNS or at a local network.

A certificate error means the connection reached a server that presented the wrong certificate, which for a proxied record is unusual and for an unproxied one is common when the origin's certificate does not cover the hostname.

## What the Cloudflare error codes narrow down

The error page is more specific than it looks, and three codes cover most origin problems.

**521** means the edge connected and the origin refused. The web server is running and not listening on the port the record implies, or a firewall accepted the connection and then reset it.

**522** means the connection timed out. The address is reachable in principle and nothing answered, which is typical of a firewall dropping packets silently or an origin that is down.

**523** means the address itself is unreachable, which usually means the record points at an address that is not the origin's — a stale value from a previous host, or a typo in the last octet.

A **525** or **526** is a TLS failure between the edge and the origin, and it points at the origin's certificate rather than at DNS. Those two codes mean the record is correct and the encryption mode is not.

The value of reading the code is that it separates "the name is wrong" from "the name is right and the server is not". Those are different teams' problems in most organisations.

## The four failures in one table

A wrong delegation produces an `NXDOMAIN` or a wrong answer from every resolver. A missing record produces an empty authoritative answer. A stale cache produces a disagreement between authoritative and public. An unreachable origin produces a Cloudflare error page.

Each maps to one action: fix the registrar, create the record, wait for the TTL, fix the origin. Running the four checks in order costs a minute and avoids editing the wrong layer.

## Verification

Check three things after a fix.

The authoritative server returns the expected answer for the hostname. A public resolver returns the same answer once the TTL has passed. And a request over HTTPS returns a `200` or a `301` rather than a Cloudflare error page.

```bash
curl -sI https://cloudflarestart.pages.dev/ | head -3
```

A `200` here with a matching `dig` answer means the chain is correct end to end. A `200` with a different `dig` answer means the request is being served by something other than the record you are inspecting.

## Limitations and recommendation

This article covers hostname resolution for a site on Cloudflare. It does not cover mail records, DNSSEC validation failures, or split-horizon DNS, each of which produces its own distinct errors.

The recommendation is to query the authoritative server before the public resolver, and to read the error page as evidence about which layer failed. A browser message describes a symptom; a `dig` answer describes a cause.

Continue with the [DNS beginner guide](/blog/cloudflare-dns-beginner-guide/) and [CNAME setup](/blog/cloudflare-cname-setup/).
