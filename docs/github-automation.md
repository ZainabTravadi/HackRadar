<!-- Moved from .github/README.md to avoid GitHub prioritizing it as the repository README -->
# GitHub Automation

HackRadar uses GitHub-native workflows to keep contributor work organized and maintainable.

## `ci.yml`

- Purpose: run frontend and backend checks on every pull request and on pushes to `main`.
- Trigger: `pull_request`, `push` to `main`.
- Permissions: `contents: read`.
- What it changes: nothing. It only reports status checks.
- Failure behavior: fails the workflow when lint, typecheck, tests, or build fail.
- Debugging: rerun the job locally with the same commands listed in `CONTRIBUTING.md`.

## `issues.yml`

- Purpose: ensure labels exist, apply canonical labels, detect duplicates, auto-assign issue creators, and process `/claim` and `/assign`.
- Trigger: `issues` opened, reopened, or edited, plus `issue_comment` created.
- Permissions: `contents: read`, `issues: write`.
- What it changes: labels, comments, and assignees on issues.
- Behavior: contribution issues that are open and unassigned gain the `up-for-grabs` label; issue creators are auto-assigned when appropriate; contributors can claim via `/assign` or `/claim` if the issue is eligible and unclaimed. These claim and auto-assignment paths check the contributor's current repository-wide open issue assignments before assigning.
- Maintainer exception applies to issues authored by the `maintainerIssueAuthor` account in `.github/hackradar-contributor-config.json`. Those issues skip the seven-open-contribution-issue check and author auto-assignment. Labeling, duplicate detection, and contributor claims still apply.
- Concurrency: runs are grouped by the claim commenter or issue creator, with cancellation disabled, so same-contributor claim and auto-assignment checks are serialized.
- Debugging: inspect the workflow logs and the event payload. The shared logic lives in `scripts/hackradar-contributor-automation.mjs`.

## `assignment-limit.yml`

- Purpose: enforce a maximum of five active open issue assignments for every contributor.
- Trigger: `issues` assigned.
- Permissions: `contents: read`, `issues: write` (`issues: write` includes read access).
- What it changes: removes only the triggering assignee when the current active assignment count exceeds five, then posts a marked explanatory comment. It never closes the issue or changes labels or descriptions.
- Counting: reads the current GitHub state through the paginated issues API, counting only open issues assigned to the contributor. Pull requests, closed issues, and unassigned issues are excluded. Closing or unassigning an issue releases a slot naturally; reopening an assigned issue makes it count again.
- Concurrency: assignment-only runs are grouped by assignee with cancellation disabled. Separating this from other issue/comment events prevents unrelated pending runs from replacing an assignment check.
- Failure behavior: API errors are visible in the workflow logs. If assignment state or the count cannot be verified, the workflow attempts to remove the triggering assignee as a precaution and fails; cleanup errors are included in the failure. Duplicate notifications are suppressed with an HTML comment marker.
- Repository setting: GitHub Actions must be enabled, and the repository's Actions setting for `GITHUB_TOKEN` must permit the workflow's declared `issues: write` permission. This is required to inspect assignments, remove an assignee, and post the notice.

## `pr-labels.yml`

- Purpose: inherit relevant labels from linked issues and apply fellowship tracking to PRs.
- Trigger: `pull_request` opened, reopened, synchronize, edited.
- Permissions: `contents: read`, `issues: write`.
- What it changes: PR labels only.
- Failure behavior: if the token cannot write labels, the workflow logs the failure and exits without touching code.
- Debugging: confirm the PR body includes `Closes #123`, `Fixes #123`, or `Resolves #123`, then re-run the workflow.

## `fellowship.yml`

- Purpose: record merged Fellowship contributions exactly once and persist them in PostgreSQL.
- Trigger: `pull_request` closed when merged, plus manual dispatch.
- Permissions: `contents: read`, `issues: read`, `pull-requests: read`.
- What it changes: nothing in GitHub itself. It posts contribution records to the backend ledger.
- Failure behavior: duplicate PRs are ignored, non-Fellowship PRs are skipped, and backend or network failures are logged without awarding points twice.
- Debugging: make sure the merged PR links a HackRadar contribution issue, the issue has a maintainer-approved difficulty label, and the contributor has an official Fellowship application with a GitHub username.

## `ownership-expiry.yml`

- Purpose: clear assignments that have been idle for more than 72 hours without a qualifying PR.
- Trigger: hourly schedule and manual dispatch.
- Permissions: `contents: read`, `issues: write`.
- What it changes: removes assignees, adds a comment marker, and may add `needs triage`.
- Failure behavior: leaves the issue open and logs the failure if permissions are missing.
- Debugging: check the assigned timestamp in the issue events and verify whether a qualifying PR was created before the deadline.

## Shared automation script

The workflows all call `scripts/hackradar-contributor-automation.mjs`, which handles:

- label bootstrapping
- issue track detection
- fellowship detection
- duplicate detection
- issue assignment and claim handling
- PR label inheritance
- ownership expiry calculations

The script is intentionally conservative. It avoids removing maintainer-added labels, does not close issues automatically, and does not execute untrusted shell commands from issue or PR content.
