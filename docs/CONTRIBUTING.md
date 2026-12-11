# Contributing

Read the repository [contribution guide](../CONTRIBUTING.md) and [code of conduct](../CODE_OF_CONDUCT.md). Changes should preserve the separate `frontend/` and `backend/` install boundaries.

For frontend changes, run `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm run test`, and `npm run build` from `frontend/`. For backend changes, run `npm ci`, `npm run test:unit`, and `npm run build` from `backend/`. Include tests for behavioral changes and keep production secrets out of pull requests.

## Fellowship leaderboard automation

The leaderboard includes verified human contributors with merged pull requests in
`ZainabTravadi/HackRadar`; a Fellowship application is optional profile data,
not an eligibility requirement. GitHub accounts with a `Bot` type, a `[bot]`
login suffix, or one of the maintained automation accounts in
`scripts/hackradar-contributor-automation.mjs` and
`backend/src/services/fellowship.ts` are excluded. Add a known ordinary GitHub
`User` account to both lists only after confirming it is an automated agent.

An issue with multiple linked references is resolved deterministically by the
lowest-numbered qualifying HackRadar issue. Missing issue links or recognized
difficulty labels award zero points rather than assuming Easy. The
`repository` and `pr_number` unique key makes contribution recording
idempotent.
