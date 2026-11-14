# Contributing

Read the repository [contribution guide](../CONTRIBUTING.md) and [code of conduct](../CODE_OF_CONDUCT.md). Changes should preserve the separate `frontend/` and `backend/` install boundaries.

For frontend changes, run `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npm run test`, and `npm run build` from `frontend/`. For backend changes, run `npm ci`, `npm run test:unit`, and `npm run build` from `backend/`. Include tests for behavioral changes and keep production secrets out of pull requests.
