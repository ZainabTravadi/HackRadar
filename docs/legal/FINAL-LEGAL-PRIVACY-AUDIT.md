> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# HackRadar final legal, privacy, and data governance audit

**Repository review date:** 2026-11-15
**Status:** Updated after the blocker-resolution implementation on 2026-11-15. Legal publication is **not approved**. Repository facts below have been reconciled to the current code; production dashboards, databases and environment settings were not accessed. No deployment, push, production migration, production data change, retention activation or crawler configuration change occurred.

## 1. Executive summary

HackRadar has no user accounts, marketing list, analytics SDK, mounted tracking cookie, or stored contact/feedback form. Its main personal-data path is a private contributor application at `/join`, stored in PostgreSQL and copied in a notification email to the configured mailbox if SMTP is configured. New applications request email, optional GitHub username, contribution selections and free text; they do not ask name, age/DOB, school, LinkedIn or personal website. A linked Fellowship ledger exposes GitHub usernames and contribution attribution publicly. The backend stores keyed HMAC IP hashes for shared rate limiting. Google Fonts has been removed in favor of system fonts. Hosting, mail, database, backup and crawler providers can process technical/request data; their actual settings remain unverified.

The repository now has a conclusion-date schema and maintainer-controlled conclusion operation, plus a bounded retention command that remains DRY RUN unless the deletion, integration-test and founder-review-decision flags and `--apply` are all present. No disposable PostgreSQL integration test or founder approval after documented review is evidenced, and the migrations/scheduler are not active. Source interval defaults are disabled and runtime requires an explicit source allowlist; no source is cleared for use. Provider settings remain unverified.

The founder's 90-day application, 30-day technical-log and 90-day backup targets remain targets, not verified provider configuration or active deletion policy. The founder should document the applicable-law assessment and any unresolved uncertainty before considering activation. As of 15 November 2026 the one-year phase including DPDP Act section 6(9) and section 27(1)(d) has commenced; most substantive duties, including section 9, and Rules 3, 5–16 are scheduled for 13 May 2027. Rule 6's one-year retention language has a specified security-purpose scope; it is not a universal period for all data.

## 2. Repository and architecture inspected

Reviewed `frontend/src/pages`, `frontend/src/components`, `frontend/src/lib`, `frontend/src/data`, `frontend/src/App.tsx`, frontend package/config, `backend/src/api`, `backend/src/db/schema.ts`, migrations, validators, submission/mail/rate-limit/Fellowship services, crawler adapters/metadata/scheduler, `backend/Procfile`, environment examples, CI workflows, README/contribution guidance, and existing legal, deployment, security, architecture, analytics, accessibility, and readiness documents.

Repository configuration documents Vercel frontend and Heroku backend, Node 22, PostgreSQL and SMTP. These remote accounts were not accessed. Actual production provider names/settings, data rows, schedules, credentials and regions remain unknown.

## 3. Actual personal-data inventory

The `/join` form collects `email`, optional `github_username`, contribution areas/types, experience, availability, motivation and required privacy acknowledgement. It does not request name, LinkedIn, website, age, DOB or school. The API validates the payload; accepted fields plus `privacy_consent_at`, `privacy_policy_version`, `status`, `created_at`, and `updated_at` are stored in `initiative_applications`. Legacy name/profile columns remain for existing data.

All submitted application fields are included in a transactional SMTP notification to the configured recipient. The application is not returned by public endpoints and is not shown on the public site. Linked `fellowship_contributions` include a GitHub username and PR/issue attribution and are used for a public leaderboard/profile. Deleting an application cascades to this ledger, so attribution requests require review.

The rate limiter stores HMAC-SHA256 hashes of request IP plus bucket and window counters in PostgreSQL, not raw IP in that table. Hosting logs may still handle raw IP/request metadata. See [`DATA-INVENTORY.md`](./DATA-INVENTORY.md) for exact table and field inventory.

No conventional account/password system, age/date-of-birth field, payment, marketing list, persisted contact form, uploaded file, saved draft, or app local/session storage was found. `/submit` links to GitHub and does not store a suggestion. No analytics event is currently emitted.

## 4. Analytics, cookies, and third parties

No analytics SDK, ad tracker, analytics cookie, consent cookie, or mounted cookie-writing sidebar was found. No event analytics or marketing email behavior is implemented. Nonessential individual-level tracking remains deferred. A dormant sidebar UI component can set a preference cookie. Google Fonts imports were removed and system fonts are used. Vercel, Heroku, database/SMTP providers, GitHub, source sites, and hosting logs may process technical data; account-level settings were unavailable.

