> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Data retention schedule (draft for operator approval)

The periods below record founder preferences, not confirmed legal conclusions. No production data was inspected or deleted. A local dry-run-first application retention command and conclusion-date foundation now exist; no migration or scheduler was activated. Rule 6(1)(e) and Rule 8(3) are scheduled for 13 May 2027 but have distinct scopes. Rule 6(1)(e) is for specified security detection/investigation/remediation and continuity purposes; Rule 8(3)'s minimum is tied to Seventh Schedule purposes, not every private service. The founder must document an applicability assessment before considering destructive retention; keep it disabled while material uncertainty remains.

| Data | Target | Clock start | Current behavior | Required implementation / owner action |
|---|---|---|---|---|
| Initiative applications | 90 days after the relevant initiative concludes | Verified conclusion date recorded by a separate-secret maintainer operation; never scheduled event end date | Migration `0006` adds `initiatives.concluded_at`, status and application FK/hold. Internal endpoint requires `HACKRADAR_MAINTAINER_SECRET`, records DB time on active→concluded, and is absent without the secret. `npm run retention:once` is dry-run by default; bounded batches, PG advisory lock, cascade FK, retry and aggregate metrics. Deletion requires `--apply` and `RETENTION_DELETE_ENABLED=true`, `RETENTION_INTEGRATION_TESTS_PASSED=true`, `RETENTION_LEGAL_APPROVAL=true`. The code checks a boolean and does not verify an external reviewer. Values remain false; no migration/scheduler activated, no production data accessed/deleted. | Founder defines scope and who can conclude; founder-managed review resolves period; validate migration in isolated DB; choose/price scheduler and monitor. See `RETENTION-IMPLEMENTATION.md`. |
| Contact/feedback submissions | 90 days after resolution | Resolution date | No contact/feedback form or stored contact table found. | Reassess if such a feature is added. |
| Technical logs | 30 days preferred | Log event timestamp | Application error paths now avoid logging error objects and SMTP errors with potential email/provider content; crawler operational logs remain. Provider log retention is unknown. | Confirm Vercel/Heroku/database/SMTP logs; Rule 6(1)(e) security evidence scope and one-year duration require founder-managed review; do not force 30 days for covered security records. |
| Abandoned submissions | Delete when no longer needed; short period only if persisted | Partial submission timestamp | Join form state is held in component memory and no local/session storage or backend draft endpoint was found. | No abandoned form cleanup needed for the inspected form. Re-audit before adding autosave/draft support. |
| Backups | 90 days | Backup creation date | No provider backup configuration was accessible or evidenced in repo. | Confirm provider and backup lifecycle. Primary deletion does not immediately remove data from older backups; restore procedures must reapply deletion where appropriate. |
| Public event listings and crawler state | No founder period supplied | N/A | New normalized writes omit serialized source payloads; new raw crawl rows omit bodies/headers. Existing `hackathons.raw_data`, descriptions and source URLs are not automatically expired. | Set separate source freshness and operational retention policy; do not conflate this with personal-data retention. |
| Rate-limit counters | Short operational window | Window start | Best-effort delete after two windows, kicked off every 100 requests. | Consider a reliable cleanup schedule if exact deletion is required; log cleanup failure without address/hash. |

## Safe deletion design and limits

The application job uses a verified conclusion date, bounded selection/deletion, idempotent predicates, advisory lock, retries and aggregate-only output. It safely skips null dates and holds. It does not implement contact-resolution retention (no table/form exists), logging retention, backups, mail deletion or raw crawl/listing expiry. It must be validated in an isolated database before any activation. Heroku Scheduler is documented, but its actual configuration and cost are unknown.

## Manual procedure until automation exists

1. Record the conclusion date in an approved operational register once the founder defines the relevant initiative.
2. At the 90-day date, identify due application records in staging/read-only review first.
3. Review legal/security hold needs and linked public Fellowship attribution; separate operational attribution from private contact fields where justified.
4. Delete approved primary database records and coordinate mailbox deletion with its provider/account owner.
5. Record only aggregate outcome, date, and operator action; no personal details in the audit record.
6. Note the expected backup expiry date and do not claim backup erasure before expiry. Apply deletion again after restoring a backup before putting restored data into service.

No production deletion, migration, scheduler configuration, or provider setting change was performed. See `RETENTION-IMPLEMENTATION.md` for activation gates and exact founder-managed legal questions.
