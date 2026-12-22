import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const previous = {
  GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY,
  GITHUB_API_URL: process.env.GITHUB_API_URL,
  GITHUB_TOKEN: process.env.GITHUB_TOKEN,
};
process.env.GITHUB_REPOSITORY = "owner/repo";
process.env.GITHUB_API_URL = "https://api.test";
process.env.GITHUB_TOKEN = "test-token";

let { handleIssueClaim, loadContributorConfig } = await import(`./hackradar-contributor-automation.mjs?issue-assign-test=${Date.now()}`);
const config = await loadContributorConfig();
const openedWorkflow = await readFile(new URL("../.github/workflows/issues.yml", import.meta.url), "utf8");
assert.match(openedWorkflow, /group: issue-automation-\$\{\{ github\.event\.issue\.number \}\}/);
assert.match(openedWorkflow, /cancel-in-progress: false/);

function makeIssue({ labels = ["frontend"], assignees = [] } = {}) {
  return { number: 268, state: "open", title: "An issue", body: "", labels: labels.map((name) => ({ name })), assignees };
}

async function runClaim({ issue = makeIssue(), commenter = "alice", command = "/assign", commentId = "100", createdAt = "2026-01-01T00:00:00Z", assignedIssues = [], issueReads = [], assignmentError, verificationIssue, overlapAssignee, claimComments = [], failIssueRead, failVerificationRead } = {}) {
  const calls = [];
  let assignmentCalls = 0;
  const requestComment = { id: commentId, created_at: createdAt, body: command, user: { login: commenter, type: "User" } };
  if (!claimComments.some((entry) => String(entry.id) === String(commentId))) claimComments.push(requestComment);
  globalThis.fetch = async (url, options = {}) => {
    const parsed = new URL(url);
    const route = parsed.pathname;
    const method = options.method || "GET";
    calls.push({ route, method, body: options.body ? JSON.parse(options.body) : undefined });
    if (route.endsWith("/issues/268") && method === "GET") {
      if (failIssueRead || (failVerificationRead && assignmentCalls > 0)) return new Response(JSON.stringify({ message: "temporary failure" }), { status: 503 });
      const next = issueReads.shift() || (assignmentCalls > 0 && verificationIssue ? verificationIssue : issue);
      return new Response(JSON.stringify(next), { status: 200 });
    }
    if (route.endsWith("/issues") && parsed.searchParams.has("assignee")) return new Response(JSON.stringify(assignedIssues), { status: 200 });
    if (route.endsWith("/assignees") && method === "POST") {
      assignmentCalls += 1;
      if (assignmentError) return new Response(JSON.stringify({ message: assignmentError }), { status: 403 });
      const assignees = JSON.parse(options.body).assignees;
      if (!verificationIssue) issue.assignees = assignees.map((login) => ({ login })).concat(overlapAssignee ? [{ login: overlapAssignee }] : []);
      return new Response(JSON.stringify({ assignees: assignees.map((login) => ({ login })) }), { status: 201 });
    }
    if (route.endsWith("/assignees") && method === "DELETE") {
      const removed = JSON.parse(options.body).assignees;
      issue.assignees = issue.assignees.filter(({ login }) => !removed.includes(login));
      return new Response(JSON.stringify({ assignees: issue.assignees }), { status: 200 });
    }
    if (route.endsWith("/labels") && method === "POST") return new Response(JSON.stringify([]), { status: 200 });
    if (route.endsWith("/comments") && method === "GET") return new Response(JSON.stringify(claimComments), { status: 200 });
    if (route.endsWith("/comments") && method === "POST") {
      const body = JSON.parse(options.body).body;
      claimComments.push({ id: `result-${claimComments.length}`, created_at: "2026-01-02T00:00:00Z", body, user: { login: "github-actions[bot]", type: "Bot" } });
      return new Response(JSON.stringify({}), { status: 201 });
    }
    return new Response(JSON.stringify({ message: `unexpected ${method} ${route}` }), { status: 404 });
  };
  const originalLog = console.log;
  console.log = () => {};
  let thrown;
  try {
    await handleIssueClaim(config, {
      issue,
      comment: requestComment,
    });
  } catch (error) {
    thrown = error;
  } finally {
    console.log = originalLog;
  }
  return { calls, thrown };
}

