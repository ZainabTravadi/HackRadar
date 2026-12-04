# HackRadar deadline email alerts

Deadline alerts are opt-in and scoped to the filters active when a visitor submits the alert form on the Hackathons page. A confirmation email must be opened before the subscription becomes active. Each matching hackathon deadline is recorded under a database uniqueness constraint so repeated scheduled runs do not send the same alert again. Failed or stale in-progress attempts can be retried.

## Backend configuration

Apply the backend migrations with `npm run db:migrate`. Configure `API_PUBLIC_URL` and `NOTIFICATION_TOKEN_SECRET` in the running backend service as well as the GitHub Actions environment. Then configure these GitHub Actions repository secrets for the scheduled worker:

- `DATABASE_URL`: PostgreSQL connection string.
- `API_PUBLIC_URL`: public base URL of the backend API, without a trailing slash.
- `NOTIFICATION_TOKEN_SECRET`: random secret of at least 32 characters used to sign unsubscribe links.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and optionally `SMTP_FROM`.

Optional GitHub Actions variables: `SMTP_SECURE` and `SMTP_REQUIRE_TLS` (both default to `true`).

The `Deadline email alerts` workflow runs daily at 08:00 UTC and can also be started manually from the Actions tab. It builds the backend and runs `npm run notifications:once`. The worker uses a PostgreSQL advisory lock so overlapping scheduled/manual executions do not process the same batch concurrently.

## API

- `POST /api/notifications/subscribe` with `email`, `daysBefore` (1, 3, or 7), and the current `filters`.
- `GET /api/notifications/confirm?token=...` confirms the email address and explicit opt-in.
- `GET /api/notifications/unsubscribe?token=...` disables the subscription.

The subscription endpoint is covered by the existing public API rate limiter. No deadline messages are sent before confirmation.
