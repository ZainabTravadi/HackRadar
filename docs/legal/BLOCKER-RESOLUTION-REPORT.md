# Blocker resolution report

**Review date:** 2026-11-15. Scope is only the outstanding blockers from the prior final audit. Repository work and tests were local. No production database/provider access, migration, cleanup, crawler-state change, email, deployment, push or paid-service activation occurred. This is not a compliance certification or legal opinion.

## 1. Executive summary

Safe technical changes are implemented: the join form no longer solicits names or social URLs and gives a minor-aware notice without an age gate; remote Google Fonts were removed; application retention has a verified maintainer conclusion foundation and bounded lock-protected CLI requiring deletion, integration-test and legal-approval gates in addition to `--apply`; new normalized listing writes set `raw_data` to NULL and new raw-crawl rows omit response bodies/headers; selected crawler errors avoid logging URLs and provider error text; all source defaults are disabled and runtime requires an explicit allowlist; and MIT terms/PR assent are visible with identified historical exceptions. Final frontend/backend checks pass. No source is rights-cleared and production remains untouched.

The key blockers remain: Indian counsel must decide retention periods and child-application design; the migrations have not been applied/tested against an isolated PostgreSQL instance; no scheduler/provider/backup/log/SMTP dashboard settings could be verified; source rights are not cleared (no source is green); historical contributor rights and asset provenance are not proven; and public legal drafts remain unapproved. Deletion is intentionally inactive, and no production behavior was changed.

## 2. Workstream status

| Workstream | Status | Evidence / unresolved item |
|---|---|---|
| 1. Retention and automated deletion | **PARTIALLY RESOLVED — LEGAL REVIEW REQUIRED / EXTERNAL CONFIGURATION REQUIRED** | Migrations `0006`–`0008`, trusted conclusion operation, 90-day application policy foundation, dry-run CLI, advisory lock, bounded deletes, retry, metrics, holds and unit tests implemented. Disposable PostgreSQL integration is unavailable here; counsel must assess Rule 6/8; founder must define closure authority; scheduler/mail/backups remain unconfigured. |
| 2. Children's data | **PARTIALLY RESOLVED — LEGAL REVIEW REQUIRED** | Removed unnecessary name/LinkedIn/site fields from new application collection and disclosure; no age/DOB, parent contact, gate, fake consent or tracking added. Section 9/Rule 10 future scope, exemptions and consent mechanism require counsel and founder decision. |
| 3. Crawler rights and third-party data | **LEGAL REVIEW REQUIRED / FOUNDER ACTION REQUIRED** | Register covers each source; code/schema defaults disabled; empty-by-default allowlist is required in addition to denylist. New raw HTML/JSON/headers are not stored; User-Agent is truthful. Production state remains unverified and unchanged. |
| 4. Provider, backup, email and logs | **FOUNDER ACTION REQUIRED / EXTERNAL CONFIGURATION REQUIRED** | Repository provider inventory and exact verification checklist prepared; app error messages were sanitized. Actual Vercel, Heroku, PostgreSQL, SMTP, Scheduler, GitHub and analytics dashboard settings were not accessed. No 30-day log or 90-day backup retention is verified. |
| 5. MIT and contributor rights | **PARTIALLY RESOLVED — FOUNDER ACTION / LEGAL REVIEW REQUIRED** | MIT is now the standard for eligible founder-authorized code and prospective PR contributions with explicit assent. Root LICENSE, README, CONTRIBUTING and PR template describe scope. Identified historical non-founder code contributions are expressly excluded pending permission; asset provenance and complete external PR review remain outstanding. |

## 3. Actual code changes

