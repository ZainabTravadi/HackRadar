> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Cookies and browser storage

Repository review (2026-11-15) found no analytics, advertising, marketing, authentication, or consent cookie configured by the mounted application. The sidebar UI component can write a functional preference cookie but is not mounted. No application `localStorage` or `sessionStorage` use was found. No analytics SDK or event collection is configured; no behavioural advertising or marketing emails are sent. Nonessential individual-level tracking remains deferred deferred pending a documented founder review.

The frontend now uses system fonts and does not request Google Fonts. Hosting and external sites may process request data independently. The backend rate limiter stores a keyed HMAC of request IP in PostgreSQL but does not set a browser cookie.

This is a code inventory, not a jurisdiction-specific legal conclusion. Re-audit whenever scripts, embeds, cookies, fonts, or sidebar usage change. See `COOKIE-AND-ANALYTICS-DRAFT.md`.
