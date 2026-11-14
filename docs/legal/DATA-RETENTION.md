> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Data retention and deletion

Current implementation and founder targets are documented in [`RETENTION-SCHEDULE.md`](./RETENTION-SCHEDULE.md). There is no automated application retention/deletion job. The database has no initiative-conclusion or application-resolution timestamp. API rate-limit hashes are cleaned opportunistically, which is not an exact retention guarantee. Provider log, backup and email retention are unverified.

Privacy requests use the manual process in [`RIGHTS-REQUEST-PROCEDURE.md`](./RIGHTS-REQUEST-PROCEDURE.md). No production data was inspected, migrated, or deleted during this audit.

The founder should assess the interaction of preferred targets (90 days for applications, 30 days for logs, 90 days for backups) with DPDP Rules 2025 Rules 6 and 8, scheduled for commencement on 13 May 2027, and applicable legal holds. Do not describe the target periods as implemented or promise immediate deletion from backups.