No third-party monitoring/error-reporting SDK, CAPTCHA, payment provider, or marketing mailer was identified. See [`COOKIE-AND-ANALYTICS-DRAFT.md`](./COOKIE-AND-ANALYTICS-DRAFT.md) and [`THIRD-PARTY-SERVICES.md`](./THIRD-PARTY-SERVICES.md).

## 5. Crawler/source inventory

Adapter and metadata code covers Devpost, MLH, Devfolio, Unstop, DoraHacks, TAIKAI, HackerEarth, Hack2Skill, Reskilll, lablab.ai, ETHGlobal, AngelHack, Hack Club, university pages, Eventbrite, Meetup, Luma, GitHub, Reddit, Discord, Telegram, LinkedIn, X/Twitter, Facebook, and Google Events. No source is GREEN. All source defaults are now disabled; runtime requires an explicit allowlist and denylist remains authoritative. Production source rows/environment are unknown.

No source-specific terms, robots/API restrictions, copyright or actual enabled `source_intervals` state was confirmed. Listing rows can contain descriptions, remote image URLs, source URLs and factual metadata. New raw crawl writes omit response bodies/headers; existing raw/listing rows remain. Potentially uncertain sources are disabled by local code default pending documented founder review; production configuration was not changed. See [`CRAWLER-SOURCE-REGISTER.md`](./CRAWLER-SOURCE-REGISTER.md).

## 6. Retention implementation and limitations

- Initiative applications: migration foundation adds a verified initiative conclusion date, application relationship and legal hold; a separate-secret maintainer operation records the date. The retention CLI is bounded and dry-run by default; deletion needs three explicit gates plus `--apply`. Migration has not been applied and no scheduler is configured. SMTP mailbox copies and backups need separate processes.
- Contact/feedback: no such persisted form/table found; 90-day-after-resolution preference is not currently applicable.
- Technical logs: 30-day preference is not configured in code; provider log controls are unknown. Rate limiter rows are removed opportunistically after two windows following every hundred requests, best effort only.
- Abandoned submissions: form state is component memory only; no abandoned values persist in browser or backend.
- Backups: 90-day preference is unverified. Older backup copies may retain deleted records until expiry; restored backups need deletions reapplied before live use.
- Crawler/listing and operational data: no general retention/freshness expiry schedule found.

No destructive cleanup, migration application, or production deletion was performed. Rules 6 and 8 are scheduled for 13 May 2027 and address specified security purposes, listed large-platform categories and Schedule purposes; they do not create a universal one-year retention period. The founder should document the applicability assessment before considering deletion; keep deletion disabled while material uncertainty remains. Details are in [`RETENTION-SCHEDULE.md`](./RETENTION-SCHEDULE.md).

## 7. Privacy request workflow

Manual access/export, correction, deletion, consent-withdrawal and complaint handling is documented in [`RIGHTS-REQUEST-PROCEDURE.md`](./RIGHTS-REQUEST-PROCEDURE.md). The founder-authorized public email is `zainabtravadi421@gmail.com`; mailbox monitoring is an operational action. Verify requests proportionately, search the app database and configured mail, assess linked public GitHub attribution individually, avoid unnecessary identity documents, and explain backup/legal limits. The 30-day response aim is internal only and does not replace statutory timing. No self-service workflow exists.

## 8. Legal documents created or updated

Updated public `/privacy` and `/terms` drafts, and the `/join` privacy disclosure. Added or refreshed data inventory, source inventory, cookie/analytics disclosure, third-party service inventory, retention schedule, rights-request procedure, copyright/takedown procedure, India legal review checklist, publication checklist, and open-source/data-rights analysis. Legacy legal docs now point to current status. All documents remain drafts, not professionally reviewed text.

## 9. India legal applicability assessment

The Digital Personal Data Protection Act 2023 is in phased commencement. Notification G.S.R. 843(E) (13 Nov 2025) commenced listed institutional provisions on publication, section 6(9) and section 27(1)(d) after one year (13 Nov 2026), and most substantive provisions, including section 9 on children, after eighteen months (13 May 2027). DPDP Rules G.S.R. 846(E) also phase commencement: Rules 1, 2, 17–21 on publication; Rule 4 after one year; Rules 3, 5–16, 22–23 after eighteen months. The 10 Dec 2025 corrigendum should be read with the Rules. Rules 6 and 8 include one-year retention language for specified purposes once effective; the founder should determine scope and effect on founder targets.

