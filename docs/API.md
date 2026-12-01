# API reference

Base URL: the deployed backend origin. The browser base URL is configured with `VITE_API_BASE_URL`.

## Public endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Process liveness and uptime; does not assert database health. |
| GET | `/health/ready` | PostgreSQL readiness check (`SELECT 1`); returns a generic 503 if unavailable. |
| GET | `/api/hackathons` | List/filter/sort hackathons. Query parameters include `q`, `search`, `mode`, `status`, `country`, `theme`, `platform`/`source`, `sort`, optional `limit` (integer 1–100), and optional `offset` (non-negative safe integer). Pagination is applied after filtering and sorting. Without pagination parameters, the existing full-array response is preserved. Pagination bounds response size but does not reduce the database read. |
| GET | `/api/hackathons/:slug` | Fetch one hackathon. |
| GET | `/api/contributors` | Public contributor list. |
| GET | `/api/fellowship/leaderboard` | Public fellowship leaderboard. |
| GET | `/api/fellowship/contributors/:username` | Public profile for a contributor. |
| POST | `/api/initiative/applications` | Submit a validated initiative application. JSON body, max 32 KiB. |
| GET | `/crawler/status`, `/crawler/history`, `/crawler/metrics`, `/crawler/queue`, `/crawler/cache` | Crawler status and monitoring data. |

Monitoring endpoints accept bounded query parameters; invalid values return 400. Unknown paths return 404 and unsupported methods return 405. Initiative validation errors are returned as JSON with an appropriate 4xx status. The application-submission mail integration is optional at runtime but must be configured for email delivery.

Public `/api/*` and `/crawler/*` requests share a PostgreSQL-backed per-IP rate limit. The default is 120 requests per 60 seconds. Responses include `RateLimit-*` headers; excess requests return JSON 429 with `Retry-After`. `/health*`, CORS preflight, and `/internal/*` are excluded from this public limiter. Internal routes still require bearer authentication.

## Internal endpoints

`/internal/crawl`, `/internal/lock/status`, `/internal/lock/release`, `/internal/intervals`, `/internal/queue/stats`, and `/internal/fellowship/contributions` require the bearer value configured as `HACKRADAR_INTERNAL_SECRET`. Never put this secret in a frontend variable.
