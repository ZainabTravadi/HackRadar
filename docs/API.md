# API reference

Base URL: the deployed backend origin. The browser base URL is configured with `VITE_API_BASE_URL`.

## Public endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Process liveness and uptime; does not assert database health. |
| GET | `/health/ready` | PostgreSQL readiness check (`SELECT 1`); returns a generic 503 if unavailable. |
 fix/slug-source-id-collisions
| GET | `/api/hackathons` | List/filter/sort hackathons. Query parameters include `q`, `search`, `mode`, `status`, `country`, `theme`, `platform`/`source`, `sort`, optional `limit` (integer 1–100), and optional `offset` (non-negative safe integer). Pagination is applied after filtering and sorting. Without pagination parameters, the existing full-array response is preserved. Pagination bounds response size but does not reduce the database read. |

| GET | `/api/hackathons` | List/filter/sort hackathons. Query parameters include `q`, `search`, `mode`, `status`, `country`, `theme`, `platform`/`source`, `sort` (`closing`, `newest`, `deadline-latest`, `name-asc`, or `name-desc`; defaults to `closing` when omitted or empty), and optional pagination (`limit`, `offset`). Invalid `sort` or pagination values return HTTP 400. |
 fix/slug-source-id-collisions


| GET | `/api/hackathons/options` | Compact theme, country, and platform filter options for the matching `q`, `mode`, and `status` filters. |

| GET | `/api/hackathons/:slug` | Fetch one hackathon. |
| GET | `/api/contributors` | Public contributor list. |
| GET | `/api/fellowship/leaderboard` | Public fellowship leaderboard. |
| GET | `/api/fellowship/contributors/:username` | Public profile for a contributor. |
| POST | `/api/initiative/applications` | Submit a validated initiative application. JSON body, max 32 KiB. |
| GET | `/crawler/status`, `/crawler/history`, `/crawler/metrics`, `/crawler/queue`, `/crawler/cache` | Crawler status and monitoring data. |

`GET /api/contributors` returns `{ "updatedAt": "...", "contributors": [...], "partial": false }`. A successful empty result has an empty `contributors` array and `partial: false`. If later GitHub pages fail after earlier pages were retrieved, the response includes those contributors with `partial: true`. If contributor data cannot be retrieved at all, the API returns a generic HTTP 503 so clients can distinguish an outage from an empty directory and retry safely.

Both hackathon endpoints return `location` as stored location text or `null` when unavailable. The optional `country` field comes from the stored country code.

The hackathon `status` filter accepts `open`, `closing-soon`, `ended`, and `upcoming` (the API normalizes supported aliases and casing). `upcoming` includes listings without a usable deadline; missing date data does not confirm that registration is open. The frontend displays this as **Upcoming** and supports it in status filters and saved searches.

For `GET /api/hackathons`, sort values are case-sensitive:

- `closing`: earliest resolved deadline first; listings without a valid resolved deadline last. The frontend uses the same ordering.
- `newest`: most recently updated first.
- `deadline-latest`: latest resolved deadline first; entries without a deadline are last.
- `name-asc` and `name-desc`: title in ascending or descending order, ignoring case.

The resolved deadline is the first valid date among registration deadline, submission deadline, and event end date, in that order. Missing or invalid sort dates are last; ties are broken by slug in ascending order. If `sort` is repeated, only its first value is used.

`GET /api/hackathons` also accepts optional `limit` (integer `1`–`100`) and `offset` (integer `0`–`100000`, defaults to `0`) parameters, applied after computed-status filtering and sorting in PostgreSQL. Requests without `limit` or `offset` retain the full unpaginated JSON array response for backward compatibility, and empty or out-of-range pages return `[]`. Invalid, negative, fractional, empty, or out-of-bounds values return HTTP 400.

`GET /api/hackathons/options` returns distinct theme, country, and platform values for the requested discovery context without transferring full hackathon records.

`GET /crawler/metrics` accepts `hours` (positive number up to `720`, defaults to `24`), `limit` (integer `1`–`500`, defaults to `100`), and `offset` (integer `0`–`100000`, defaults to `0`). The `raw` array is database-paginated in descending `startedAt`, then descending `id` order; `rawPagination` includes the matching-row `total`, `limit`, `offset`, `returned`, and `hasMore` fields. `sources` aggregates cover the entire requested time window, independent of the raw page. Invalid values return HTTP 400.

Monitoring endpoints accept bounded query parameters; invalid values return 400. Unknown paths return 404 and unsupported methods return 405. Initiative validation errors are returned as JSON with an appropriate 4xx status. The application-submission mail integration is optional at runtime but must be configured for email delivery.

`GET /crawler/cache` returns cache refresh records with status `pending`, `refreshing`, `completed`, `failed`, or `unsupported`. `unsupported` means no refresh implementation exists for that cache type; it is not a successful refresh and reports `itemsRefreshed: 0`. `completed` records the handler's reported item count, while `failed` reports `itemsRefreshed: 0` and includes an error message.

Public `/api/*` and `/crawler/*` requests share a PostgreSQL-backed per-IP rate limit. The default is 120 requests per 60 seconds. Responses include `RateLimit-*` headers; excess requests return JSON 429 with `Retry-After`. `/health*`, CORS preflight, and `/internal/*` are excluded from this public limiter. Internal routes still require bearer authentication.

## Discovery request examples

Set the backend origin before running these examples in a shell with curl.
Replace the example origin with your deployed backend URL (or your local backend origin).

```sh
API_BASE_URL='https://your-backend.example'
```

### Text search

Use `q` (or its alias `search`) to search for listings. URL encoding handles spaces and special characters.

```sh
curl -G "$API_BASE_URL/api/hackathons" --data-urlencode 'q=machine learning'
```

### Platform or source

Both parameter names select the same source. For example, to discover Devpost listings:

```sh
curl -G "$API_BASE_URL/api/hackathons" --data-urlencode 'platform=devpost'
curl -G "$API_BASE_URL/api/hackathons" --data-urlencode 'source=devpost'
```

### Status

Find listings with a computed closing-soon status:

```sh
curl -G "$API_BASE_URL/api/hackathons" --data-urlencode 'status=closing-soon'
```

Ended listings are excluded by default; explicitly request `status=ended` to include only ended listings.

### Combine filters and paginate

Fetch the first 10 online Devpost listings matching a search, ordered by earliest resolved deadline:

```sh
curl -G "$API_BASE_URL/api/hackathons" \
  --data-urlencode 'q=AI' \
  --data-urlencode 'platform=devpost' \
  --data-urlencode 'mode=online' \
  --data-urlencode 'status=open' \
  --data-urlencode 'sort=closing' \
  --data-urlencode 'limit=10' \
  --data-urlencode 'offset=0'
```

For the next page, repeat the same request with `offset=10`. Successful responses are HTTP 200 JSON arrays, not pagination envelopes. An empty result or an offset beyond the available results returns `[]`. Results may change between requests as listings are updated.

### Invalid parameter

```sh
curl -i -G "$API_BASE_URL/api/hackathons" --data-urlencode 'limit=101'
```

Expected: HTTP 400 with a JSON object containing a non-empty `error` string, because the maximum allowed limit is 100.

## Internal endpoints

`/internal/crawl`, `/internal/lock/status`, `/internal/lock/release`, `/internal/intervals`, `/internal/queue/stats`, and `/internal/fellowship/contributions` require the bearer value configured as `HACKRADAR_INTERNAL_SECRET`. Never put this secret in a frontend variable.
