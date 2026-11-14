# Post-launch checklist

This checklist is for the project owner. No deployment, public submission, DNS change, analytics account, production migration, or external directory listing was performed by this audit.

## Required before public promotion

- [ ] Confirm the intended canonical origin is `https://hackradar-nine.vercel.app/` or choose a project-owned domain and coordinate canonical redirects.
- [ ] Deploy the reviewed commit through the normal Vercel/Heroku release process after approval.
- [ ] On the Vercel deployment, test `/`, `/hackathons`, `/hackathons/ai`, `/faq`, `/privacy`, `/terms`, `/robots.txt`, `/sitemap.xml`, `/og-hackradar.jpg`, `/favicon.svg`, `/apple-touch-icon.png`, one unknown path, and one nonexistent `/h/:slug` detail.
- [ ] Confirm sitemap is valid XML with XML content type, every listed path returns canonical route content, and no path is a duplicate or private route.
- [ ] Confirm unknown paths return HTTP 404 and note that unknown data-dependent `/h/:slug` paths may still return the SPA shell with 200 unless a backend-aware route status is added.
- [ ] Set Vercel production environment values: Node 22, `VITE_API_BASE_URL` to the actual Heroku HTTPS origin, `VITE_SITE_URL=https://hackradar-nine.vercel.app`.
- [ ] Set Heroku `FRONTEND_URL` to the exact origin; add exact approved preview origins only if needed. Keep internal, mail, database and GitHub secrets server-side.
- [ ] Run the safe database migration plan in `docs/PRODUCTION-READINESS.md` only after a DBA/operator has inspected the existing production schema/history and verified a provider backup. Never apply blindly.
- [ ] Run production backend health, DB readiness, listing, CORS, invalid payload, rate-limit and contributor-application smoke checks. Do not submit fake personal data to production.
- [ ] Replace the privacy and terms contact placeholders with a monitored contact; identify the legal operator and provider/regions; set retention; obtain founder-managed review against official sources.
- [ ] Confirm SMTP is configured securely if accepting contributor applications. Confirm recipient mailbox access and deletion process.

## Search consoles

- [ ] Add Google Search Console URL-prefix property `https://hackradar-nine.vercel.app/` and complete the owner-provided HTML-file or meta-tag verification.
- [ ] Submit `https://hackradar-nine.vercel.app/sitemap.xml`; inspect rendered HTML, canonical and robots for top public routes. Do not state pages are indexed until reports confirm.
- [ ] Add the same URL to Bing Webmaster Tools, verify via the offered method, submit sitemap, and inspect URLs.
- [ ] Review Page Indexing, crawl errors, manual actions, HTTPS, and Core Web Vitals after reports populate.

## Privacy and analytics

- [ ] Keep GA4 and optional trackers disabled until the operator decides to activate them and completes consent/legal configuration.
- [ ] If activated, test opt-in before script load, rejection, withdrawal, duplicate page-view avoidance, and no PII/raw search queries in events.
- [ ] Set and execute a retention schedule; provide an accessible data request channel; document backup expiry behavior.

## Acquisition and trust

- [ ] Capture real screenshots and a short demo from the deployed app; confirm event details and original links.
- [ ] Recheck community rules immediately before posting; no bulk DMs, scraped addresses, upvote requests, fake reviews, or automated posts.
- [ ] Launch Product Hunt only when the service, legal details, and screenshots are accurate. Use the current maker checklist and reply personally.
- [ ] Begin the 30-day feedback plan; record activated sessions separately from page views. Do not report unverified users or retention.
