# Production deployment readiness

Audit date: 2026-11-14. No production database, deployment account, or scheduler was accessed or changed during this work. The repository changes prepare a deployment; they do not verify a live deployment.

## Database and migrations

The backend uses PostgreSQL through `pg` and Drizzle. The pool is lazy, capped at 10 connections per dyno, with a five-second connection timeout. Local loopback URLs disable TLS automatically. Remote URLs use TLS with certificate verification. Production startup rejects `DATABASE_SSL=false` for a remote database. Leave `DATABASE_SSL` unset in Heroku.

`GET /health` is a liveness check. `GET /health/ready` runs `SELECT 1` and returns 503 with a generic response if PostgreSQL is unavailable. Neither endpoint returns connection details.

The active migration directory is `backend/src/db/migrations`, as configured in `backend/drizzle.config.ts`. Drizzle uses `backend/src/db/migrations/meta/_journal.json` as its migration journal. The ten journaled migrations are:

1. `0000_free_magdalene.sql` — baseline enums and crawler/hackathon tables.
2. `0001_create_initiative_applications.sql` — initiative application submissions.
3. `0002_fellowship_contributions.sql` — Fellowship contribution ledger and difficulty enum.
4. `0003_api_rate_limits.sql` — shared, hashed-IP rate-limit counters.
5. `0004_crawl_job_runs.sql` — durable crawl-job state and outcome summaries.
6. `0005_persist_privacy_consent.sql` — nullable privacy consent timestamp and policy version fields.
7. `0006_retention_foundation.sql` — initiatives, application-to-initiative association, and retention-hold foundation; assigns existing applications to the community-contributors initiative.
8. `0007_retention_constraints.sql` — makes initiative association mandatory and adds initiative status/conclusion constraints.
9. `0008_crawler_safe_defaults.sql` — changes the default for source interval enablement to false.
10. `0010_legal_vengeance.sql` — makes historical initiative application linkage and difficulty fields nullable for GitHub-first contribution records.

Run all ten journaled migrations in order for a new empty database. The separate `backend/db/legacy/0001_production_infrastructure.sql` file is retained for historical reference only. It is not part of the Drizzle journal and must not be applied as an additional migration. The former duplicate SQL file under `backend/db/migrations/` and its standalone manual runner have been removed; use the Drizzle migration command instead.


Before migrating an existing database, take and verify a provider backup, inspect `drizzle.__drizzle_migrations` and `information_schema`, compare every object with the active migration files, and write a database-specific reconciliation plan. If the baseline objects already exist without a matching Drizzle history, do not run `db:migrate`: a Drizzle journal row is not proof that the corresponding objects match. Reconcile history and schema deliberately first. Drizzle stores migration hashes and timestamps in its database tracking table and decides which migrations to run using the latest recorded timestamp; it does not prove that earlier hashes, rows, or schema objects match. Missing or incompatible history can therefore cause migrations to be skipped or attempted again. Moving files does not reconcile that history. Never edit applied migration files or insert tracking rows merely to make a deployment pass. Never use `db:push` for production. Local validation does not establish the state or compatibility of any deployed database.

For a **new, empty database only**, after reviewing its target URL:

```sh
cd backend
npm ci
npm run db:check
npm run db:migrate
```

This is a manual command. The web process does not run migrations at startup. On Heroku, deploy the reviewed backend, put the app in maintenance mode or keep web dynos stopped, take a backup, run `heroku run --app <app> npm run db:migrate`, check `/health/ready`, then restore web traffic. Do not run this command against an existing database until the preflight above is complete.

## Crawler and Chromium

The `lablab` adapter uses Playwright **1.59.1**, locked in `backend/package-lock.json`. That package requests Chromium revision **1217**, Chrome for Testing **147.0.7727.15**. Plain Heroku Node builds do not install that browser. The adapter now supports `CHROME_BIN`, uses `chrome` from `PATH` in production when it is not set, passes Heroku-compatible headless/no-sandbox flags, uses a navigation timeout, and always closes the browser. Source failures are reported by the scheduler rather than taking down the API process.

