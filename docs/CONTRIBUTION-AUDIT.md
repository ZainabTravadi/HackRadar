# Contribution recovery audit

Audit date: 2026-11-14 (Asia/Calcutta). The local checkout initially pointed at `fix/pr-labels-token-permissions`; fetch showed that `origin/main` was a descendant of the checkout. The current working branch was fast-forwarded to `c2a16ab` (PR #39 merge), and the stale local `main` ref was fast-forwarded from its ancestor to the same commit. Commit history is preserved. No branches were deleted and nothing was pushed. The untracked `.review-pr39/` worktree was present before changes and was left untouched.

## GitHub PR review

`gh` was unavailable, so public GitHub REST metadata and fetched refs were used. The public API showed no open PRs at audit time. Reviewed closed PRs reflected in fetched history:

| PR | Work | Decision |
| --- | --- | --- |
| #8 | Consistent deadline formatting | Already merged; retained. |
| #9 | Broken image fallback | Already merged; retained. |
| #10 | Copy hackathon link | Already merged; retained. |
| #11 | Hackathon sorting | Already merged; retained. |
| #12 | Card accessibility | Already merged; retained. |
| #13 | Empty search results | Already merged; retained. |
| #26 | Documentation README update | Closed unmerged; its only changed file is an earlier README version superseded by the current README and package documentation, so it adds no missing contribution. |
| #27 | Reconcile readiness reports | Already merged; retained with later evidence qualification. |
| #29 / #30 | Star workflow side-effect handling and audit docs | #30 merged; retained. #29 is closed unmerged and superseded by #30. |
| #31 | Homepage error/retry state | Already merged; retained. |
| #32 / #33 | Fork PR label inheritance | #33 merged; retained. #32 closed unmerged as superseded. |
| #34 | Prevent duplicate Join submissions | Already merged; retained. |
| #35 / #36 | PR-label diagnostics and token permissions | Already merged; retained. |
| #37 | Submit form labels | Already merged; retained. |
| #38 | Validate crawler monitoring parameters | Merged commit `78e66d2`, present on main; retained. |
| #39 | Export fellowship automation helper / keep tests in backend suite | Merged and brought in by local fast-forward; retained. |

## Branch and contributor review

Local branches observed: `docs/qualify-historical-source-failures`, `feat/copy-hackathon-link`, `feat/empty-search-results`, `feat/hackathon-card-accessibility`, `feat/hackathon-sorting`, `fix/broken-hackathon-images`, `fix/deadline-date-formatting`, `fix/github-actions-root-causes`, `fix/maintainer-ci-audit-local`, `fix/pr-label-403-diagnostics`, `fix/pr-labels-token-permissions`, `main`, `maintainer/pr39-correct-test-boundary`, and `test/star-requirement`.

Remote refs observed before pruning: audit refs `audit/pr27-20261017`, `audit/pr27-final`, `audit/pr27-merge-review-20261017`; contributor refs `contributor/backend/exportAutomationTest`, `contributor/backend/parameter-validation`, `contributor/main`; origin feature refs `origin/feat/copy-hackathon-link`, `origin/feat/empty-search-results`, `origin/feat/hackathon-card-accessibility`, `origin/feat/hackathon-sorting`; origin fix refs `origin/fix/broken-hackathon-images`, `origin/fix/deadline-date-formatting`, `origin/fix/github-actions-root-causes`, `origin/fix/maintainer-ci-audit-local`, `origin/fix/pr-label-403-diagnostics`, `origin/fix/pr-labels-token-permissions`; `origin/main`; PR refs `origin/pr/27`, `origin/pr/29`, `origin/pr/31`, `origin/pr/33`, `origin/pr/34`, `origin/pr/37`, `origin/pr/39`; and `origin/test/star-requirement`. `git fetch --all --prune` removed seven deleted remote-tracking PR refs from origin; their commits remain reachable through local history and branch refs.

These branch tips were compared against `origin/main`; merged work was present. `contributor/backend/parameter-validation` points at PR #38's merged work. `contributor/backend/exportAutomationTest` points at PR #39's merged work. `contributor/main` is an older ancestor and contributes no missing work. `feat/empty-search-results` is one local documentation commit ahead of its remote PR branch; its one-line `CONTRIBUTING.md` clarification is already reflected in the current file, so no additional cherry-pick was needed. No unmerged branch was blindly merged.

Contributor authors visible in commit history include Yug Dabgar (`yugdabgar21`) and Mukul Kashyap (`mukul-work`), alongside maintainer Zainab Travadi. Individual contributor commits and merge commits remain intact.

## Limitations

GitHub CLI was not installed. PR state/merge metadata was read from the unauthenticated public API; private PRs (if any) would not be visible. The separately configured `contributor` remote belongs to `mukul-work/HackRadar`; its fetched branches were compared and no unique unmerged code was identified. Do not infer production deploy success from repository state.
