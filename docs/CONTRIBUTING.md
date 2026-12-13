# Contributing

Read the repository [contribution guide](../CONTRIBUTING.md) and [code of conduct](../CODE_OF_CONDUCT.md). Changes should preserve the separate `frontend/` and `backend/` install boundaries.

For frontend changes, run `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm run test`, and `npm run build` from `frontend/`. For backend changes, run `npm ci`, `npm run test:unit`, and `npm run build` from `backend/`. Include tests for behavioral changes and keep production secrets out of pull requests.

## Fellowship leaderboard automation

The public `/contributors` directory includes identifiable human contributors
returned by the paginated GitHub repository-contributors API, whether or not
they have a Fellowship application. The Fellowship badge is based on application
data and does not determine directory eligibility. The leaderboard separately
includes verified contributors with qualifying merged pull requests in
`ZainabTravadi/HackRadar`. Both exclude GitHub accounts with a `Bot` type, a
`[bot]` login suffix, or one of the maintained automation accounts in
`scripts/hackradar-contributor-automation.mjs` and
`backend/src/services/fellowship.ts`. Add a known ordinary GitHub `User`
account to both lists only after confirming it is an automated agent.

An issue with multiple linked references is resolved deterministically by the
lowest-numbered qualifying HackRadar issue. Missing issue links or recognized
difficulty labels award zero points rather than assuming Easy. The
`repository` and `pr_number` unique key makes contribution recording
idempotent.
