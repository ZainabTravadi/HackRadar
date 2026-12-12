> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Retention implementation and operator runbook

Reviewed 2026-11-15. This describes code prepared locally; no production migration, deletion, scheduler activation, or provider configuration occurred. Deletion remains disabled until the documented founder review, isolated integration tests, and all existing operational gates are complete. External counsel is not a required milestone; the founder records a best-effort source-based decision.

## Schema and clocks

The private `initiative_applications` fields are `id`, legacy `name`, `email`, `github_username`, legacy `linkedin_url`, legacy `website_url`, `interests`, `contribution_areas`, `experience_level`, `availability`, `contribution_types`, `motivation`, `privacy_consent_at`, `privacy_policy_version`, `status`, `initiative_id`, `retention_hold`, `created_at`, and `updated_at`. `status` currently defaults to `pending`; there is no accepted/declined/resolved date or status mutation workflow. The `initiatives` fields are `id`, `slug`, `status`, `concluded_at`, `created_at`, and `updated_at`; DB checks restrict states to active with no conclusion timestamp or concluded with one. `initiative_id` is non-null after migrations, references `initiatives` with `ON DELETE RESTRICT`, and has an index.

The linked public `fellowship_contributions` fields are `id`, `repository`, `application_id`, `github_username`, `issue_number`, `linked_issue_numbers`, `pr_number`, `pr_url`, `difficulty`, `points`, `additions`, `deletions`, `merged_at`, and `created_at`; `application_id` is `ON DELETE CASCADE`. API rate-limit counters are `api_rate_limits(ip_hash, window_start, request_count)` and are not application records. No contact/feedback table or contact submission/resolution timestamp exists. The contributor form's unfinished state stays in component memory; no draft or partial application is sent or persisted. There is no independent contributor-submission table beyond the Fellowship ledger.

Migration `0006_retention_foundation.sql` adds and seeds the initiative, backfills existing applications to the known community contributor initiative, makes legacy `name` nullable, and adds the hold. `0007_retention_constraints.sql` makes initiative relationship non-null and adds state constraints. Existing application values and contribution rows are preserved.

`POST /internal/initiatives/community-contributors/conclude` requires a distinct `HACKRADAR_MAINTAINER_SECRET` bearer token. The token has no development fallback. The endpoint accepts no caller-supplied date, performs only active → concluded, records database `now()`, rejects repeats/missing initiatives with 409, and logs a static event plus initiative slug. It is not available to unauthenticated public users. Configure this credential only after the founder has decided the initiative actually concluded; scheduled event dates are not used.

## Engine and activation gates

`npm run retention:once` is dry-run by default. It examines at most 100 applications, prioritizing expired eligible rows so unresolved/active/held rows cannot starve later eligible records. It counts eligible and skipped and writes aggregate metrics without personal data. It uses a PostgreSQL advisory lock held on a single connection, `FOR UPDATE SKIP LOCKED`, an idempotent deletion predicate, and up to three bounded retries. A missing/invalid conclusion date, unresolved initiative or retention hold is not eligible. Application deletion cascades to its linked Fellowship contribution rows under the existing FK. `--apply` is insufficient: deletion also requires `RETENTION_DELETE_ENABLED=true`, `RETENTION_INTEGRATION_TESTS_PASSED=true`, and `RETENTION_LEGAL_APPROVAL=true`. The flag name is an existing technical gate: code checks only its boolean value and does not verify who set it. These are explicit operational attestations and remain false in the checked-in example; no integration test against disposable PostgreSQL or founder-recorded review decision is evidenced. A lost lock skips execution. A job is not active through an HTTP route.

Suggested schedule after founder approval: daily 03:15 UTC, using a trusted Heroku Scheduler command `npm run retention:once` (dry run). To activate deletion, explicitly set the opt-in flag and change command to `npm run retention:once -- --apply` only after isolated integration validation, documented review of applicable requirements and exceptions, repeated dry-run counts, and explicit founder authorization. Heroku Scheduler plan, cost, account and configured job are unknown; no paid service was activated. Do not put the maintainer secret in the scheduled command. Use a separate one-off trusted maintainer operation for conclusion marking.

