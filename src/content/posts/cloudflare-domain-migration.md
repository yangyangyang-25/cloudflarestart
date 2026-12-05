---
title: "Move a Domain to Cloudflare"
description: "Migrate a live site's DNS to Cloudflare without downtime: lower TTLs first, mirror every record, change the delegation last, and verify before removing the old zone."
pubDate: 2026-06-07
modDate: 2026-12-05
author: "Jun Yang"
category: "DNS and Domains"
articleType: "troubleshooting"
tags: ["DNS and Domains", "CloudflareStart", "Implementation"]
draft: false
seoTitle: "Move a Domain to Cloudflare"
seoDescription: "Migrate a live site's DNS to Cloudflare without downtime: lower TTLs first, mirror every record, change the delegation last, and verify before removing the old zone."
---

A domain migration fails for one of three reasons: a record was not copied, a TTL was too long to wait out, or the delegation changed before the new zone was ready. All three are preventable, and none of them is visible from the Cloudflare dashboard alone.

The migration is a sequence, and the order is the part that matters. Anything that can be verified before the switch should be verified before the switch.

```bash
curl -s --max-time 8 https://cloudflarestart.pages.dev/sitemap-index.xml | head -6
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-domain-migration/evidence.png" alt="Terminal output comparing DNS answers before and after a zone migration" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. Comparing the old and new nameservers before the delegation change is the only way to know the new zone is complete.</figcaption></figure>

## Export every record first

The old provider's export is the checklist, and it has to include records you did not create: mail, verification, and anything a third party added.

```bash
dig example.com ANY +noall +answer
dig _dmarc.example.com TXT +short
dig example.com MX +short
```

The `ANY` query is unreliable at many providers and should not be the only source. The provider's zone file export is authoritative; a `dig` sweep is the cross-check.

The records most often missed are `MX` and the associated `TXT` for mail authentication, a `CAA` record that restricts which certificate authorities may issue, and a verification `TXT` for a service that will silently stop working weeks later.

## Lower the TTLs before the change

A TTL is a promise about how long the old answer may be cached. Changing the delegation while a record has a one-day TTL means some resolvers keep using the old provider for a day, which is fine only if the old provider keeps answering.

```bash
dig example.com +noall +answer | awk '{print $2, $7}'
```

Lower every record to 300 seconds at least one day before the migration. The day is required because the old TTL has to expire before the new, shorter one takes effect.

This step is the one most often skipped, and it is the reason a migration appears to work and then breaks for a subset of users hours later.

## Build the new zone and compare it

Create the zone in Cloudflare, import the records, and compare the two zones before touching the delegation.

```bash
dig example.com @old-ns.example.net +short > /tmp/old.txt
dig example.com @ns1.cloudflare.com +short > /tmp/new.txt
diff /tmp/old.txt /tmp/new.txt
```

The comparison has to cover every hostname, not just the apex. A loop over the exported list is the reliable form, and the expected result is an empty diff apart from records intentionally proxied.

Do not enable the proxy on the first pass. An unproxied migration changes only who answers DNS; enabling the proxy at the same time changes the address, the certificate, and the caching, which makes a failure impossible to attribute.

## Change the delegation last

The delegation change happens at the registrar, and it is the only step that affects live traffic.

Before making it, confirm that the new zone answers every hostname correctly and that the certificate for the site will be issued. After making it, watch the authoritative answer rather than the dashboard.

```bash
dig NS example.com +short
dig example.com @1.1.1.1 +short
```

The first command confirms the registrar accepted the change. The second confirms a public resolver is picking it up, which takes the old TTL to complete.

## Keep both zones answering

After the delegation changes, the old provider still has a copy of the zone. Leaving it in place for a week is the cheapest insurance in the whole migration.

The old zone does not receive queries once the delegation points elsewhere, but it remains a record of what existed. A hostname discovered missing on day three can be read from the old zone and recreated in the new one, which is a five-minute fix while the old data exists and a guess after it is deleted.

The same applies to the old provider's logs. A week of query data shows which hostnames were actually in use, which is often a longer list than the one anybody wrote down. A hostname with steady traffic and no matching record in the new zone is a missing record that has not been reported yet.

The old provider should be cancelled only after a full week of normal traffic with no missing-record reports. Cancelling on the same day as the switch saves a small amount of money and removes the only rollback path.

## When it goes wrong

Three symptoms and what they mean.

**Some users see the old site, others the new one.** The old TTL has not expired everywhere. Nothing is broken; waiting is the fix. Do not change the delegation again to "force" it.

**Mail stops arriving.** An `MX` record was not copied, or was copied with the proxy enabled. Mail records must be unproxied and must point at the mail provider's hostnames.

**The site loads over HTTP but not HTTPS.** A `CAA` record at the old provider restricted issuance, and it was not copied. The certificate authority refuses to issue, and the error appears in the certificate transparency log rather than in the browser.

## Verification

Check four things after the delegation change.

The nameservers at the registrar are the two Cloudflare names assigned to the zone. Every hostname in the export answers from the authoritative server. A public resolver returns the same answers after the old TTL. And the site serves `200` over HTTPS with a valid certificate.

```bash
curl -sI https://cloudflarestart.pages.dev/ | head -3
```

Keep the old zone active for at least a week after the switch. A record discovered missing on day three is recoverable while the old provider still has it, and unrecoverable after it is deleted.

## Limitations and recommendation

This article covers a DNS migration for a site whose records are known. It does not cover a registrar transfer, DNSSEC re-signing, or a migration that also changes the hosting provider, each of which adds steps.

The recommendation is to export before touching anything, lower TTLs a day early, and compare the zones while the old one still answers. The migration is reversible until the delegation changes, and almost nothing is reversible after.

Continue with [DNS troubleshooting](/blog/cloudflare-dns-troubleshooting/) and [apex domain setup](/blog/cloudflare-apex-domain-setup/).
