---
title: "Resizing Images with Cloudflare Transformations"
description: "Serve the right image size without a build step: how transformations work on a proxied hostname, what they cost, and the cache behaviour that decides the bill."
pubDate: 2026-12-05
modDate: 2026-12-05
author: "Jun Yang"
category: "Caching"
articleType: "tutorial"
tags: ["Caching", "Implementation"]
draft: false
seoTitle: "Resizing Images with Cloudflare Transformations"
seoDescription: "Serve the right image size without a build step: how transformations work on a proxied hostname, what they cost, and the cache behaviour that decides the bill."
---

```bash
find public/images -type f | wc -l
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-image-transformations/evidence.png" alt="Terminal output counting the image files in the repository" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. The count is the size of the problem: each image that ships at one size is a candidate for transformation, and each variant is a separate cache entry.</figcaption></figure>

A static build that ships one image per slot sends the same file to a phone and a desktop. Transformations move that decision to the edge: the same source URL is resized on request, and the result is cached.

The benefit is that the source stays simple and the variants are generated where they are needed. The cost is that every variant is a separate cache entry and, on some plans, a separate billable operation.

## How a transformation is requested

Transformations are triggered by URL options rather than by a separate endpoint.

```text
https://example.com/images/hero.jpg?width=800&format=auto&quality=80
```

`width` sets the output width, `format=auto` negotiates WebP or AVIF from the `Accept` header, and `quality` trades bytes for fidelity. The response is an image, cached under the full URL including the query string.

That last detail matters for caching: `?width=800` and `?width=801` are different cache entries, so a srcset with arbitrary widths multiplies the cache and the cost. A small set of fixed widths is cheaper than a fluid one.

## Resize from the largest source

Transformations resize down, not up. A source that is 800 pixels wide cannot produce a 1600-pixel variant, and a request for one returns the source rather than a larger image.

That means the repository needs one image at the largest size the design will use, and the edge produces the smaller variants. Shipping a 400-pixel source and asking for a 1200-pixel hero produces a blurry hero with no error.

The corollary is that the source file should be the one that is never served directly. A page that references the original URL bypasses the transformation and ships the largest file.

A useful convention is to keep originals in a directory that nothing links to, and reference them only through transformation URLs. That makes an accidental direct reference a broken image in review rather than a large file in production.

## Pair it with srcset, not with a script

The point of transformations is that the browser picks the size. That requires `srcset` and `sizes`, not a JavaScript check of the viewport.

```html
<!-- default source -->
/images/hero.jpg?width=800&format=auto

<!-- srcset, one entry per fixed width -->
srcset="/images/hero.jpg?width=480&format=auto 480w,
        /images/hero.jpg?width=800&format=auto 800w,
        /images/hero.jpg?width=1200&format=auto 1200w"
sizes="(max-width: 700px) 100vw, 800px"
width="800" height="450" alt="..."
```

The `width` and `height` attributes belong on the element itself rather than in the URL, because they exist to reserve space before the bytes arrive.

The `width` and `height` attributes are not optional. Without them the browser does not know the aspect ratio before the image arrives, and the layout shifts, which costs more in CLS than the smaller file saves in LCP.

## Cache behaviour decides the cost

A transformation is billed when it runs. A cached variant is not. The whole economics is the hit ratio.

Three settings keep it high. Use a fixed set of widths so the same URLs recur. Set a long `Cache-Control` on the transformed response, because the source URL rarely changes. And avoid adding cache-busting parameters that change per request.

A page that requests a width derived from the viewport, such as `width=window.innerWidth`, produces a new variant for every device and defeats the cache entirely.

## When to transform at build time instead

Transformations are not always the right answer.

A site with a small, fixed set of images can resize at build time and ship the variants as static files. That removes the runtime cost, keeps the images in the repository, and works on any host.

Transformations are better when the source set is large, when the variants depend on the client, or when the images live outside the build, such as in R2.

The deciding question: does the set of output sizes change per visitor? If not, the build can produce them once.

There is a middle path worth considering for a small site: transform at the edge for the few hero images that dominate the layout, and ship build-time variants for everything else. That keeps the cache small and the important images responsive.

## What transformations do not fix

They do not optimise the source. A 4 MB JPEG transformed to 800 pixels still has to be decoded from the original before resizing, and the first request pays that cost.

They do not choose the right crop. A square source resized to a wide slot produces a stretched or letterboxed image unless the crop is specified.

And they do not remove the need for a width and height on the element, which is a layout concern rather than a delivery one. A perfectly sized image on an element without dimensions still shifts the page when it arrives.

## Verification

Check four things after enabling transformations.

A request with a width parameter returns an image whose dimensions match the parameter. The response carries an `accept-ranges` or a content type matching the negotiated format. A second request returns a cache hit rather than re-running the transformation. And the page's CLS does not regress, which confirms the dimensions are declared.

```bash
curl -sI "https://example.com/images/hero.jpg?width=480&format=auto" | grep -i "content-type\|cf-cache-status"
```

A `content-type` of `image/avif` or `image/webp` confirms the negotiation. A `cf-cache-status` of `HIT` on the second request confirms the cache is working.

## Limitations and recommendation

This guide covers image transformations on a proxied hostname. It does not cover the pricing tiers, the interaction with Cache Reserve, or the limits on source image size.

The recommendation is to keep one large source, request a fixed set of widths through `srcset`, and set a long cache lifetime on the result. The cost of transformations is a cache problem, not an image problem.

Continue with [cache rules](/blog/cloudflare-cache-rules-guide/) and [cache setup for static sites](/blog/cloudflare-cache-static-site/).