- `frontend/src/pages/Join.tsx`, `frontend/src/pages/Privacy.tsx`, and related tests: new submissions ask for email, contribution choices/context, optional GitHub, and motivation; no name, LinkedIn URL, or website. Notices warn against age, school, third-party and sensitive details. Legacy database values are preserved.
- `backend/src/validators/initiative.ts`, `backend/src/services/initiativeApplications.ts`, `backend/src/server.ts`: validator/service stop storing and emailing removed fields; SMTP/request errors log static event names. Added a dedicated, no-fallback maintainer bearer check and a `POST /internal/initiatives/community-contributors/conclude` operation. It only transitions active→concluded, uses database `now()`, rejects unauthenticated/repeated operations, and accepts no caller-selected conclusion timestamp. No public cleanup endpoint exists.
- `backend/src/db/schema.ts`; `backend/src/db/migrations/0006_retention_foundation.sql`, `0007_retention_constraints.sql`; corresponding migration snapshots/journal: adds `initiatives` (`id`, `slug`, `status`, `concluded_at`, `created_at`, `updated_at`), seeds the existing contributor initiative active, backfills legacy applications, makes the historical `name` nullable, adds non-null `initiative_id`, the `retention_hold` flag, FK/index and state/conclusion checks. Existing application rows are not deleted or overwritten; old names/URLs remain. The existing Fellowship FK still cascades from application deletion; the initiative FK is restrictive.
- `backend/src/services/retention.ts`, `backend/src/ops/retentionOnce.ts`, `backend/package.json`, `.env.example`: `npm run retention:once` defaults to dry-run. Apply mode requires `--apply` and all three `RETENTION_DELETE_ENABLED`, `RETENTION_INTEGRATION_TESTS_PASSED`, `RETENTION_LEGAL_APPROVAL` values explicitly true. Those gates remain false; CLI prioritizes expired eligible rows, caps batches at 100, uses a PostgreSQL advisory lock, `SKIP LOCKED`, retries and aggregate-only metrics. No scheduler is enabled.
- `backend/src/crawler/core/rawCrawlStore.ts`, `backend/src/pipeline/normalizer.ts`: new raw crawl rows save only operational metadata, and normalized writes set `hackathons.raw_data` to NULL after in-memory parsing/quality checks; historic rows remain. `backend/src/crawler/core/sourceIntervals.ts` and migration `0008` set disabled defaults; runtime requires explicit `CRAWLER_APPROVED_SOURCES` membership and honors the hard denylist. No production environment setting or database row changed.
- `frontend/src/index.css`, `frontend/tailwind.config.ts`, `frontend/src/pages/Terms.tsx`, `Join.tsx`: removed third-party font calls and clarified code/content license boundaries, source/crawler data, contact route and age-aware form notice.
- Crawler User-Agent changed from a Chrome impersonation to `HackRadarBot/1.0 (+https://hackradar-nine.vercel.app/about)` in: `backend/src/crawler/adapters/angelhack.ts`, `devpost/config.ts`, `discord.ts`, `dorahacks/config.ts`, `eventbrite.ts`, `ethglobal.ts`, `github.ts`, `facebook.ts`, `devfolio/config.ts`, `google.ts`, `hack2skill/config.ts`, `hackclub.ts`, `linkedin.ts`, `lablab.ts`, `luma.ts`, `hackerearth/config.ts`, `meetup.ts`, `reddit.ts`, `telegram.ts`, `mlh/config.ts`, `reskilll.ts`, `twitter.ts`, `university.ts`, `unstop/config.ts`, and `taikai/config.ts`.
- `backend/src/utils/maintainerAuth.ts`, `safeLog.ts` and tests add timing-safe dedicated bearer validation and verify log output excludes arbitrary errors/PII.
- `LICENSE`, `README.md`, `CONTRIBUTING.md`, `.github/PULL_REQUEST_TEMPLATE.md`: MIT terms for eligible original code, explicit exclusions, prospective contributor grant and affirmative PR checkbox; historical contribution rights are not changed.

## 4. Database changes and tests

