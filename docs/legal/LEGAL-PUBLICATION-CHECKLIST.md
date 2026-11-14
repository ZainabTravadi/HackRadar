> **Review status:** Founder-managed working document; not professionally reviewed. It is not legal advice, legal approval, or a compliance guarantee.

# Legal publication checklist

Status as of 2026-11-15. “Implemented” refers to repository evidence and does not mean legally approved.

| Item | Status | Evidence / next step |
|---|---|---|
| Privacy and Terms routes and footer links | Implemented and tested | Frontend suite passes, including route metadata and public Privacy page checks. |
| Contributor form purpose/privacy notice | Implemented and tested, pending documented founder review | New form no longer requests name, LinkedIn or website; email and contribution data remain. Age/school/other-person notice added. Verify provider configuration and child-data design. |
| Public privacy contact | Implemented in draft | Founder-authorized `zainabtravadi421@gmail.com`; verify mailbox is monitored. Dedicated project email is not configured. |
| Factual data inventory | Implemented; provider facts unverified | `DATA-INVENTORY.md`; confirm account settings, logs, backups, mail recipient and enabled crawler rows. |
| Cookie/analytics disclosure | Implemented as code inventory | No analytics or mounted cookie; Google Fonts import removed and system fonts used. No individual-level analytics or behavioral advertising. Re-audit on SDK/script changes and verify hosting dashboards. |
| Privacy requests and complaints | Manual process documented; not automated | Assign operator, verify mailbox monitoring, approve case log, response and escalation workflow. |
| 90-day application retention | Technical foundation implemented; inactive pending law and provider setup | `RETENTION-IMPLEMENTATION.md`; isolated migration validation, founder-managed review decision, founder-defined closure, scheduler and explicit delete opt-in required. |
| 90-day backups | Requires external configuration | Identify database/mail/hosting backup retention; primary row deletion does not erase older backups immediately. |
| 30-day technical logs | Requires external configuration | Confirm and configure Vercel, Heroku, DB, SMTP and any monitoring retention. |
| Abandoned submissions | No persistence found | No cleanup needed unless draft autosave is later introduced. |
| Crawler source and content rights | Technical reductions made; rights review remains a blocker | `CRAWLER-SOURCE-REGISTER.md` and `CRAWLER-RIGHTS-ASSESSMENT.md`; no source is green; Devpost and social/search sources red pending permission. Production state unverified. |
| Copyright/takedown workflow | Draft implemented; address/founder-recorded review decision incomplete | `COPYRIGHT-TAKEDOWN-PROCEDURE.md`; dedicated address absent; founder-managed review required. |
| India law and commencement review | Requires founder-managed review against current official sources | `LEGAL-REVIEW-CHECKLIST.md`; recheck Gazette changes and product role immediately before launch. |
| Child-data safeguards | Data minimisation implemented; founder decision required | `CHILDRENS-DATA-ASSESSMENT.md`; no age collection/gate/checkbox added. Section 9/Rule 10 scheduled 13 May 2027. |
| Provider list, regions, logs, backups | Requires operator/account evidence | No remote Vercel, Heroku, PostgreSQL, SMTP, or GitHub account inspected. |
| MIT license | Scoped MIT terms published; historical rights remain open | `LICENSE`, `LICENSING-DECISION.md`, `CONTRIBUTOR-RIGHTS-ASSESSMENT.md`; confirm founder authority, obtain permission for exact historical code contributions, and verify asset rights before claiming broader coverage. |
| Security/privacy tests | Local unit/static checks passed; integration unverified | Frontend 55/55, backend unit tests/lint/build passed. No staging database or provider account was available for integration/privacy checks. |
| Founder-managed publication review | In progress; not a professional/legal approval | Keep public legal content labeled as working drafts; record sources checked, unresolved questions, chosen safeguards, and review date. |

## Must block final publication

No production migration, cleanup, provider setting, crawler state, paid scheduler, deployment, or email was changed in this sprint.

- Founder reviews operator disclosures, DPDP transition analysis, grievance contact/duties, terms, and takedown process against current official sources; records uncertainty and conservative decisions without claiming legal approval.
- Operator confirms public identity/contact requirements and monitors the published email; decides whether to create dedicated privacy and copyright addresses.
- Hosting/database/mail providers, processing regions, mail recipient, backup lifecycle, and log retention are documented.
- Initiative closure event is defined and a safe retention mechanism is implemented/configured, or the operator approves a documented manual operational process.
- Crawler/source rights and enabled state are reviewed; uncertain/high-risk sources are disabled or limited until the founder documents a source-specific permission basis or limits/removes the source.
- Under-18 application handling is decided with safeguards in place before applicable DPDP provisions take effect.
- Founder confirms rights for founder-authored code; historical contribution permissions and bundled asset provenance are resolved before claiming repository-wide MIT coverage. The current LICENSE expressly scopes and excludes unresolved material.
