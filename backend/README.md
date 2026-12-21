# HackRadar Backend

This package contains the Node.js + TypeScript API, crawler runtime, and fellowship services for HackRadar.

## Development

```bash
npm ci
npm run dev
```

## Validation

```bash
npm ci
npm run test:unit
npm run build
```

## Team matching

Apply migrations through 0012 and set a dedicated random `TEAM_AUTH_SECRET` (at least 16 characters) on every production instance. Development uses a temporary key when unset, so restarting the server signs users out. The optional `GITHUB_TOKEN` stays on the backend.

Open **Community > Teams** or **Find teammates** on an event. New profiles are private. Enable both visibility and matching to receive invitations. Existing team members can see one another's profiles. For student, regional and invitation-only events, use **Find Compatible Teammates** to confirm eligibility for that event. This is self-reported. Ranking uses deterministic profile, theme, role and skill scores.

## Database migrations

Run commands from `backend/`. The active schema is `src/db/schema.ts` and the
only active migration history is `src/db/migrations/`, including its journal
and snapshots. Set `DATABASE_URL` to an explicitly chosen disposable local
PostgreSQL database for development; do not use production credentials when
validating a change.

```sh
npm run db:generate  # after editing the schema; review generated SQL and metadata
npm run db:check     # static journal, files and snapshots; no connection needed
npm run test:migrations
npm run db:migrate   # applies journaled migrations to DATABASE_URL
```

`db:generate` requires `DATABASE_URL` in the Drizzle configuration even though
generation does not apply migrations. `db:check` does not execute SQL or verify
the live database. For existing databases, follow the backup and migration
history preflight in [Production Readiness](../docs/PRODUCTION-READINESS.md)
before running `db:migrate`. Never apply the legacy reference SQL separately.

## Production start

```bash
npm start
```

The production entrypoint is `dist/server.js`. The web process listens on `0.0.0.0` and uses `process.env.PORT` when it is present.

The crawler bootstrap in `src/index.ts` is intentionally disabled by default in production. Set `RUN_STARTUP_TASKS=true` only if you explicitly want that one-off bootstrap behavior.

## Health check

- `GET /health` — process liveness. Public; no authentication required.
- `GET /health/ready` — PostgreSQL readiness. Public; no authentication required.

Crawler operational endpoints (`GET /crawler/status`, `/crawler/history`, `/crawler/metrics`, `/crawler/queue`, `/crawler/cache`) require `Authorization: Bearer <HACKRADAR_INTERNAL_SECRET>`.

## Environment

Required for production database access:

- `DATABASE_URL`

Use a TLS-enabled database in production. `DATABASE_SSL` defaults to enabled for non-local database URLs and defaults to disabled for localhost; set it to `false` only for a trusted local database.

Required for initiative submission mail:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS`
- `RECEIVE_EMAIL`

Optional mail tuning:

- `SMTP_FROM`
- `SMTP_SECURE`
- `SMTP_REQUIRE_TLS`
- `SMTP_TIMEOUT_MS`

Required for Fellowship and GitHub-backed contributor data when those features are used:

- `GITHUB_TOKEN` or `GH_TOKEN`
- `GITHUB_REPOSITORY`

Required for cross-origin browser access from the frontend:

- `FRONTEND_URL`
- `FRONTEND_ALLOWED_ORIGINS` (optional comma-separated exact origins, for example approved Vercel preview origins)

Required for internal crawler, crawler operational monitoring, and Fellowship automation:

- `HACKRADAR_INTERNAL_SECRET`

The public API limiter uses PostgreSQL migration `0003_api_rate_limits.sql` and is configured with `PUBLIC_RATE_LIMIT_MAX` (default 120) and `PUBLIC_RATE_LIMIT_WINDOW_MS` (default 60000). Contributor submissions use an additional shared bucket with `INITIATIVE_RATE_LIMIT_MAX` (default 5) and `INITIATIVE_RATE_LIMIT_WINDOW_MS` (default 3600000). Use `RATE_LIMIT_HASH_SECRET` only if `HACKRADAR_INTERNAL_SECRET` is not set; production internal endpoints still require the latter. Migration `0005_persist_privacy_consent.sql` adds audit fields for accepted contributor applications.

Optional runtime controls:

- `PORT` for the HTTP listener (Heroku supplies this in production)
- `RUN_STARTUP_TASKS`
- `LOCAL_SCHEDULER`
- `ENABLE_DISCOVERY`
- `ENABLE_INCREMENTAL`
- `LOCK_TTL_MS`
- `MAX_CONCURRENT_SOURCES`
- `CRAWL_JOB_TIMEOUT_MS`
- `CHROME_BIN` (optional; Heroku Chrome for Testing exposes `chrome` on `PATH`)

## Heroku notes

- Deploy `backend/` as the app root (for a monorepo checkout, see [`docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md)).
- Heroku's Node.js buildpack runs the package build and the included `Procfile` starts `npm start`.
- Set the environment variables in Heroku Config Vars; the app needs `DATABASE_URL` and `FRONTEND_URL` at minimum.
- Configure Heroku Scheduler to run `npm run crawl:once` as a one-off dyno; do not run the recurring crawl from an in-process interval or an HTTP cron call.
- Apply reviewed migrations manually; see [`docs/PRODUCTION-READINESS.md`](../docs/PRODUCTION-READINESS.md).