Migrations `0006_retention_foundation.sql` and `0007_retention_constraints.sql` preserve existing rows, associate legacy applications with the known community contributor initiative, and establish valid conclusion states/FK integrity. The contribution FK is `ON DELETE CASCADE`; deleting an eligible application removes linked Fellowship ledger rows. A retention hold prevents deletion. Existing contributions can therefore disappear when a linked application is deleted; counsel/product owner must decide whether a separate anonymized public ledger is justified before activation.

Drizzle migration generation was run with a dummy local-only URL and finally reported “No schema changes, nothing to migrate.” Migration tests statically check seeding/backfill, `NOT NULL`, check constraints and FK cascade/restrict declarations. `psql`/Docker PostgreSQL was unavailable; no disposable PostgreSQL server was used. Therefore actual PostgreSQL migration application, trigger/constraint behavior and cascade execution remain **unverified**. Production migrations were not applied.

Retention tests cover 89/90/91 days; active initiative, missing/invalid conclusion date, hold, dry-run, deletion opt-in gate, retry, duplicate and overlapping lock attempts, plus migration FK assertions. Maintainer auth and privacy-safe logging have unit tests. Source denylist has configuration tests. No HTTP integration or production database tests were run.

Commands executed and final outcomes:

- `cd backend; npm run test:unit` — passed, including validator, email, crawler config, authentication/logging, Fellowship and retention tests.
- `cd backend; npm run lint` — passed.
- `cd backend; npm run build` — passed.
- `cd frontend; npm run test` — passed, 14 files / 55 tests.
- `cd frontend; npx tsc --noEmit` — passed.
- `cd frontend; npm run build` — passed; existing Vite warning about SWC plugin performance remains informational.
- `cd backend; $env:DATABASE_URL='postgresql://migration:local-only@127.0.0.1:5432/migration_validation'; npm run db:generate -- --name retention_foundation` (and subsequent validation generation) — generated migration metadata; no connection/migration apply occurred; final run reported no schema changes.

## 5. Legal findings: current and future