try {
  {
    const { calls } = await runClaim({ issue: makeIssue({ labels: [] }), issueReads: [makeIssue({ labels: [] }), makeIssue()] });
    assert.equal(calls.filter((call) => call.route.endsWith("/assignees") && call.method === "POST").length, 1, "temporarily missing labels should be retried");
    assert.equal(calls.filter((call) => call.route.endsWith("/issues/268") && call.method === "GET").length, 4, "eligibility, candidate state, and post-write state should be freshly read");
    assert.ok(calls.some((call) => call.method === "POST" && call.route.endsWith("/comments") && /claim is verified/i.test(call.body?.body || "")));
  }
  {
    const { calls } = await runClaim({ issue: makeIssue({ assignees: [{ login: "alice" }] }), commenter: "alice" });
    assert.equal(calls.filter((call) => call.method === "POST" && call.route.endsWith("/assignees")).length, 0, "repeated self claim must not call API");
    assert.ok(calls.some((call) => /claim is verified/.test(call.body?.body || "")));
  }
  {
    const { calls } = await runClaim({ issue: makeIssue({ assignees: [{ login: "bob" }] }), commenter: "alice" });
    assert.equal(calls.filter((call) => call.method === "POST" && call.route.endsWith("/assignees")).length, 0);
    assert.ok(calls.some((call) => /already assigned to @bob/.test(call.body?.body || "")));
  }
  {
    const sharedIssue = makeIssue();
    const comments = [
      { id: "201", created_at: "2026-01-01T00:00:00Z", body: "/assign", user: { login: "alice", type: "User" } },
      { id: "202", created_at: "2026-01-01T00:00:01Z", body: "/claim", user: { login: "bob", type: "User" } },
    ];
    const first = await runClaim({ issue: sharedIssue, commenter: "bob", commentId: "202", createdAt: "2026-01-01T00:00:01Z", claimComments: comments });
    assert.equal(first.calls.filter((call) => call.method === "POST" && call.route.endsWith("/assignees")).length, 1);
    assert.equal(sharedIssue.assignees[0].login, "alice", "earliest durable request must win even when its workflow event is replaced");
    assert.equal(comments.filter((entry) => /hackradar-claim-result:20\d:(?:success|rejected|failed)/.test(entry.body)).length, 2, "every claimant receives a result");
  }
  {
    const comments = [
      { id: "501", created_at: "2026-01-01T00:00:00Z", body: "/claim", user: { login: "amy", type: "User" } },
      { id: "502", created_at: "2026-01-01T00:00:00Z", body: "/assign", user: { login: "zed", type: "User" } },
    ];
    const issue = makeIssue();
    await runClaim({ issue, commenter: "zed", commentId: "502", claimComments: comments });
    assert.equal(issue.assignees[0].login, "amy", "comment ID breaks equal timestamp ties deterministically");
  }
  {
    const comments = [
      { id: "601", created_at: "2026-01-01T00:00:00Z", body: "/assign", user: { login: "alice", type: "User" } },
      { id: "602", created_at: "2026-01-01T00:00:01Z", body: "/assign", user: { login: "bob", type: "User" } },
    ];
    const issue = makeIssue({ assignees: [{ login: "bob" }] });
    await runClaim({ issue, commenter: "bob", commentId: "602", createdAt: "2026-01-01T00:00:01Z", claimComments: comments });
    assert.equal(issue.assignees[0].login, "alice", "recovery must correct a later claimant assigned by an older run");
  }
  {
    const sharedIssue = makeIssue();
    const comments = [];
    const first = await runClaim({ issue: sharedIssue, commenter: "alice", commentId: "301", claimComments: comments });
    const duplicate = await runClaim({ issue: sharedIssue, commenter: "alice", commentId: "301", claimComments: comments });
    assert.equal(first.calls.filter((call) => call.method === "POST" && call.route.endsWith("/assignees")).length, 1);
    assert.equal(duplicate.calls.filter((call) => call.method === "POST" && call.route.endsWith("/assignees")).length, 0, "duplicate workflow execution is idempotent");
    assert.equal(duplicate.calls.filter((call) => call.method === "POST" && call.route.endsWith("/comments")).length, 0, "result marker prevents duplicate notification");
  }
  {
    const { calls } = await runClaim({ assignedIssues: Array.from({ length: 5 }, (_, index) => ({ number: index + 1, state: "open", assignees: [{ login: "alice" }] })) });
    assert.equal(calls.filter((call) => call.method === "POST" && call.route.endsWith("/assignees")).length, 0);
    assert.ok(calls.some((call) => /limit of 5/.test(call.body?.body || "")));
  }
  {
    const { calls } = await runClaim({ command: "/assign please" });
    assert.equal(calls.filter((call) => call.method === "POST" && call.route.endsWith("/assignees")).length, 0, "invalid commands should not assign");
  }
  {
    const { calls, thrown } = await runClaim({ assignmentError: "Resource not accessible by integration" });
    assert.match(thrown.message, /Resource not accessible by integration/);
    assert.ok(calls.some((call) => call.method === "POST" && call.route.endsWith("/comments") && /couldn't complete or verify/.test(call.body?.body || "")));
  }
  {
    const { calls } = await runClaim({ issueReads: [makeIssue({ labels: [] }), makeIssue({ labels: [] }), makeIssue({ labels: [] }), makeIssue({ labels: [] })] });
    assert.equal(calls.filter((call) => call.method === "POST" && call.route.endsWith("/assignees")).length, 0);
    assert.ok(calls.some((call) => call.method === "POST" && call.route.endsWith("/comments") && /couldn't confirm this issue is eligible/.test(call.body?.body || "")));
  }
  {
    const { calls, thrown } = await runClaim({ verificationIssue: makeIssue() });
    assert.match(thrown.message, /does not list @alice as an assignee/);
    assert.ok(calls.some((call) => call.method === "POST" && call.route.endsWith("/comments") && /does not list @alice as an assignee/.test(call.body?.body || "")));
  }
  {
    const { calls } = await runClaim({ overlapAssignee: "bob", claimComments: [{ id: "99", created_at: "2026-01-01T00:00:01Z", body: "/assign", user: { login: "bob" } }] });
    assert.ok(calls.some((call) => call.method === "DELETE" && call.route.endsWith("/assignees")), "concurrent assignments must be reconciled");
    assert.ok(calls.some((call) => call.method === "POST" && call.route.endsWith("/comments") && /already assigned to @alice/.test(call.body?.body || "")));
  }
  {
    const { calls } = await runClaim({ overlapAssignee: "maintainer" });
    const cleanup = calls.find((call) => call.method === "DELETE" && call.route.endsWith("/assignees"));
    assert.deepEqual(cleanup.body.assignees, ["alice"], "unrecognized assignees must be preserved during cleanup");
    assert.ok(calls.some((call) => call.route.endsWith("/comments") && /preserved @maintainer/.test(call.body?.body || "")));
  }
  {
    const { calls, thrown } = await runClaim({ failVerificationRead: true });
    assert.match(thrown.message, /removed @alice as a precaution/);
    assert.ok(calls.some((call) => call.method === "DELETE" && call.route.endsWith("/assignees")), "unverified assignment must be removed");
  }
  {
    const { calls, thrown } = await runClaim({ failIssueRead: true });
    assert.match(thrown.message, /503 temporary failure/);
    assert.equal(calls.filter((call) => call.method === "POST" && call.route.endsWith("/comments")).length, 0, "failed scan leaves the durable request unmarked for recovery");
  }
  {
    const comments = [];
    const issue = makeIssue();
    const interrupted = await runClaim({ issue, commenter: "carol", commentId: "401", claimComments: comments, failIssueRead: true });
    assert.match(interrupted.thrown.message, /503 temporary failure/);
    const recovered = await runClaim({ issue, commenter: "automation-trigger", command: "Thanks", commentId: "402", claimComments: comments });
    assert.equal(issue.assignees[0].login, "carol", "a later run must drain the request left unprocessed by an interrupted run");
    assert.ok(recovered.calls.some((call) => call.route.endsWith("/comments") && /claim is verified/.test(call.body?.body || "")));
  }
  console.log("All issue assignment tests passed");
} finally {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
