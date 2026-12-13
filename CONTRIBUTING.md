# Contributing to HackRadar

Thank you for wanting to help. HackRadar is an open-source hackathon discovery platform, and we try to make the contributor path clear, safe, and welcoming.

## 1. What HackRadar is

HackRadar discovers public hackathon listings, normalizes them, deduplicates them, and serves them through a web UI and API.

## 2. Who can contribute

Anyone can contribute and open a pull request if they follow the project rules, respect the Code of Conduct, and avoid sharing secrets or private data. You do not need to join the HackRadar Fellowship or register for WOCS to contribute.

### MIT license and contribution rights

MIT is HackRadar's standard license for eligible original project code. The scope and exclusions are described in the root [`LICENSE`](./LICENSE) and [README](./README.md). Existing third-party contributions without an evidenced MIT grant are excluded unless their authors separately grant permission. This notice does not change historical rights retroactively.

By submitting a pull request, you confirm that you have the right to submit your contribution, identify any third-party material and its license, and grant the HackRadar project a non-exclusive, worldwide, perpetual, irrevocable, royalty-free license to reproduce, modify, prepare derivative works of, publicly display, distribute, and sublicense your original contribution under the MIT License. You retain copyright. This grant applies only to your contribution and does not license third-party material, user data, listings, or assets that you do not own or have permission to license.

Before review, check the licensing confirmation in the pull request template. The confirmation applies prospectively to the contribution submitted with that pull request. If you cannot make it, discuss the contribution with maintainers before submitting.

### HackRadar Contribution Rule

⭐ Before contributing, please star the HackRadar repository.

For pull requests:
- A repository star is required before the PR can proceed.
- If the PR is blocked by the `star-required` check, star the repository.
- After starring, PUSH A NEW COMMIT to your PR branch so GitHub Actions can verify the star and unblock the PR.

Please read `CONTRIBUTING.md` before opening a PR.

## 3. Contribution tracks

The formal GitHub tracks are:

- Frontend
- Backend
- Crawler and data
- Design and UX
- Documentation
- Community
- Testing
- Accessibility

The Join page directs contributors to GitHub issues and highlights four broad areas: crawler and data, frontend and UX, documentation and community, and testing and reliability. The GitHub issue templates use the formal tracks above.

## 4. How to find an issue

1. Open the Issues tab.
2. Check the structured issue forms first.
3. Read the issue body, labels, and linked context carefully.
4. Search for duplicates before starting work.

## 5. How to create or claim an issue

1. Choose the issue form that matches your track or problem type.
2. Fill in your name, GitHub username, motivation, approach, skills, scope, links, and confirmations.
3. If the issue is meant to be a contribution request, the form will apply the right track label.
4. If the issue is already open and you want to work on it, comment `/assign` or `/claim` on the issue to request assignment.
5. The workflow will only assign the issue if it is still unassigned and eligible for contributor ownership.
6. If someone else already owns the issue, the workflow will leave a clear comment and keep the current assignment intact.

### Five active issue assignments

Every contributor may have up to five assigned open issues across the repository at a time. This limit applies regardless of issue track, labels, or contribution history. Closed issues, unassigned issues, and pull requests do not count. Closing an assigned issue or being unassigned from it immediately frees a slot; reopening an assigned issue makes it count again. GitHub Actions checks the current issue assignments when an issue is assigned or claimed.

## 6. 72-hour ownership rule

When an issue is assigned to a contributor, they have 72 hours to open a PR that shows real progress.

This rule is not punitive. It exists so issues do not stay locked forever if someone goes inactive. If the 72-hour window expires without a qualifying PR, the assignment is cleared and the issue becomes available again.

## 7. How to create a branch

Use a short branch name that includes the issue number or track when possible.

Examples:

- `frontend/123-search-filters`
- `crawler/245-devpost-parser`
- `docs/readme-refresh`

## 8. Branch naming convention

Prefer:

- `track/issue-number-short-slug`
- `fix/issue-number-short-slug`
- `docs/short-slug`

Keep branch names readable and avoid secrets or personal information in the branch name.

## 9. How to develop locally