For a Heroku-24 app, use Heroku's maintained [Chrome for Testing buildpack](https://github.com/heroku/heroku-buildpack-chrome-for-testing) (`heroku-community/chrome-for-testing`), followed by Node.js. Heroku's [Heroku-24 stack notes](https://devcenter.heroku.com/articles/heroku-24-stack) state that the old `heroku/google-chrome` buildpack is incompatible. Chrome for Testing is supplied at build time and exposed as `chrome` on dyno `PATH`; HackRadar does not download browser binaries at runtime. The buildpack tracks latest Stable, so after a build compare `chrome --version` with Playwright's requested version. If they differ, verify the adapter against the new browser and update/lock Playwright deliberately before expecting Lablab crawling to work. Check the actual path with `heroku run --app <app> -- which chrome`; set `CHROME_BIN` only if PATH resolution fails.

The crawl-once command has a hard process timeout (`CRAWL_JOB_TIMEOUT_MS`, default 25 minutes; maximum two hours) and requires `LOCK_TTL_MS` to be longer (default 35 minutes). The scheduler renews its PostgreSQL lock every minute while a run is active, so a healthy long-running job keeps other dynos from starting a duplicate. Existing per-source request timeouts and retry handling remain in place. Each run starts a durable row in `crawl_job_runs`, finishes with `succeeded`, `failed`, or `skipped`, and reports source totals. If a dyno is killed at the global timeout, the row stays `running` until the next job marks it failed as stale; its distributed lock is left to expire. Schedule no more frequently than hourly with the defaults. Source-level success/failure details remain in `crawler_metrics`. Hackathon persistence uses the existing source/source-id unique key to avoid duplicate rows.

The browser buildpack and browser version should be validated on a staging app before relying on this source. No Heroku dyno or browser execution was available here.

## Recurring crawl scheduling

Use **Heroku Scheduler** to run `npm run crawl:once` hourly as a one-off dyno. This avoids an always-on clock dyno and keeps the recurring job inside the trusted Heroku app environment. The command calls `productionScheduler.runFullCycle()` directly; it does not send `HACKRADAR_INTERNAL_SECRET` over HTTP or put the secret in a Scheduler command. The scheduler and web process share PostgreSQL, so the existing distributed `scheduler_run` lock prevents overlap across dynos. A lock collision is logged as a skipped job. Failed source runs are recorded in crawler metrics and cause a nonzero one-off process exit so they are visible in Scheduler logs.

The authenticated `POST /internal/crawl` remains protected by `Authorization: Bearer <HACKRADAR_INTERNAL_SECRET>`. Do not paste the secret into a Scheduler command, GitHub workflow, browser variable, ticket, or log. A complete crawl may exceed Heroku's 30-second initial response window, so use the direct one-off command for recurring runs rather than calling the HTTP endpoint from a remote cron service. See [Heroku request timeouts](https://devcenter.heroku.com/articles/request-timeout).

Heroku Scheduler is documented as a free add-on with runs every 10 minutes, hourly, or daily; its one-off dynos count toward the app's dyno usage and its execution is not guaranteed. Actual dyno cost depends on the app's selected dyno plan and run duration. No add-on or paid capacity was provisioned here. See [Heroku Scheduler](https://devcenter.heroku.com/articles/scheduler) and its [long-running job alternatives](https://devcenter.heroku.com/articles/scheduler#long-running-jobs). The backend currently specifies Node.js 22; Heroku's [Node.js support reference](https://devcenter.heroku.com/articles/nodejs-support) lists Node 22 as Maintenance LTS.

Manual setup after approval: in the Heroku Dashboard, open **Resources â†’ Add-ons**, add Heroku Scheduler, open its dashboard, add `npm run crawl:once`, select **Hourly**, choose an available dyno size, and run it once manually in staging first. Verify one-off dyno logs for `crawl_job_completed`, then inspect authenticated `GET /crawler/history` (`Authorization: Bearer <HACKRADAR_INTERNAL_SECRET>`) and listing freshness. If using CLI, `heroku addons:create scheduler:standard --app <app>` provisions the add-on and must only be run after approving any resulting dyno usage. Do not configure the bearer secret in the command.

## Shared public API rate limiting

Public `/api/*` routes use atomic PostgreSQL fixed-window counters shared across dynos. The client address is HMAC-SHA256 hashed with `HACKRADAR_INTERNAL_SECRET` (or `RATE_LIMIT_HASH_SECRET`) before storage; raw addresses are not stored. Heroku appends the address detected by its router at the right of `X-Forwarded-For`, so the backend uses the rightmost valid address and falls back to the socket address. This is specific to the documented Heroku router behavior; do not put the app behind another proxy without rechecking the trusted-hop rule.

Defaults are 120 requests per IP per 60 seconds. Configure `PUBLIC_RATE_LIMIT_MAX` and `PUBLIC_RATE_LIMIT_WINDOW_MS`. Responses include standard RateLimit headers and `Retry-After` on 429. `/health`, `/health/ready`, OPTIONS preflights, `/internal/*`, and `/crawler/*` operational routes are excluded; internal and crawler operational routes retain bearer authentication. Contributor applications also have a stricter PostgreSQL-backed bucket: defaults 5 per IP per hour, configured by `INITIATIVE_RATE_LIMIT_MAX` and `INITIATIVE_RATE_LIMIT_WINDOW_MS`.

The table requires migration 0003 before public API traffic is enabled. Each public API/monitoring request uses a PostgreSQL write, so monitor database load and pool saturation. Expired windows are periodically cleaned up. This uses the existing database and provisions no Redis service.

## Vercel configuration

Create/import a Vercel project with:

- Root Directory: `frontend`.
- Node.js: `22.x`.
- Install Command: `npm ci`.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- Environment variables: `VITE_API_BASE_URL=https://<heroku-app>.herokuapp.com` and `VITE_SITE_URL=https://<canonical-domain>`.

Set variables for Production and the Preview/Development environments you intend to use. These `VITE_*` values are public build-time settings; never put database, SMTP, GitHub, or internal secrets in Vercel frontend variables. Add each exact Vercel preview origin that needs API access to Heroku `FRONTEND_ALLOWED_ORIGINS`.

## Heroku configuration

Use a Heroku-24 stack if that is the selected app's stack, the Node.js buildpack, and Node.js 22 (the backend engine is `>=22 <23`). The Heroku Node.js buildpack recognizes the backend's `package.json` and lockfile when the deployed root is `backend/`. This monorepo's documented deploy method uses a backend subtree; Heroku does not deploy a subdirectory by selecting it in the dashboard.

For Chromium, ensure Chrome for Testing precedes `heroku/nodejs` in **Settings â†’ Buildpacks**. On a new app, the equivalent CLI setup is:

```sh
heroku buildpacks:add -i 1 heroku-community/chrome-for-testing --app <app>
heroku buildpacks:add -i 2 heroku/nodejs --app <app>
```

Check the existing buildpack list first so the Node buildpack is not duplicated. Existing app buildpack changes are infrastructure changes and are not performed by this audit.

Heroku Config Vars:

| Variable | Required value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | PostgreSQL provider connection string; keep private. |
| `DATABASE_SSL` | Unset for verified TLS to remote databases. |
| `FRONTEND_URL` | Exact canonical frontend origin; current value `https://hackradar-nine.vercel.app`. |
| `FRONTEND_ALLOWED_ORIGINS` | Optional comma-separated exact approved preview origins. |
| `HACKRADAR_INTERNAL_SECRET` | Long random secret; private Heroku Config Var. |
| `PUBLIC_RATE_LIMIT_MAX` | Optional; default `120`. |
| `PUBLIC_RATE_LIMIT_WINDOW_MS` | Optional; default `60000`. |
| `CRAWL_JOB_TIMEOUT_MS` | Default `1500000` (25 minutes). |
| `LOCK_TTL_MS` | Must exceed job timeout; default `2100000` (35 minutes). |
| `CHROME_BIN` | Usually unset; `chrome` is resolved on PATH. |
| `RECEIVE_EMAIL`, `SMTP_*` | Optional; set only if application notifications are required. |
| `GITHUB_TOKEN`, `GITHUB_REPOSITORY` | Optional; set only for GitHub-backed fellowship data. |

Heroku supplies `PORT`; the backend binds `0.0.0.0`. No production variables were read or changed.

## Deployment commands

Build and deploy only the backend subtree after reviewing the changes and confirming the target app:

```sh
cd backend
npm ci
npm run lint
npm run test:unit
npm run build
cd ..
heroku git:remote --app <heroku-app>
git subtree push --prefix backend heroku main
```

The existing `backend/Procfile` starts `npm start`; `heroku-postbuild` builds TypeScript. Do not deploy from the repository root with the Node buildpack. Run migrations separately using the database procedure above.

For Vercel, import the existing Git repository and set its project Root Directory and environment variables as listed above. If the dashboard is not already connected to the intended project, use **Add New â†’ Project**, choose this repository, set Root Directory to `frontend`, enter the install/build/output settings, add the variables, and deploy after review. No Vercel project was modified.

## Integration checks and evidence

Local checks available without a database: `npm ci`, `npm run lint`, `npm run test:unit`, `npm run build`, and `npm run smoke:production` from `backend/`. The production-start smoke test verifies process liveness, safe database readiness failure when no URL is configured, CORS preflight, and unauthenticated internal-route rejection. It does not claim PostgreSQL, public endpoint, crawler, or frontend integration success.

For staging, use a dedicated staging app and dedicated disposable/test PostgreSQL database. Apply reviewed migrations manually to that database, then configure:

```sh
cd backend
$env:HACKRADAR_TEST_ENVIRONMENT = 'staging' # PowerShell; use export on POSIX
$env:HACKRADAR_TEST_API_BASE_URL = 'https://<staging-backend>'
$env:HACKRADAR_TEST_FRONTEND_ORIGIN = 'https://<staging-frontend>'
$env:HACKRADAR_TEST_RATE_LIMIT_MAX = '120' # set this to the backend's PUBLIC_RATE_LIMIT_MAX
npm run test:integration
```

The integration script checks health/readiness, hackathon listing/search/filter, contributor and profile endpoints, leaderboard, invalid application payloads, CORS, missing internal authorization, and a 429 response. It sends no valid application and does not create data. To test a real crawl, run `heroku run --app <staging-app> npm run crawl:once` after confirming all configured sources are safe to crawl. This runs the full crawler and writes to the staging database; it is intentionally separate from the read-only integration script and must never target production during this phase.

Production smoke checks should be read-only: verify `/health`, `/health/ready`, `/api/hackathons`, `/api/contributors`, `/api/fellowship/leaderboard`, frontend homepage, CORS from the live frontend, and HTTPS/canonical URLs. Do not run the opt-in crawl or integration script against production. A real browser journey from the deployed frontend and PostgreSQL-backed staging run were unavailable during this audit.

## Rollback

1. Roll back the Vercel deployment to the last known working deployment in Vercel's Deployments view.
2. Roll back the Heroku release with `heroku releases --app <app>` and `heroku rollback <release> --app <app>` after reviewing the target release.
3. Keep additive tables, including `api_rate_limits`, in place during code rollback. The previous code ignores the new table. There is no safe generic down migration; do not drop tables or migration history as part of rollback.
4. If a migration or schema mismatch caused failure, stop traffic, restore/recover from the verified database backup under the provider's documented process, and reconcile the Drizzle history before resuming. Never reset production to make migrations pass.
5. Disable/pause the Scheduler job in its dashboard if repeated failures or excess load occur. Re-enable it only after the cause is fixed and a staging run succeeds.

## Remaining manual actions

- Confirm the Heroku app, stack, dyno type, current buildpacks, and approved production domain.
- Confirm or provision (outside this code change) a PostgreSQL service and review connection capacity, backups, and SSL requirements.
- Reconcile the existing database schema and Drizzle migration history before applying any migrations; no production migration was run.
- Configure Heroku and Vercel variables and buildpacks in their dashboards; keep secrets out of frontend variables.
- Validate Playwright/Chrome version and a Lablab crawl on staging.
- Add and configure Heroku Scheduler only after approving one-off dyno usage; run staging jobs and verify crawl freshness.
- Run the staging integration suite, then read-only production smoke checks after deployment.
- Confirm custom-domain DNS/HTTPS and Google Search Console ownership/sitemap steps in `docs/DEPLOYMENT.md`.
