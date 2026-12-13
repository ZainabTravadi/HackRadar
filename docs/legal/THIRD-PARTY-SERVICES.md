> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Third-party services and SDK inventory

Repository/configuration review performed 2026-11-15. Remote accounts and live configuration were not available. Provider names, locations, processing terms, logs, backups, recipient configuration, and retention must be confirmed by the operator.

| Provider / component | Data and purpose | Current evidence / action |
|---|---|---|
| Vercel | Frontend hosting/CDN, deployment; visitor request metadata | `frontend/vercel.json` configures routes and security headers. Confirm account, region, logs and retention. |
| Heroku | Backend hosting/routing and process logs | `backend/Procfile` starts API. Confirm app, region, log drains/retention, buildpacks and scheduler. |
| PostgreSQL provider | Public listings, historical private contributor applications, Fellowship attribution, crawler state, HMAC rate counters | `DATABASE_URL` is configured externally; actual provider, region, backups, access and restore retention are unknown. |
| SMTP provider and recipient | Historical contributor application fields for notification and reply | Code reads `SMTP_*` and recipient environment variables. Current GitHub-first onboarding does not submit application fields. Actual provider, recipient, mailbox access, encryption and deletion are unknown. |
| GitHub API/repository | Public contributor/profile data; GitHub username submitted in Join; merged PR event data | Optional server token and repository config. Confirm scopes; never expose in Vite variables. Public attribution has no removal workflow. |
| Fonts | Browser system fonts | Frontend system font stack; no remote font import in current source. |
| Crawled source websites/APIs | Server requests for public opportunity listings and source discovery | See `SOURCE-INVENTORY.md`; source terms/API/robots and display rights have not been cleared source-by-source. |
| npm packages / React / Vite / Drizzle | Runtime/build libraries | No analytics telemetry SDK identified in frontend. Review dependency changes/supply-chain findings in CI. |

No GA4, Tag Manager, Clarity, advertising pixel, payment gateway, CAPTCHA, marketing email system, or application monitoring/error-reporting SDK was identified in inspected frontend/backend configuration. Hosting-provider logs can still exist independently of application code. This is not a remote account audit.
