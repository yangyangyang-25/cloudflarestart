---
title: "Adding Turnstile to a Static Form"
description: "Protect a form endpoint without a CAPTCHA image: the client widget, the server verification call, the CSP entry it needs, and the two mistakes that make it useless."
pubDate: 2026-12-05
modDate: 2026-12-05
author: "Jun Yang"
category: "Security Headers"
articleType: "tutorial"
tags: ["Security Headers", "Implementation"]
draft: false
seoTitle: "Adding Turnstile to a Static Form"
seoDescription: "Protect a form endpoint without a CAPTCHA image: the client widget, the server verification call, the CSP entry it needs, and the two mistakes that make it useless."
---

```bash
grep -n "script-src" public/_headers || echo "no CSP in _headers"
```

<figure class="evidence-figure"><img src="/images/evidence/cloudflare-turnstile-static-form/evidence.png" alt="Terminal output checking the content security policy for script sources" width="1400" height="988" /><figcaption>Recorded repository command and output for this site. A widget that loads from a third-party origin needs an explicit allowance, which is the first thing to check when it does not appear.</figcaption></figure>

A static site has no server to protect a form endpoint, so the endpoint is usually a Function or a third-party service. Either way, the form is a public URL that anyone can post to, and the only defence is a token that proves a human interacted with it.

Turnstile is Cloudflare's version of that token. It renders a small widget, issues a token when the interaction looks human, and the server verifies the token before doing any work.

## The client side is two elements

The widget needs a script and a container.

```html
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
<div class="cf-turnstile" data-sitekey="YOUR_SITE_KEY"></div>
```

The script is loaded once per page. The container is where the widget renders, and the `data-sitekey` is the public key from the Turnstile dashboard.

The widget writes a hidden input named `cf-turnstile-response` into the surrounding form. That value is the token, and it is single-use and short-lived.

If the form is submitted with `fetch` rather than a native post, the token has to be read from the DOM and included in the request body manually. A widget that appears to work and a server that always rejects is usually this: the field exists on the page but never reaches the handler.

A `data-callback` attribute names a function to call when the token is ready, which is how a submit button is enabled only after verification. Without it, the form can be submitted before the widget finishes, and the server receives an empty token.

## The server side is one request

The Function receives the token and verifies it against the Turnstile endpoint, using the secret key.

```ts
const form = await request.formData();
const token = form.get("cf-turnstile-response");
const verify = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
  method: "POST",
  body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(token) }),
});
const result = await verify.json();
if (!result.success) return new Response("Verification failed", { status: 400 });
```

Three details matter. The secret is a binding, never a string in the source. The token is read from the form data under the exact name the widget uses. And the verification happens before any side effect, including sending an email.

A second check is worth adding: the `action` field returned by the verification should match the form it came from, so a token issued for one form cannot be replayed against another.

## The CSP entry is easy to miss

A site with a Content Security Policy will block the widget until the origin is allowed.

Two directives are involved: `script-src` for the script, and `frame-src` for the iframe the widget renders inside. A policy that allows the script but not the frame produces an empty space where the widget should be.

```text
script-src 'self' https://challenges.cloudflare.com;
frame-src https://challenges.cloudflare.com;
```

The failure is silent in the sense that nothing errors visibly; the widget simply does not appear, and the browser console has the violation. Checking the console is faster than reading the policy.

## The mistakes that make it useless

Two configurations defeat the purpose.

**Verifying after the side effect.** A handler that sends the email first and verifies afterwards has already done the work the token was meant to protect. The order is the protection, and it is the part a refactor is most likely to break, because moving the verification into a helper is an easy change that quietly moves it after the work.

**Trusting the client.** A form that hides the submit button until the token exists protects nothing, because the endpoint can be called directly. The server check is the only one that counts.

A third, subtler mistake is reusing a token. Tokens are single-use, so a retry with the same token fails verification, and the user sees an error that looks like a validation problem.

The fix is to reset the widget after a failed submission rather than resubmitting the same form. A widget that is not reset keeps the old token, and every retry fails for a reason the error message does not explain.

## What it does not protect

Turnstile filters automated submissions. It does not rate limit a determined attacker, validate the content of a submission, or prevent a human from submitting the form repeatedly. Each of those is a separate control, and a form that has only one of them is protected against exactly one kind of abuse.

Those need separate controls: a rate limit at the edge, server-side validation of every field, and a size limit on the request body. A form protected only by a token is protected against bots and nothing else.

The validation is worth doing even when the token passes. A submission from a real browser can still contain a script tag in a name field, and that value will end up in an email or a database where it is read as markup.

## Verification

Check four things after wiring the widget.

The widget renders on the page, which confirms the script and the frame are allowed. A submission with a valid token reaches the handler and the handler verifies it. A submission without a token returns `400` rather than succeeding. And the secret appears in the environment rather than in the source.

```bash
curl -s -X POST https://example.com/api/contact -d 'name=test' -o /dev/null -w "%{http_code}\n"
```

A `400` for a tokenless post is the expected result. A `200` means the handler is not checking.

## Limitations and recommendation

This guide covers Turnstile on a static form with a Function endpoint. It does not cover the widget's appearance modes, the accessibility options, or the challenge behaviour for specific traffic.

The recommendation is to verify before any side effect, allow both the script and the frame in the CSP, and treat the token as one layer rather than as the whole defence. A form needs validation and a rate limit regardless of what protects it from bots.

Continue with [CSP basics](/blog/cloudflare-csp-basics/) and the [security headers guide](/blog/cloudflare-security-headers/).