The current engine handles historical application expiry only. There is no current contributor application collection, contact/feedback collection to retain, persisted abandoned submission to clear, or resolution timestamp/status lifecycle for a contact form. Rate-limit rows have their own opportunistic cleanup; provider logs and raw scrape records are not governed by this job. Notification email copies and provider backups need separate deletion/expiry procedures.

## Policy status

The 90-day-after-conclusion period is founder preference, not a legal conclusion. The 30-day technical log and 90-day backup targets are likewise not implemented by this command. Do not choose an expiry from an application's submission date or an event's scheduled end date. Rule 6(1)(e) of the DPDP Rules is scheduled for 13 May 2027 and specifies one-year retention of logs and personal data for detecting, investigating and remediating unauthorized access and enabling continued processing after compromise. Its scope is purpose-specific, not a blanket one-year retention rule for every application field or every technical log. Rule 8(3) is a separate minimum-one-year rule only for Seventh Schedule purposes; the Schedule concerns State/instrumentality purposes. Rule 8(1) applies to Third Schedule classes at thresholds: e-commerce entities with at least 2 crore registered users in India, online gaming intermediaries with at least 50 lakh registered users, and social-media intermediaries with at least 2 crore registered users. For listed purposes, the Third Schedule period is three years from the later of last relevant approach/rights exercise or Rules commencement. HackRadar does not appear to meet those scale/service categories based on repository product evidence, but classification and future scale need founder-managed review. The 90-day application and 30-day log preferences could conflict with the security purpose in Rule 6(1)(e) if covered data is used for that purpose. A blanket one-year reading of Rule 8 for all HackRadar data is not supported by the text reviewed.

## Tests and rollback

Backend unit tests cover day 89/90/91, missing/invalid conclusion dates, hold exclusion, dry-run, retry after transient failure, and duplicate-lock refusal. They use in-memory fixtures and do not connect to PostgreSQL. The migration has not been applied anywhere. Before non-production migration validation, create an isolated throwaway PostgreSQL database, apply migrations there, verify pre-existing rows remain, check cascade behavior, inspect due candidates, test restore/replay, then drop only that isolated database. Rollback is not data-neutral after deletion: reverting the migration requires restoring the old schema and any deleted applications/contribution rows from backup. Do not run destructive tests against production.

## Required actions

1. Founder documents answers to the precise retention questions in `LEGAL-REVIEW-CHECKLIST.md` and the blocker report.
2. Founder confirms the contributor initiative's actual scope and who may conclude it; then configures a strong, unique `HACKRADAR_MAINTAINER_SECRET` in the backend provider and records it in a secret manager.
3. Apply migration `0006` to an isolated test database, not production; inspect migration output and pre/post row counts.
4. Confirm a scheduler provider and price. Run daily dry-run, review aggregate results, then separately authorize deletion activation.
5. Confirm database/mail backup retention and provide an out-of-band deletion process for notification mail and backup restore replay.

## Founder-managed legal questions

- Does Rule 6(1)(e), once effective, require one-year retention of application personal data and processing logs for the narrow security purposes in HackRadar's actual security design, and what fields/logs fall within that purpose?
- Does Rule 8(3) apply at all to HackRadar, given the Seventh Schedule purposes reviewed; does any other law require retention of application, rate-limit, SMTP, or hosting-log data?
- Is a 90-day-after-conclusion period appropriate for pending/declined/accepted contributor applications, public Fellowship attribution, requests/holds and legal claims?
- What event constitutes conclusion of the current contributor initiative and who is legally/operationally authorized to record it?
- How should email copies and backups be erased, and may a hold or minimum retention requirement override a deletion request?
