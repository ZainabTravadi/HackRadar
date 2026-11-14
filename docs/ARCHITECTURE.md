# HackRadar architecture

HackRadar is a Git monorepo with independently installable frontend and backend applications. The frontend is a Vite, React, and TypeScript single page application in `frontend/`. It reads public hackathon and contributor data from the backend and renders public discovery and community pages. Vercel serves the built `frontend/dist/` output and rewrites browser routes to `index.html`.

The backend in `backend/` is a Node.js and TypeScript HTTP API, PostgreSQL persistence through Drizzle ORM, crawler adapters and scheduler, and contributor/fellowship automation. `backend/src/server.ts` is the HTTP entry point; `backend/src/index.ts` is the optional crawler bootstrap. The server uses Heroku's `PORT`, binds `0.0.0.0`, and exposes `/health`.

Each app owns its dependencies and lockfile. There are no root runtime dependencies. The crawler's network access is server-side and source adapters are responsible for their upstream behavior. Internal maintenance endpoints require `HACKRADAR_INTERNAL_SECRET`.

See [API](API.md), [deployment](DEPLOYMENT.md), and [security](SECURITY.md) for operational details.
