When asked to audit a pull request against its issue:
- Perform all GitHub work from the terminal, including fetching/checking out PR branches, inspecting PR and issue details, and pushing changes to the existing contributor branch.
- Before auditing each new PR, synchronize with `origin/main`, then bring the PR branch into this local computer for review.
- Use only the primary repository checkout. Do not create extra clones or Git worktree directories for PR audits. Isolate each audit on a clean local `audit/pr-<number>` branch in the primary checkout, based on the latest `origin/main`.
- Before switching branches, check for uncommitted changes. Preserve unrelated work; if it prevents a safe branch switch, stop and ask rather than discarding it. Never merge `origin/main` into a contributor PR branch; rebase PR-specific commits onto the latest base when needed and preserve a linear PR history.
- Compare the PR changes against every issue requirement and acceptance criterion. If anything is missing or incorrect, fix it and push the changes to the same PR branch, preserving the original contributor's PR.
- Do not add a `Co-authored-by` trailer or other Copilot attribution to commits. Give all commit credit to the user.
- Author and commit every change using Zainab Travadi's Git identity (`Zainab Travadi <zainabtravadi421@gmail.com>`), including changes pushed to contributor PR branches.
- For every PR audit, run the relevant frontend and backend checks and manually verify the changed behavior using Playwright or another suitable tool.
