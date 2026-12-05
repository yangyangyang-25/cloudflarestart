---
title: "Cloudflare Web Analytics on a Static Site"
description: "Privacy-friendly page metrics without cookies: the beacon snippet, what it does and does not measure, and how to keep it out of the critical path."
pubDate: 2026-12-05
modDate: 2026-12-05
author: "Jun Yang"
category: "Cloudflare Pages"
articleType: "tutorial"
tags: ["Cloudflare Pages", "Implementation"]
draft: false
seoTitle: "Cloudflare Web Analytics on a Static Site"
seoDescription: "Privacy-friendly page metrics without cookies: the beacon snippet, what it does and does not measure, and how to keep it out of the critical path."
---

```bash
grep -rn "cloudflareinsights" src/ | wc -l
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-web-analytics-setup/evidence.png" alt="Terminal output searching the source for the analytics beacon reference" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The beacon is a single script reference, which makes it easy to audit and easy to forget in a CSP.</figcaption></figure>

A static site needs very little analytics: page views, referrers, and Core Web Vitals. It does not need a cookie, a consent banner, or a script that follows the reader to another site.

Cloudflare Web Analytics is built for that narrow case. It is a beacon that reports a page view and a set of timings, with no cookie and no cross-site identifier.

## What it measures

Four things, and the limits matter as much as the list.

**Page views** counted per load, with the referrer and the country. **Paths** ranked by traffic. **Core Web Vitals** per page, which is the part most useful for a content site. And **browser and device** breakdowns.

What it does not measure: sessions, returning visitors, funnels, or anything that requires recognising a person across visits. Without a cookie or a fingerprint, those metrics are not available, and that is the design.

For a content site the trade is usually right. Knowing which article is read and whether it is fast is more actionable than knowing a visitor returned three times.

## The snippet is one script

Enable Web Analytics for the site and Cloudflare provides a snippet with a site token.

```html
<script defer src="https://static.cloudflareinsights.com/beacon.min.js"
  data-cf-beacon='{"token": "YOUR_TOKEN"}'></script>
```

`defer` is required for a static site. Without it the script blocks parsing for a third-party origin, which is exactly the cost the site spent effort avoiding elsewhere.

The snippet belongs in the base layout, once. A second copy in a post layout produces double counting that is hard to notice, because the numbers simply look higher.

## Keep it out of the critical path

A beacon is small and it is not needed for rendering, so it should never compete with the page's own resources.

Three settings help. `defer` on the script. A `preconnect` to `static.cloudflareinsights.com` only if the beacon is genuinely early in the load, which it usually is not. And no preload, because preloading an analytics script prioritises the least important request on the page.

The beacon sends its data after the load event, so it does not affect LCP. It can affect INP if the main thread is busy when it fires, which is another reason to keep the page's own JavaScript small. On a page with no other scripts, the beacon is invisible in the metrics; on a page with a large bundle, it is one more task in a queue that is already full.

## The CSP entry

A site with a Content Security Policy needs to allow the script origin and, depending on the policy, the endpoint it reports to.

`script-src` needs `https://static.cloudflareinsights.com`. If the policy sets `connect-src` explicitly, the beacon's reporting endpoint needs to be allowed as well, or the script loads and silently fails to send.

That failure is worth knowing about because it looks like analytics is broken rather than blocked. The console shows a CSP violation, and the network panel shows a blocked request.

## What to do with the numbers

Three uses, in order of value.

The **Core Web Vitals per page** view identifies the templates that are slow in the field, which is often different from the ones that look slow locally. A page with a large image and a page with a long article can have the same lab score and different field results.

The **referrer** view shows which external links actually send traffic, which is more useful than a list of every site that ever linked.

The **path** view shows articles that are read but not linked from anywhere obvious, which is a hint that an internal link is missing.

The vitals view is the one that changes behaviour, because it is measured on real devices. A template that scores well locally and poorly in the field is usually paying for a font or a third-party script that the lab run did not load.

## When a heavier tool is justified

A site that sells something needs conversion tracking, which this cannot do without an identifier. A site with a logged-in area needs to separate anonymous from authenticated traffic.

Those cases need a different tool, and the honest position is that a privacy-first beacon is not a substitute. For a content site with no conversion, the beacon covers the questions that matter.

The one metric worth adding manually is a count of the pages that were built but never viewed. A page with zero views over a month is either unreachable from the navigation or not worth keeping, and neither the traffic report nor the sitemap will say which.

## Verification

Check four things after adding the snippet.

The script appears once in the page source. It loads after the page is interactive rather than before first paint. The analytics dashboard shows data within an hour. And the CSP, if present, allows both the script and its reporting endpoint.

```bash
curl -s https://example.com/ | grep -c "beacon.min.js"
```

A count of one is correct. A count of two means the layout and a page both include the snippet.

## Limitations and recommendation

This guide covers Cloudflare Web Analytics on a static site. It does not cover server-side logging, which measures requests rather than readers, or the retention limits of the dashboard.

The recommendation is to add the beacon once with `defer`, allow it in the CSP, and read the per-page vitals rather than the traffic totals. The useful question is which page is slow, not how many people saw it.

Continue with the [production checklist](/blog/cloudflare-production-checklist/) and [cache setup](/blog/cloudflare-cache-static-site/).
