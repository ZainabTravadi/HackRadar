<p align="center">
  <img src="assets/detective.png" width="300" alt="Hackradar Logo">
</p>

<h1 align="center">HackRadar</h1>

<p align="center">
  <a href="https://www.codetriage.com/zainabtravadi/hackradar">
    <img src="https://www.codetriage.com/zainabtravadi/hackradar/badges/users.svg" alt="CodeTriage">
  </a>
</p>

<p align="center">
  <strong>It finds the hackathons you didn't know existed.</strong><br />
  HackRadar aggregates hackathons from across the web into one searchable platform, helping builders discover opportunities by deadline, theme, format, and more.
</p>

**Quick links**

| Explore | Contribute | Community |
| --- | --- | --- |
| [Hackathons](./frontend/src/pages/Hackathons.tsx) | [Join](./frontend/src/pages/Join.tsx) | [Contributors](./frontend/src/pages/Contributors.tsx) |
| [Leaderboard](./frontend/src/pages/Leaderboard.tsx) | [Docs](./frontend/src/pages/Docs.tsx) | [Roadmap](./frontend/src/pages/Roadmap.tsx) |

The repository includes the HackRadar detective brand asset in `assets/`.

## 🔷 What is HackRadar?

Hackathons are scattered across many platforms, community pages, and event hubs. Finding the right opportunity often means jumping between tabs, re-checking deadlines, and trying to compare listings that all look slightly different.

HackRadar is the discovery layer that brings those public hackathon listings into one searchable, filterable experience. It aggregates events from multiple sources, preserves attribution to the original host, and presents the results in a single place that is easy to browse.

## 🔵 Why HackRadar?

- Discover hackathons in one place
- Search and filter opportunities without the tab overload
- See deadlines, eligibility, themes, prizes, and participation modes
- Preserve original source attribution
- Reduce the time spent searching across multiple platforms
- Keep project development public and community-driven

## 🔹 How It Works

```text
Hackathon platforms
  ↓
HackRadar crawler
  ↓
Normalization + deduplication
  ↓
HackRadar database
  ↓
Discovery API
  ↓
HackRadar website
```

The public website is the product surface. The crawler and backend keep the data fresh, normalized, and easy to browse.

## 💙 Features

| Feature | What it gives you |
| --- | --- |
| Hackathon discovery | Browse public hackathon listings in one place |
| Search | Find events by name, theme, platform, or related details |
| Filters | Narrow results by status, mode, country, and other metadata |
| Hackathon details | Open each event with structured public information |
| Source attribution | Always link back to the original event page |
| Multi-platform aggregation | Combine listings from many public sources |
| Deadline and status information | Surface closing dates and live event status |
| Community contribution | Invite contributors to improve the project |
| HackRadar Fellowship | Track official contributors who join the program |
| Fellowship leaderboard | Show public recognition for merged Fellowship work |
| Contributor directory | Highlight the wider HackRadar contributor community |
| Community-driven improvements | Keep the product evolving in the open |

## 🟦 HackRadar Fellowship

HackRadar Fellowship is for contributors who officially join through the Fellowship application.

- Fellowship membership is tied to the official application process, not just PR activity.
- Contributions are tracked through GitHub and merged work.
- Non-Fellowship contributors can still contribute and appear on the public Contributors page.
- The public leaderboard only includes Fellowship members with recorded merged contributions.

Points are based on contribution difficulty, not raw lines of code:

| Difficulty | Points |
| --- | ---: |
| Easy | 5 |
| Medium | 15 |
| Hard | 30 |
| Expert | 50 |

> Points are awarded for merged work that has been reviewed and accepted, not for opening a PR.

Public Fellowship views only expose safe public fields such as GitHub username, avatar, points, merged PR counts, contribution areas, and rank. Private application fields like email, motivation, availability, and LinkedIn links are not exposed publicly.

## Welcome, WOCS 2026 contributors!

HackRadar is an independent open-source project participating in Winter of Code Social (WOCS) 2026. Explore the repository, work on issues, suggest improvements, report bugs, and submit pull requests. **Anyone can open a pull request**; WOCS registration is not required to contribute to HackRadar.

WOCS is an additional way to participate. HackRadar Fellowship, ASOC, WOCS, and ordinary community contributions remain distinct paths. Please read the [contribution guide](./CONTRIBUTING.md) before starting.

