> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Production privacy verification checklist

**Repository verification date:** 2026-11-15. No production/dashboard access was available or attempted. No statement below claims provider settings were verified.

## Verified from repository

- Frontend deployment target is documented as Vercel; Vercel config includes SPA rewrites and security response headers.
- Backend deployment target is documented as Heroku with `backend/Procfile`; API uses PostgreSQL through `DATABASE_URL` and optional SMTP.
- SMTP receives the full application notification when configured, with no attachments. SMTP provider/recipient/message retention are unknown.
- `HACKRADAR_INTERNAL_SECRET` protects existing internal routes. A separate `HACKRADAR_MAINTAINER_SECRET` is required for initiative conclusion; absent secret means no access. No public cleanup endpoint exists.
- `npm run retention:once` defaults to dry-run. Deletion requires explicit `--apply` and `RETENTION_DELETE_ENABLED=true`, `RETENTION_INTEGRATION_TESTS_PASSED=true`, and `RETENTION_LEGAL_APPROVAL=true`. The checked-in example sets all gates false. No schedule was configured.
- New raw crawler records omit response bodies/headers, and new normalized `hackathons` writes set `raw_data` to NULL after in-memory processing. Existing raw data, listing descriptions, image URLs and database contents were not inspected or deleted.
- Application errors are logged as static events. This does not control platform/router/database logs.
- No analytics SDK or error-monitoring SDK was found. Deployed dashboard toggles are unknown.

## Provider settings not verified

Vercel project/plan, regions, edge/request log retention, analytics, log drains and access. Heroku app/region/plan, dynos, config vars, scheduler jobs/cost, build/runtime logs, log drains and access. PostgreSQL vendor/region, TLS, at-rest encryption, backups/PITR, retention, access and restore. SMTP vendor, recipient, message/log retention, forwarding and deletion. GitHub token/scopes/workflow logs. Actual production crawler source rows and scheduler. No credential values were read.

## Founder checklist

1. **Vercel:** Open the HackRadar project dashboard → **Settings → General** and record project/team, deployment regions and plan; **Settings → Environment Variables** confirm only public `VITE_*` values appear in frontend and no backend/SMTP/DB secret is present; **Observability/Logs** inspect current log retention, access, exports/log drains and retention controls for request/edge logs; **Analytics** confirm whether Web Analytics/Speed Insights or any third-party integration is enabled. Vercel labels can change; if no log-retention control is exposed, ask Vercel support for the project's effective retention and region in writing. Target: document actual values, don't assume a 30-day default.
2. **Heroku:** Dashboard → app → **Settings → Config Vars** verify runtime `NODE_ENV`, backend secrets/SMTP keys, distinct `HACKRADAR_MAINTAINER_SECRET`, `CRAWLER_APPROVED_SOURCES` (keep blank until rights review), and all three `RETENTION_*` approval gates false until integration tests and founder approval after documented review; redact values from evidence. **Resources** record dyno region/plan and Scheduler add-on/jobs, command, timezone (UTC), run history and cost. **More → View logs**/log drains confirm access, export and actual retention; ask provider if UI has no configurable retention. Inspect that no retention command with `--apply` is scheduled until separately approved.
3. **PostgreSQL dashboard/provider:** identify vendor, project/cluster region, TLS and encryption settings; inspect backup schedule, retention, PITR window, backup encryption/access, restore/test evidence, expiry after row deletion, region/cross-border location and provider logs. Confirm migrations `0006`–`0008` are not applied to production until a separately approved release and backup exists.
4. **SMTP/email:** identify `SMTP_HOST` provider and `RECEIVE_EMAIL` (fallback `SMTP_TO`, `INITIATIVE_APPLICATION_TO`, `NOTIFICATION_EMAIL`, then `SMTP_USER`) recipient. Inspect delivery/activity logs, retention, message mailbox/archive, forwarding, deletion and account users. Do not paste messages into tickets. Use a controlled test mailbox/local SMTP sink for future tests; do not send real test email.
5. **GitHub:** Settings → Developer settings/Applications, Actions and repository Secrets confirm server-side token owner/scope, workflow access and log retention; do not disclose values. Confirm source/API terms review before crawler use.
6. **Crawler DB controls:** through an approved read-only production query, inventory `source_intervals.source`, `enabled`, `interval_minutes`; inspect scheduler configured jobs. This sprint did not perform that query or change values.
7. Record provider evidence date, reviewer, screenshot with secrets/personal data redacted, and answers in a private operational record. Do not publish credentials or applicant data.

## Required decisions

Founder selects and confirms actual providers, recipients, regions, retention, access, backup window and schedule. The founder should review legal duties and contractual terms against current official sources and record uncertainties. Until then provider retention and production configuration remain unknown. Do not claim 30-day logs, 90-day backups, in-country storage or deletion propagation without the provider evidence above.