Both packages require Node.js `>=22 <23`. Follow [Monorepo and local setup](./README.md#monorepo-and-local-setup) for the complete clone, PostgreSQL, migration, environment, and frontend steps. Run package commands from their respective directories.

For the backend, copy `backend/.env.example` to `backend/.env`, set `DATABASE_URL` to an empty local development PostgreSQL database, and run `npm ci`, `npm run db:check`, `npm run db:migrate`, and `npm run dev` from `backend/`. Review the [existing-database preflight](./docs/PRODUCTION-READINESS.md) before migrating any existing database. The API binds to `0.0.0.0`, defaults to port 3001, and supports `PORT`; check `/health` and `/health/ready` on `http://localhost:3001` (or your configured port).

For the frontend, run `npm ci` and `npm run dev` from `frontend/`. If you copy `frontend/.env.example` to `frontend/.env`, replace its placeholder `VITE_API_BASE_URL` with `http://localhost:3001` (or your API port). With no frontend env file, development defaults to that API URL. Never commit `.env` files.

Backend startup does not run crawler tasks by default. `RUN_STARTUP_TASKS=true` opts into a one-off adapter crawl, stored-status update, and data checks; it can contact external sources and write to the database, and it does not use the recurring scheduler's source approval or denylist checks. Independently, `LOCAL_SCHEDULER=true` enables the non-production recurring scheduler (five-minute default interval), which uses a database lock and can process retries and write data. Its sources require enabled database settings, approval, and no denylist entry. Leave both disabled for ordinary development and review the [setup details](./README.md#monorepo-and-local-setup) before enabling them.

## 10. Frontend commands

- `npm run dev`
- `npm run lint`
- `npx tsc --noEmit`
- `npm run test`
- `npm run build`

## 11. Backend commands

- `npm run dev`
- `npm run test:unit`
- `npm run build`

## 12. Testing

Run the tests that fit your change.

- UI changes should run the frontend test suite.
- Backend changes should run the backend unit tests.
- Crawler or adapter changes should include local validation and, when practical, focused tests.

## 13. Linting

Frontend linting is part of the standard contributor workflow.

```bash
cd frontend
npm run lint
```

## 14. Building

Build both sides before opening a PR when your change affects runtime code.

```bash
cd frontend
npm run build

cd ../backend
npm run build
```

## 15. How to open a PR

1. Push your branch.
2. Open a pull request against `main`.
3. Use the PR template.
4. Link the relevant issue.
5. Describe the change, testing, and any screenshots if the UI changed.

## 16. PR template expectations

The PR template asks for:

- What the PR does
- The related issue
- The track
- HackRadar Fellowship participation
- Optional WOCS 2026 participation
- Changes made
- Testing
- Screenshots or recordings when relevant
- A checklist

Please keep the template intact so automation can read the issue link and fellowship state reliably.

## 17. Issue linking

Use closing keywords in PRs:

- `Closes #123`
- `Fixes #123`
- `Resolves #123`

These help the workflow inherit labels from the linked issue.

## 18. HackRadar Fellowship workflow

If a contribution is part of the HackRadar Fellowship:

- Submit the official initiative application and include your GitHub username.
- Use the Fellowship-related issue form and optionally select a suggested difficulty.
- Maintainers apply the authoritative `difficulty: easy`, `difficulty: medium`, `difficulty: hard`, or `difficulty: expert` label.
- Check the fellowship box in the PR template if the work is Fellowship-related.
- The canonical GitHub label is `hackradar fellowship`.

The automation will apply the Fellowship label to the issue and inherit it to the PR. Points are awarded only after a linked PR is merged, and the contribution ledger prevents duplicate awards for the same PR.

## Winter of Code Social (WOCS) 2026

Welcome to HackRadar! WOCS is an optional programme, separate from the HackRadar Fellowship, ASOC, and ordinary community contributions. Joining WOCS does not make you a Fellowship member, and WOCS points are separate from Fellowship points. Anyone may contribute or open a PR without joining either programme. To participate in WOCS and have eligible contributions tracked for points, register independently at [woc.codesocial.tech](https://woc.codesocial.tech) and follow the [WOCS programme guidelines](https://woc.codesocial.tech/guidelines).

### Selecting an issue

Not every HackRadar issue is a WOCS issue. When using a structured issue form, contributors and maintainers can select the optional WOCS 2026 checkbox if the issue is intended for WOCS. The issue automation then adds the exact `wocs` label. Blank issues do not include the checkbox; ask a maintainer if an existing or blank issue should be considered for WOCS.

Project Admins or assigned mentors determine the difficulty at their discretion and assign exactly one of `level 1`, `level 2`, or `level 3` separately. Contributors must not assign or change difficulty labels themselves. These levels are separate from the HackRadar Fellowship `difficulty:` labels.

### Pull requests and eligibility

Link the issue in your PR using a closing keyword such as `Closes #123`, and tick the WOCS declaration in the PR template if the contribution is intended for WOCS. The existing workflow copies applicable labels from linked issues and validates the declaration. At least one linked issue must have `wocs` and exactly one WOCS level; the PR must also have those labels with exactly one level. If validation fails because labels are missing or incorrect, ask a maintainer to review the issue and PR labels and rerun the PR Label Inheritance workflow after correcting them.

For WOCS tracking, the contributor must be registered, the PR must be successfully merged during the programme's coding period, and the exact `wocs` label and exactly one of the three level labels must be present on the PR before merge. The project also needs an active WOCS webhook; a maintainer must confirm its configuration. The repository's validation does not check registration, webhook status, or award points. The checkbox is a declaration, not a guarantee of eligibility or points.

### Difficulty and points

| Difficulty | Description | Points |
| --- | --- | ---: |
| Level 1 (`level 1`) | Smaller, beginner-friendly contributions | 2 |
| Level 2 (`level 2`) | Moderate contributions requiring more implementation or understanding | 5 |
| Level 3 (`level 3`) | More complex or substantial contributions | 11 |

Project Admins or assigned mentors determine the level; it becomes final when the PR is merged. Only correctly labelled, successfully merged PRs can qualify for WOCS points under the programme rules. Opening a PR does not award points.

### Working together

Beginners are welcome: this is a place to learn open-source collaboration, ask questions, receive feedback, and improve. Read this guide and understand the task before starting. Ask questions when requirements are unclear, and keep discussions and technical decisions visible in the relevant GitHub issue or PR. Submit focused PRs with clear descriptions, test your changes and explain what you tested, and respond constructively to review feedback. Make meaningful contributions, respect other contributors, and do not create meaningless issues or unnecessary PRs just to collect leaderboard points. Follow the existing [Code of Conduct](./CODE_OF_CONDUCT.md).

### AI-assisted contributions

AI tools are allowed at HackRadar. You are responsible for understanding and explaining everything you submit, and the contribution must meaningfully solve the issue rather than add low-quality generated material. Include tests that demonstrate your solution works, and describe the tests you ran in the PR. Check generated material for correctness, security, and licensing before submitting it.

## 19. How Fellowship points work

Fellowship points are based on merged contribution difficulty, not raw lines of code.

- Easy: `+5`
- Medium: `+15`
- Hard: `+30`
- Expert: `+50`

The leaderboard only includes Fellowship participants with a valid application record in PostgreSQL and recorded merged work. The broader `/contributors` page is separate and includes the full open-source contributor community.

## 20. Review process

1. A structured issue is opened.
2. GitHub labels and assigns it when possible.
3. You have 72 hours to open a linked PR.
4. CI runs automatically on the PR.
5. Maintainers review the change and request updates if needed.
6. Once merged, the work is complete.

## 21. Duplicate issue etiquette

- Search first.
- If you find a likely duplicate, link the existing issue instead of creating a second one.
- Automated duplicate detection is advisory, not final.
- Maintainers have the final call.

## 22. Security rules

- Do not commit secrets, tokens, private keys, or `.env` files.
- Do not paste sensitive production data into issues or PRs.
- Do not run production crawling against external sites unless the repository already provides a safe, mocked path for it.
- Treat GitHub issue and PR text as untrusted input.

## 23. Code of Conduct

Please read `CODE_OF_CONDUCT.md` before participating.

## 24. How to report security problems

Follow `SECURITY.md` for responsible disclosure. If the issue could expose user data, credentials, or production systems, do not post it publicly.

## Project structure

- `frontend/` - React and Vite UI
- `backend/` - Node.js API, crawler, and database code
- `backend/src/crawler/adapters/` - Source adapters
- `.github/` - Issue forms, workflows, and contributor automation

## Contributor notes

- Use the Join page to find contribution areas and go directly to GitHub issues.
- Keep PRs focused.
- Update docs when your change affects behavior.
- Prefer small, reviewable contributions.