[WOCS registration](https://woc.codesocial.tech) | [WOCS leaderboard](https://woc.codesocial.tech/leaderboard) | [Code Social Discord](https://discord.gg/MSTNyRSPYW)

## Community Contributions

HackRadar publishes its project plans and contribution workflow publicly. Contributions are welcome from both technical and non-technical contributors. See [CONTRIBUTING.md](./CONTRIBUTING.md).

Common contribution lanes include:

| Track | What it covers |
| --- | --- |
| Frontend | UI, layout, accessibility, and user experience improvements |
| Backend | API work, data handling, services, and server-side logic |
| Crawler / Data | Source adapters, normalization, deduplication, and data quality |
| Design / UX | Visual polish, interaction design, and presentation |
| Documentation | Guides, reference docs, and project clarity |
| Community / Outreach | Contributor growth, onboarding, and project communication |
| Testing | Coverage, regressions, and reliability |
| Accessibility | Inclusive experiences and usability improvements |

Read more in [CONTRIBUTING.md](./CONTRIBUTING.md).

## 🔵 Architecture

### Frontend

- React
- TypeScript
- Vite
- Tailwind CSS
- Radix / shadcn-style components

### Backend

- Node.js
- TypeScript
- PostgreSQL
- Drizzle ORM
- Playwright
- Cheerio

HackRadar uses an adapter-based crawler architecture. Platform-specific adapters live in `backend/src/crawler/adapters/`, which makes it easier to add new sources without rewriting the whole pipeline.

## 🔹 Repository Structure

```text
frontend/
backend/
.github/
scripts/
CONTRIBUTING.md
CODE_OF_CONDUCT.md
SECURITY.md
README.md
```

## 💙 Getting Started

See [Monorepo and local setup](#monorepo-and-local-setup) for install, environment, and development commands for both apps.

## Monorepo and local setup

The repository has separate `frontend/` (React/Vite) and `backend/` (Node.js/PostgreSQL) packages. Both declare Node.js `>=22 <23`; use Node.js 22. Start in the directory where you want to clone the repository:

```bash
git clone https://github.com/ZainabTravadi/HackRadar.git
cd HackRadar
cd backend
npm ci
cp .env.example .env
```

Start a local PostgreSQL service, create an empty development database, and set `DATABASE_URL` in `backend/.env` to its connection URL. From `backend/`, initialize that **empty development database** and start the API:

```bash
npm run db:check
npm run db:migrate
npm run dev
```

The API binds to `0.0.0.0` and defaults to port `3001`; `PORT` in `backend/.env` overrides it. Visit `http://localhost:3001/health` for liveness and `http://localhost:3001/health/ready` for database connectivity. Without a reachable, migrated database, database-backed routes and the PostgreSQL-backed API rate limiter cannot work. For an existing database, follow the [migration preflight](./docs/PRODUCTION-READINESS.md) before applying migrations.

In a second terminal, start at the repository root:

```bash
cd frontend
npm ci
cp .env.example .env
# Edit frontend/.env: replace the placeholder VITE_API_BASE_URL with http://localhost:3001.
npm run dev
```

Vite serves the frontend at `http://localhost:8080` by default and may select another port if 8080 is occupied. Alternatively, omit `frontend/.env` for local development: an unset `VITE_API_BASE_URL` falls back to `http://localhost:3001`. If `PORT` changes, update the frontend URL accordingly. The example backend `FRONTEND_URL` is `http://localhost:8080`; localhost origins are also accepted by the API. The frontend example's `VITE_SITE_URL` is optional for local API access. Other integrations, such as SMTP and GitHub, require their own configuration only when used. Never commit `.env` files.

Normal `npm run dev` starts the API without crawler startup tasks. Setting `RUN_STARTUP_TASKS=true` runs a **one-off** bootstrap that iterates the default adapters, then updates stored statuses and runs data-quality checks. It can make external requests and write to the configured database; this bootstrap does not use the recurring scheduler's source approval and denylist checks. Enable it only intentionally with an appropriate test environment and after reviewing source access.

Independently, `LOCAL_SCHEDULER=true` enables a recurring scheduler in non-production mode, disabled by default. It first runs after `SCHEDULER_INTERVAL_MS` (default 300000 ms), uses a database lock for scheduler cycles, and can process retries, access external sources, and write to the database. Sources must be enabled in the database, approved through `CRAWLER_APPROVED_SOURCES`, and absent from `CRAWLER_DISABLED_SOURCES`; the example configuration approves none and denies all. The lock does not cover the one-off bootstrap. Leave both options disabled for ordinary API development and avoid running multiple crawler instances against shared data.

### Quality checks

```bash
cd backend && npm ci && npm run test:unit && npm run build
cd ../frontend && npm ci && npm run lint && npx tsc --noEmit && npm test && npm run build
```

### Deployment

The frontend deploys from Vercel Root Directory `frontend`. The backend is nested, so deploy the `backend/` subtree to Heroku (or configure an equivalent subdirectory build pipeline); Heroku does not automatically select the subdirectory. Follow [deployment instructions](./docs/DEPLOYMENT.md) for environment variables, domains, and Search Console steps. Deployment, domain verification, and indexing are not asserted by repository configuration.

### Documentation

- [Architecture](./docs/ARCHITECTURE.md), [API](./docs/API.md), [Deployment](./docs/DEPLOYMENT.md), [Production readiness](./docs/PRODUCTION-READINESS.md), [Security](./docs/SECURITY.md)
- [Contribution recovery audit](./docs/CONTRIBUTION-AUDIT.md)
- Package guides: [backend](./backend/README.md) and [frontend](./frontend/README.md)

### Screenshots and demo

Capture production screenshots after the domain, live backend data, and final UI have been manually verified.

## 🔷 Contributing

1. Find an issue in the track that matches your skills.
2. Pick a contribution lane and work on the issue.
3. Open a pull request with a clear summary of the change.
4. CI checks the contribution automatically.
5. Maintainers review, discuss, and merge when it is ready.
6. Fellowship contributions receive points when the work is merged and matches the Fellowship rules.

Start with [CONTRIBUTING.md](./CONTRIBUTING.md).

## 🔵 Community & Governance

HackRadar is community-driven and designed to be transparent.

- [Governance](./frontend/src/pages/Governance.tsx)
- [Code of Conduct](./CODE_OF_CONDUCT.md)
- [Security](./SECURITY.md)
- [Transparency](./frontend/src/pages/Transparency.tsx)
- [Roadmap](./frontend/src/pages/Roadmap.tsx)

## 🔹 Roadmap

The current roadmap focuses on four lanes:

- **Now** - discovery improvements, the Join flow, contributors, and documentation / transparency pages
- **Next** - crawler health summaries, API improvements, and normalization / deduplication refinements
- **Exploring** - SDKs, contributor recognition, and improved search / recommendations
- **Completed** - the discovery UI and filters, the normalized API, and the community Join flow

See the full page here: [Roadmap](./frontend/src/pages/Roadmap.tsx)

## 💙 Project Links

| Surface | Route | Link |
| --- | --- | --- |
| HackRadar website | `/` | [Homepage source](./frontend/src/pages/Index.tsx) |
| Discover Hackathons | `/hackathons` | [Hackathons page source](./frontend/src/pages/Hackathons.tsx) |
| Join Fellowship | `/join` | [Join page source](./frontend/src/pages/Join.tsx) |
| Contributors | `/contributors` | [Contributors page source](./frontend/src/pages/Contributors.tsx) |
| Leaderboard | `/leaderboard` | [Leaderboard page source](./frontend/src/pages/Leaderboard.tsx) |
| Roadmap | `/roadmap` | [Roadmap page source](./frontend/src/pages/Roadmap.tsx) |
| Transparency | `/transparency` | [Transparency page source](./frontend/src/pages/Transparency.tsx) |
| Documentation | `/docs` | [Docs page source](./frontend/src/pages/Docs.tsx) |
| GitHub repository | `main` branch | [ZainabTravadi/HackRadar](https://github.com/ZainabTravadi/HackRadar) |

## 🔷 License

MIT is HackRadar's standard license for eligible original project code. See [`LICENSE`](./LICENSE) for its scope and the historical contribution exceptions. New contributions are covered by MIT when submitted with the confirmation in [`CONTRIBUTING.md`](./CONTRIBUTING.md).

The MIT license does not apply to third-party hackathon listings or descriptions, crawled data, external images or logos, user submissions, or other content/assets HackRadar does not own or have permission to license. Those remain subject to their respective rights and terms. Dependencies and bundled assets may have separate licenses; consult their notices and source terms before reuse.
