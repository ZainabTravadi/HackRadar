# Deployment

## Vercel frontend

Import the GitHub repository in Vercel and set **Root Directory** to `frontend` (enable inclusion of files outside the root directory if Vercel prompts; this frontend has no root dependency). Use the detected Vite framework, install command `npm ci`, build command `npm run build`, and output directory `dist`. Add `VITE_API_BASE_URL=https://<your-heroku-app>.herokuapp.com` and `VITE_SITE_URL=https://hackradar-nine.vercel.app` to Production and Preview environments as appropriate, then redeploy after changing variables. The Vercel project must use Node.js 22. `frontend/vercel.json` routes known client pages; the build prerenders stable public routes. Preview deployments only receive API access if their exact origins are added to Heroku's `FRONTEND_ALLOWED_ORIGINS`.

## Heroku backend

The app is in `backend/`; do not deploy the repository root with Heroku's Node buildpack and expect it to discover the subdirectory. Use a Heroku app with the Node.js buildpack and deploy a subtree containing only the backend. From the repository root, after creating/connecting the Heroku app and adding its remote:

```sh
heroku login
heroku git:remote -a <heroku-app>
heroku buildpacks:set heroku/nodejs -a <heroku-app>
heroku config:set NODE_ENV=production FRONTEND_URL=https://<your-domain> HACKRADAR_INTERNAL_SECRET='<strong-random-secret>' -a <heroku-app>
# Set DATABASE_URL from your chosen production PostgreSQL provider in Heroku Config Vars.
git subtree push --prefix backend heroku main
```

The Heroku app receives `backend/` as its root, where `package.json`, lockfile, and `Procfile` live. `heroku-postbuild` compiles the TypeScript app and the Procfile starts `web: npm start`. Use Node.js 22. Configure the variables listed in `backend/.env.example` in Heroku Config Vars. At minimum set `DATABASE_URL`, `FRONTEND_URL` to the exact HTTPS Vercel/custom domain origin, and a long random `HACKRADAR_INTERNAL_SECRET`. `FRONTEND_ALLOWED_ORIGINS` optionally accepts exact comma-separated origins for approved Vercel preview deployments; wildcard origins are not supported. Configure SMTP and GitHub variables only if those features are required. Heroku supplies `PORT`.

The Heroku web process does not start a recurring crawl. Configure Heroku Scheduler to run `npm run crawl:once` hourly in a one-off dyno. It runs the production crawler directly in the trusted app environment, uses PostgreSQL's distributed lock, and does not expose `HACKRADAR_INTERNAL_SECRET` in a scheduled command. A full crawl can exceed Heroku's HTTP router response window, so do not call `/internal/crawl` from a remote cron service. Scheduler one-off dyno usage counts toward the app's dyno usage; see [Production Readiness](PRODUCTION-READINESS.md) for setup and cost notes. The `lablab` adapter uses Playwright 1.59.1 and Chromium revision 1217 (Chrome for Testing 147.0.7727.15 per the lockfile). Install Heroku's Chrome for Testing buildpack before Node.js and verify the installed version after each build; the default Node build does not install Chromium.

Before serving traffic on a new empty PostgreSQL database, verify the Drizzle migration journal and run the checked-in migration sequence from a local checkout with credentials supplied securely: `cd backend && npm ci && npm run db:check && npm run db:migrate`. The configured migration folder is `backend/src/db/migrations`, with its journal at `backend/src/db/migrations/meta/_journal.json`. It contains nine ordered migrations covering the base schema, initiative applications, Fellowship contributions, rate limits, crawl-job tracking, privacy consent, initiative retention, and crawler defaults. The unjournaled `backend/db/legacy/0001_production_infrastructure.sql` file is historical reference only and must not be applied.

For an existing database, follow the backup and schema/history reconciliation preflight in [Production Readiness](PRODUCTION-READINESS.md) before running migrations; changing a directory does not reconcile recorded history. `db:check` is static and does not verify any database.

After migration and release, verify `https://<heroku-app>.herokuapp.com/health`, `/health/ready`, and public API routes.

## Deployed API and image smoke check

Check the API origin configured in the deployed frontend's `VITE_API_BASE_URL`.
Use a slug from the list response for the detail request.

```sh
api='https://<your-heroku-app>.herokuapp.com'
slug='<slug-from-list>'
curl --fail-with-body "$api/health"
curl --fail-with-body "$api/health/ready"
curl --fail-with-body "$api/api/hackathons"
curl --fail-with-body "$api/api/hackathons/$slug"
```

All four requests should return HTTP 200 and JSON. If `/health` returns a
Heroku error page, check the router error code, web dyno status, and release
logs before changing application code. If liveness succeeds but readiness
returns `not_ready`, check database connectivity and configuration.

After deploying the current frontend source, open `/hackathons` and
`/h/<slug>` on that deployment. Compare the same event's `imageUrl` in its
list item and detail response. The field should be the same URL string or
`null` in both. Check the following in a browser:

| Case | Expected on discovery and detail |
| --- | --- |
| Valid image URL | The event image renders. |
| Null image URL | The neutral “Hackathon image unavailable” fallback renders. |
| Broken image URL | The same fallback renders after the image request fails. |
| API request fails | A page-level loading error appears on a fresh visit. |

Use real events where available. For a missing case, use browser-local
response overrides for the matching list and detail requests, or block
only the image request to exercise a broken image. Block the event API
request on a fresh load to exercise the page-level error. These checks
can be run without modifying production records.

## Custom domain and HTTPS

The current official origin is `https://hackradar-nine.vercel.app`. If a project-owned domain is added later, add it in Vercel and follow its DNS instructions; then set `VITE_SITE_URL` and backend `FRONTEND_URL` to the exact canonical HTTPS origin and update the sitemap, robots directive, static prerender output, metadata, and Search Console/Bing properties. Vercel provisions TLS after DNS validation. Keep one canonical host and redirect alternate hosts.

## Search Console

1. Add the production domain as a Domain property in Google Search Console.
2. Publish the TXT record Google provides at the DNS provider, then click Verify.
3. Submit `https://<your-domain>/sitemap.xml` under Sitemaps.
4. Use URL Inspection on the canonical homepage and verify the live page is crawlable.
5. Request indexing for the homepage after DNS, TLS, and deployment are confirmed.
6. Review Pages indexing and Core Web Vitals reports regularly.

Verification and indexing are manual; repository configuration does not claim either has occurred.
