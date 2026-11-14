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

## Production start

```bash
npm start
```

The production entrypoint is `dist/server.js`. The web process listens on `0.0.0.0` and uses `process.env.PORT` when it is present.

The crawler bootstrap in `src/index.ts` is intentionally disabled by default in production. Set `RUN_STARTUP_TASKS=true` only if you explicitly want that one-off bootstrap behavior.

## Health check

- `GET /health` — process liveness.
- `GET /health/ready` — PostgreSQL readiness.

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

Required for internal crawler and Fellowship automation:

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