The IT Act and Intermediary Rules may apply depending on HackRadar's legal role and its hosting/display of third-party information. The Rules were amended in 2026 effective 20 Feb 2026. Current text includes 24-hour acknowledgement and seven-day general grievance resolution, 36 hours for specified removal complaints, two hours for specified intimate/impersonation content, and three hours for certain actual-knowledge government/court orders. A curated directory and public API may not be treated identically to a user-generated-content intermediary; the founder should classify the actual functionality and establish an urgent report/order workflow if applicable. The current email-only draft does not implement a triage system or guarantee those response capabilities.

The Copyright Act 1957 is relevant because crawlers copy/transform/display third-party listing text and images. Public availability alone is not permission. Source terms and attribution remain unreviewed. Consumer/e-commerce rules appear less directly relevant because the inspected product is free and has no marketplace, seller transactions, or payments; reassess if monetization/transactions are added. This is not a definitive scope opinion.

Official source links, access date, phase analysis, and review questions are in [`LEGAL-REVIEW-CHECKLIST.md`](./LEGAL-REVIEW-CHECKLIST.md).

## 10. Children

Students, including minors, may use the product. No age or date-of-birth is requested; no age gate or age verification exists. The contributor form collects contact data and does not establish applicant age. Avoid collecting age by default. Decide with founder-managed review whether to accept under-18 contributor applications and prepare safeguards before child-data provisions commence on 13 May 2027.

## 11. Open-source licensing

Root MIT LICENSE sets MIT for eligible founder-authorized original code and future contributions with explicit PR assent. Historical non-founder code contribution portions are documented as exceptions pending permission; external PR records and bundled asset provenance remain unverified. MIT expressly excludes third-party listings/data, logos, external images, user submissions and content HackRadar does not own. See [`LICENSING-DECISION.md`](./LICENSING-DECISION.md).

## 12. Security and anti-abuse findings

Code includes payload validation, request size limits, public shared PostgreSQL-backed HMAC IP rate limiting, CORS allowlist configuration, HTTPS/security headers in Vercel config, secret-protected internal endpoints, and parameterized Drizzle/SQL operations. These are code observations, not proof of production configuration or security certification. Public crawler/status endpoints, error payloads, SMTP messages and crawler raw/error fields need continued exposure/PII review. No remote penetration test or production access-control test was performed. Provider access, log retention, backups, incident response, and secret setup must be verified by the operator.

## 13. Tests and validation

Validation ran locally with Node `v24.11.1` and npm `11.6.2` (the project target is Node 22; this legal-document pass did not reinstall Node 22). Results:

- `cd frontend && npm run test`: **14 files, 55 tests passed** after adding two legal/privacy disclosure tests.
- `cd frontend && npm run lint`: passed with seven existing `react-refresh/only-export-components` warnings in shared UI components; no lint errors.
- `cd frontend && npx tsc --noEmit`: passed.
- `cd frontend && npm run build`: passed; Vite emitted an advisory recommending `@vitejs/plugin-react` because no SWC plugins are used. No dependency change was made.
- `cd backend && npm run test:unit`: passed (crawler query params, discovery URL classification, rate-limit configuration, PostgreSQL TLS, Fellowship, initiative validation and mail formatting).
- `cd backend && npm run lint`: passed.
- `cd backend && npm run build`: passed.
- `git -c core.whitespace=cr-at-eol diff --check`: passed.

No production database, scheduler, external provider, or browser-to-database staging E2E test was available. The frontend checks in this pass ran under Node 24, not the declared Node 22 target.

The earlier Vite preview/SWC issue was already reproduced and resolved in the preceding implementation pass: `@vitejs/plugin-react-swc` and its matching Windows optional native package were present; the binding/cache failure occurred only under the managed sandbox's restricted cache permissions. A clean Node 22 install, build, and preview outside that sandbox succeeded, and all 22 prerendered routes responded. No SWC dependency or platform-specific workaround was added in this legal audit.

### Frontend test-count discrepancy

The earlier 57-test count is reproducible from the old tracked suite plus the two route-metadata tests: the old `frontend/src/test/submit.test.tsx` contained five tests for a stored hackathon suggestion form. That form was removed and `/submit` now directs users to GitHub without storing suggestions; its replacement test file has one assertion test, a net reduction of four. Thus 57 became 53 (13 files). This audit added one Join-disclosure test and one Privacy-page test, so the current verified count is **55 tests in 14 files**. No four current tests are silently failing or filtered out.

## 14. Deployment/configuration requirements

No deployment or push occurred. Operator must identify Vercel/Heroku/PostgreSQL/SMTP providers and regions; confirm recipient/mailbox; review logs/backups and access; verify runtime crawler enabled states and scheduler; and keep backend credentials out of frontend variables. No production environment values were read.

## 15. Founder decisions, founder review, and publication blockers

