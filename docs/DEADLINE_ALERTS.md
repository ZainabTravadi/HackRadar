# HackRadar deadline email alerts

Deadline alerts are opt-in and scoped to the filters active when a visitor submits the alert form on the Hackathons page. A confirmation email must be opened and its confirmation button submitted before the subscription becomes active; confirmation links expire after 24 hours, and expired unverified subscriptions are removed by the daily worker. Repeated requests for a pending confirmation are throttled to one email per 15 minutes. A verified subscription is not changed by another request for the same address; unsubscribe first to create a new subscription with different preferences.

Each matching hackathon deadline is recorded under a database uniqueness constraint, and a PostgreSQL advisory lock prevents overlapping workers from claiming the same batch. Failed or stale in-progress attempts can be retried after 30 minutes. SMTP delivery and the database cannot share a transaction, so a worker crash after the mail provider accepts a message but before the delivery is marked sent can result in a duplicate on retry.

The worker checks registration, submission and event end independently. A milestone must be later than the batch time and within the selected 1, 3 or 7 days, including the upper boundary. Missing dates and events that have already ended are skipped. If milestones share a timestamp, one email lists all of them.

## Backend configuration

Apply the backend migrations with `npm run db:migrate`. Configure `API_PUBLIC_URL` and `NOTIFICATION_TOKEN_SECRET` in the running backend service as well as the GitHub Actions environment. Then configure these GitHub Actions repository secrets for the scheduled worker:

- `DATABASE_URL`: PostgreSQL connection string.
- `API_PUBLIC_URL`: public base URL of the backend API, without a trailing slash.
- `NOTIFICATION_TOKEN_SECRET`: random secret of at least 32 characters used to sign unsubscribe links.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and optionally `SMTP_FROM`.

Optional GitHub Actions variables: `SMTP_SECURE` and `SMTP_REQUIRE_TLS` (both default to `true`).

The `Deadline email alerts` workflow runs daily at 08:00 UTC and can also be started manually from the Actions tab. It builds the backend and runs `npm run notifications:once`. The worker uses a PostgreSQL advisory lock so overlapping scheduled/manual executions do not process the same batch concurrently.

The current worker does not automatically delete verified or unsubscribed subscription records or historical delivery records. Before enabling alerts for users, the operator must establish and document a retention/deletion schedule and configure any required cleanup.

## Testing the worker

From `backend/`, set `HACKRADAR_TEST_DATABASE_URL` to a disposable PostgreSQL database and run `npm run test:unit` to include the batch regression test. It uses temporary tables and a mock mailer. Without this variable, the database test is skipped.

## API

- `POST /api/notifications/subscribe` with `email`, `daysBefore` (1, 3, or 7), and the current `filters`.
- `GET /api/notifications/confirm?token=...` displays a confirmation form; submitting it sends a `POST` to confirm the email address and explicit opt-in. Opening the link alone does not confirm.
- `GET /api/notifications/unsubscribe?token=...` displays an unsubscribe form; submitting it sends a `POST` to disable the subscription. Opening the link alone does not unsubscribe.

The subscription endpoint is covered by the existing public API rate limiter. The worker fails closed unless `API_PUBLIC_URL` and `NOTIFICATION_TOKEN_SECRET` are valid, so alert emails always contain a working signed unsubscribe link. Unsubscribe links are invalidated when a disabled address subscribes again. No deadline messages are sent before confirmation.
