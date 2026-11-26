# Cloudflare Web Analytics beacon: prepared, NOT active

Status: **inactive**. Nothing in this repo loads it. Turning it on needs Vlad's yes and his Cloudflare Web Analytics site token.

## Why it's off
Both pages currently promise: "This page loads no analytics, cookies or third-party scripts." Activating the beacon breaks that promise, so the copy must change in the same commit.

## To activate (only after Vlad's yes)
1. Replace `CF_BEACON_TOKEN_PLACEHOLDER` below with the site token from Cloudflare > Web Analytics (it's a public site tag, but treat it as config, not something to paste into chat).
2. In `index.html` and `test.html`, change the CSP meta:
   - `script-src 'self' 'unsafe-inline'` → `script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com`
   - `connect-src 'self'` → `connect-src 'self' https://cloudflareinsights.com`
3. Paste the snippet just before `</body>` in both pages, replacing the `<!-- CF-BEACON (INACTIVE) ... -->` comment marker in `<head>`.
4. Update copy: index.html `#ctanote` ("loads no analytics…") → "Uses Cloudflare Web Analytics (no cookies, no personal data). No other third-party scripts." Same note in test.html hero.
5. Update `tests/no-network.test.mjs`: allow exactly `static.cloudflareinsights.com/beacon.min.js` and `cloudflareinsights.com/cdn-cgi/rum`; everything else still fails.

## Snippet
```html
<!-- Cloudflare Web Analytics: cookieless. Activated on YYYY-MM-DD with Vlad's yes. -->
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "CF_BEACON_TOKEN_PLACEHOLDER"}'></script>
```

Note: the self-check page never sends pasted content anywhere, with or without the beacon. The beacon records page views only.