Official instruments reviewed on 2026-11-15: [DPDP Act 2023, India Code](https://www.indiacode.nic.in/bitstream/123456789/22037/1/a2023-22.pdf), [commencement notification G.S.R. 843(E)](https://egazette.gov.in/WriteReadData/2025/267647.pdf), [final DPDP Rules 2025, G.S.R. 846(E), MeitY Gazette PDF](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), and [corrigendum G.S.R. 892(E)](https://egazette.gov.in/WriteReadData/2025/268455.pdf). The Rules PDF was opened and the exact commencement clause, Rules 6, 8, 10, 12, and relevant schedules reviewed. Rules 6/8 and child Rule 10 have not commenced as of this report.

**In force by 2026-11-15:** provisions commenced on publication per G.S.R. 843(E) and Rules 1, 2, 17–21; the Act's section 6(9) and section 27(1)(d) one-year phase began on 13 November 2026, as did DPDP Rule 4. These phased provisions are distinct from the main substantive duties.

**Enacted, future commencement:** most substantive Act provisions, including sections 3–17 and child section 9, and DPDP Rules 3, 5–16, 22–23 are scheduled for 13 May 2027 (18 months after publication). Section 9 then concerns under-18 personal data: verifiable parental consent before processing, no detrimental-effect processing, and restrictions on tracking/behavioral monitoring/targeted advertising subject to prescribed exemptions. Rule 10 sets the future parent identity/adult due-diligence framework. Rule 12/Fourth Schedule exemptions are limited to specified classes/purposes and conditions; no HackRadar exemption is evidenced. The Rules also define a transitional three-year clock for listed Third Schedule large e-commerce/online-gaming/social-media classes; their thresholds/service classification require counsel if HackRadar's role or scale changes.

**Retention interpretation:** future Rule 6(1)(e) says to retain relevant logs and personal data for one year for its specified security purposes (unauthorized-access detection, investigation, remediation, and continuity after compromise). It is not a universal one-year schedule for all applications/logs. Future Rule 8(1) applies to Third Schedule classes and gives a three-year period for listed purposes at thresholds (2 crore e-commerce, 50 lakh gaming, 2 crore social-media registered users). Rule 8(3)'s one-year minimum applies to Seventh Schedule purposes; the reviewed Seventh Schedule addresses specified State/instrumentality purposes. These texts do **not** establish a blanket one-year retention duty for all HackRadar data. The founder's 90-day applications and 30-day logs may conflict with Rule 6 for data used for covered security purposes or other law; counsel must map actual fields/logs and purposes before deletion. Founder preference was not overridden and deletion remains disabled.

**Other law:** current IT Intermediary Rules and 2026 amendments may apply depending on HackRadar's legal role. Source terms and copyright/public database rights remain source-specific; no broad permission was inferred. Legal interpretation must be supplied by qualified Indian counsel.

## 6. Founder action list

1. Decide and document the definition/authorized maintainer for the contributor initiative's actual conclusion. Do not mark it based on a scheduled event date. Configure a unique `HACKRADAR_MAINTAINER_SECRET` only in the backend provider secret store after the operation is approved.
2. Ask counsel to decide exact retention scope. Keep `RETENTION_DELETE_ENABLED`, `RETENTION_INTEGRATION_TESTS_PASSED`, and `RETENTION_LEGAL_APPROVAL` false; do not schedule `--apply`. Run only dry-run after an isolated database migration test.
3. Choose a scheduler provider and approve any cost. If Heroku Scheduler is selected, confirm app/root working directory, job `npm run retention:once`, 03:15 UTC schedule, timezone, plan/cost, run alerts and overlap behavior. Do not add deletion command before separate approval.
4. In Vercel, inspect project Settings/Environment Variables, deployment region/plan, Observability/Logs retention/access/log drains, and Analytics/Speed Insights toggles. Record actual values and request provider confirmation if no retention control is shown.
5. In Heroku, inspect app Settings/Config Vars (redact secrets), Resources (dyno region/plan and Scheduler jobs/cost), More → View logs, log drains, log access and effective retention. Confirm neither an unauthenticated operation nor deletion schedule is configured.
6. Identify PostgreSQL provider/region; verify TLS/encryption, backup/PITR frequency and period, access, restore procedure, expiration after row deletion and region/cross-border processing. Perform an isolated restore test before deleting.
7. Identify SMTP provider and actual recipient: inspect `RECEIVE_EMAIL`, then fallback `SMTP_TO`, `INITIATIVE_APPLICATION_TO`, `NOTIFICATION_EMAIL`, then `SMTP_USER`. Verify mailbox retention, logs, forwarding and access. Do not send test mail to real users; use controlled local sink/test mailbox.
8. Through an approved read-only production query only if/when separately authorized, inventory `source_intervals(source, enabled, interval_minutes)` and scheduler state; do not change any source during this verification.
9. Obtain source-owner/API permission and counsel disposition for each AMBER/RED row before adding any source to `CRAWLER_APPROVED_SOURCES`; keep the allowlist empty until then. Confirm the public About contact path and honest User-Agent are acceptable.
10. Confirm ownership of own code/assets; request explicit permission from historical code contributors for their identified changes, preserve permissions and attribution, and verify the exact historical file portions and external PR records. MIT applies only to eligible code under the root license.
11. Confirm the public privacy mailbox is monitored, legal contact identity/address requirements, and response process. Keep public legal text marked draft pending counsel.

## 7. Counsel action list

1. Determine whether DPDP Rule 6(1)(e) applies to any HackRadar application data, rate-limit data, app/provider logs, and email records; identify exact covered categories/purpose and required one-year retention/processor controls. Distinguish that security purpose from general retention.
2. Confirm Rule 8 scope: classify HackRadar under Third Schedule only if applicable; verify registered-user thresholds and the three-year transition clock. Determine whether Rule 8(3)'s Seventh Schedule state purposes apply at all. Identify any other Indian retention law governing application, backup, SMTP, logs or complaints.
3. Decide whether the proposed 90-day-after-verified-conclusion application period is lawful for pending/accepted/declined applications, legal holds and public Fellowship linkage; advise on linked ledger deletion/anonymization and email/backups.
4. Decide whether and how section 9/Rule 10 apply to a broad student-facing directory and optional contribution intake from children; identify a specific exemption if one truly applies, or prescribe compliant verifiable parental consent. Determine pre-commencement transitional/product action; no consent checkbox is implemented.
5. For each source in `CRAWLER-SOURCE-REGISTER.md`, review the current ToS/API contract, robots directives, automated access, copied fields, images/marks, attribution, rate limits, retention and takedown duties. Specifically assess Devpost's express automated scraping prohibition and social/search crawlers' lack of approved API evidence.
6. Decide whether HackRadar is an intermediary under current IT Act/Intermediary Rules for each public directory/API/community surface; specify grievance contact, response timelines, removal/notice process and records.
7. Review privacy/terms drafts, operator identity/contact disclosure, data processor/transfer wording, breach response, children's flow and public contribution/leaderboard rights.
8. Confirm founder ownership/authority; obtain MIT permissions for the identified historical code contributions; verify external PR records and asset provenance; ask counsel to review scoped carveouts and future contribution grant. A CLA is not required for the current lightweight process unless counsel/founder prefers it.

## 8. Remaining launch blockers

- No isolated PostgreSQL application of migrations or end-to-end retention execution; no production migration permitted/attempted.
- No counsel-approved application/log retention policy or child-data consent/exemption decision.
- No scheduler, provider backups/log retention/SMTP recipient or data location verified; no proof of deletion propagation to mailbox/backups.
- Source terms/permissions and actual crawler-enabled state are unresolved; no source is cleared green.
- Historical non-founder code permissions and bundled asset provenance remain unresolved; MIT applies only to eligible original code under the explicit scope in LICENSE. Mixed files require care until historical permissions are obtained.
- Privacy/Terms and takedown/grievance material remain drafts pending counsel/operator identity and mailbox confirmation.

## 9. Final verdict

**READY FOR COUNSEL REVIEW.** The implementation and evidence package are ready for qualified Indian counsel. This is not readiness for controlled beta or public launch: PostgreSQL migration/retention integration is still unverified, provider settings are unknown, crawler sources are not cleared, retention remains gated off, and historical contributor/asset rights remain open. No complete compliance claim is made.

## Supplemental resolution evidence (2026-11-15)

This section supersedes earlier conflicting implementation and test statements in this report. Migration `0008_crawler_safe_defaults.sql` alters the default for new `source_intervals` rows only; it does not edit existing rows. Every crawler source is disabled in code/schema by default and the scheduler requires explicit membership in the empty-by-default `CRAWLER_APPROVED_SOURCES` allowlist. Retention deletion requires `--apply` plus `RETENTION_DELETE_ENABLED=true`, `RETENTION_INTEGRATION_TESTS_PASSED=true`, and `RETENTION_LEGAL_APPROVAL=true`; checked-in values remain false. A disposable PostgreSQL service/tools were not available, so SQL execution and end-to-end retention behavior remain unverified. `npm run db:generate` reported no pending schema changes and `npx drizzle-kit check` passed migration metadata validation only.

Final test rerun: frontend 14 files / 55 tests passed; backend unit suite passed including privacy logging, license notice, source allowlist/kill switch, form validation, maintainer authorization, retention 89/90/91-day and legal-hold/retry/lock safeguards. Frontend lint/typecheck/build and backend lint/build passed; frontend lint reports seven existing Fast Refresh warnings. Runtime was Node 24.11.1/npm 11.6.2, not the Node 22 target. No deployment, production access, migration, deletion, crawler change, email, or push occurred.
