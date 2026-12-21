# Security notes

- Keep backend secrets in Heroku Config Vars or local ignored `.env` files. Frontend `VITE_*` values are public at build time.
- Keep `FRONTEND_URL` restricted to the exact production frontend origin and local development origins. The backend does not use credentialed CORS.
- Keep `HACKRADAR_INTERNAL_SECRET` strong and private; it protects crawl, contribution mutation, and crawler operational endpoints (`/crawler/status`, `/crawler/history`, `/crawler/metrics`, `/crawler/queue`, `/crawler/cache`).
- The API applies a request body size limit and parameterized database filters. Keep crawler monitoring inputs bounded and reviewed.
- Public API routes use PostgreSQL-backed, per-IP shared fixed-window rate limiting. Configure `PUBLIC_RATE_LIMIT_MAX` and `PUBLIC_RATE_LIMIT_WINDOW_MS`; migration 0003 is required. `/health*`, preflight, `/internal/*`, and `/crawler/*` operational routes are excluded. Internal and crawler operational routes require `HACKRADAR_INTERNAL_SECRET`. The historical initiative-application endpoint also uses a separate shared database bucket configured by `INITIATIVE_RATE_LIMIT_MAX` and `INITIATIVE_RATE_LIMIT_WINDOW_MS` (defaults 5/hour); no process-local raw-IP limiter is used.
- The internal crawler endpoint requires `HACKRADAR_INTERNAL_SECRET`. The recurring Heroku Scheduler job runs `npm run crawl:once` inside a trusted one-off dyno and does not send the internal secret over HTTP. Keep the secret in Heroku Config Vars and never in frontend variables, Scheduler command text, or logs.
- Crawlers make outbound requests to upstream event sources. Treat upstream URLs and redirects as untrusted. Do not expose a generic URL-fetch proxy; review DNS/IP and redirect constraints before adding arbitrary URL submission.
- Use TLS for production database, SMTP, and frontend/backend traffic. Avoid logging request bodies, credentials, or historical applicant personal data.
- Keep dependencies and Node.js current; review `npm audit` advisories before upgrades.
- On the 2026-11-14 audit, both production dependency trees were clean (`npm audit --omit=dev`). Full audits still reported moderate advisories in development-only tooling (backend Drizzle Kit/esbuild and TypeScript ESLint; frontend TypeScript ESLint and Tailwind typography parser dependencies). These do not ship in the production app bundle, but should be revisited during tooling upgrades.
- Report suspected vulnerabilities privately using the contact instructions in the repository root `SECURITY.md`.