- Monitor the authorized public contact email; decide whether to create dedicated privacy and copyright addresses.
- Define what “relevant initiative concludes” means and how the date is recorded; approve manual or automated deletion ownership.
- Resolve founder's 90-day application, 30-day log and 90-day backup targets against future DPDP one-year retention provisions and legal/operational exceptions.
- Confirm legal identity and contact disclosure/grievance role for an individual operator.
- Decide how to handle contributor applications from under-18 users.
- Identify actual providers, regions, SMTP recipient, log/backup retention and scheduler/source enablement.
- Review each crawler's legal/contractual access and display rights; disable uncertain sources until cleared.
- Complete a founder-led, documented review of copyright, privacy, accuracy, and potential statutory notice handling, including current IT Rules timelines if applicable; record uncertainty and conservative operational choices.
- Confirm existing contributor rights before applying MIT.
- Founder to review public notices, terms, complaint timelines, takedown, cross-border processing, and security/breach duties against official sources; record unresolved questions and conservative actions.

See [`LEGAL-PUBLICATION-CHECKLIST.md`](./LEGAL-PUBLICATION-CHECKLIST.md) for status labels and pre-publication gates.

## 16. Final verdict

**NOT READY FOR CONTROLLED BETA OR PUBLIC LAUNCH.** Founder-managed review can continue without external counsel, but unresolved source rights, provider configuration, retention validation and rights questions remain. PostgreSQL migration/retention integration remains unverified, provider settings are unknown, crawler sources are not rights-cleared, retention remains gated off, and historical contributor/asset rights remain open. This is not a legal compliance guarantee.

## 17. Targeted blocker-resolution addendum (2026-11-15)

This addendum supersedes any earlier statements above about the current application fields, conclusion-date schema, retention implementation, raw crawler storage, User-Agent, child collection, logs, and present test results.

- New contributor applications no longer request a name, LinkedIn URL, or website URL. Existing legacy values are preserved. Current fields and exact tables are in `DATA-INVENTORY.md` and `RETENTION-IMPLEMENTATION.md`.
- Migrations `0006_retention_foundation.sql` and `0007_retention_constraints.sql` add a maintainer-recorded initiative conclusion date, non-null application relationship, state checks and retention hold. The protected conclusion operation uses a separate `HACKRADAR_MAINTAINER_SECRET`; cleanup is a dry-run-first CLI requiring both `--apply` and `RETENTION_DELETE_ENABLED=true`. The migrations were not applied, PostgreSQL integration was not available, and no scheduler/deletion was activated.
- New normalized crawler rows set `hackathons.raw_data` to NULL after in-memory parse/quality checks; new `raw_crawls` rows omit response bodies and headers. Existing raw crawl and listing data remain. Adapters use `HackRadarBot/1.0`. The empty-by-default `CRAWLER_APPROVED_SOURCES` allowlist and hard denylist gate all sources; no production config/DB row was changed. No source is cleared for reuse; see the source register/assessment.
- Application and SMTP failure logs now emit fixed event names without error payloads. Provider/router/DB logs are external and unverified.
- Child-related minimisation is implemented without adding age capture, age gate, parental checkbox or parent contact field. Section 9/Rule 10 decisions remain founder blockers.
- `LICENSE`, README, `CONTRIBUTING.md` and the PR template establish MIT for eligible founder-authorized original code and future contributions with explicit assent. Historical outside code contributions are excluded pending permission; see `CONTRIBUTOR-RIGHTS-ASSESSMENT.md`. Bundled asset ownership remains unverified. This is not a blanket repository-wide grant.
- Final checks for this sprint: backend unit tests, lint and build passed; frontend tests passed (14 files / 55 tests), TypeScript passed, and production build passed. Drizzle generation found no remaining schema diff after migrations/snapshots were aligned. No disposable PostgreSQL runtime migration test was possible.
- DPDP retention clarification: future Rule 6(1)(e) has a purpose-specific one-year security retention clause; Rule 8(1) concerns listed Third Schedule classes/thresholds and its schedule period; Rule 8(3)'s one-year minimum is for Seventh Schedule purposes. These provisions do not create a universal one-year HackRadar retention period. The founder should map actual fields and purposes against the cited rules before considering deletion; keep it disabled while material uncertainty remains.

See [`BLOCKER-RESOLUTION-REPORT.md`](./BLOCKER-RESOLUTION-REPORT.md) for workstream status, exact founder-managed actions, test results and launch blockers. Current verdict: **NOT READY FOR CONTROLLED BETA OR PUBLIC LAUNCH**. Provider, legal, source-rights, PostgreSQL integration and historical-license decisions remain open.
