import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  countActiveIssueAssignments,
  enforceActiveIssueAssignmentLimit,
  MAX_ACTIVE_ISSUE_ASSIGNMENTS,
} from "./hackradar-contributor-automation.mjs";

function issue(number, assignees = [], state = "open", pullRequest = false) {
  return {
    number,
    state,
    assignees: assignees.map((login) => ({ login })),
    ...(pullRequest ? { pull_request: { url: "https://api.github.com/repos/example/repo/pulls/1" } } : {}),
  };
}

function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`ok - ${name}`), (error) => {
      console.error(`not ok - ${name}`);
      throw error;
    });
}

async function enforce({ currentIssue, issues, onRemove, comments, listFailure }) {
  return enforceActiveIssueAssignmentLimit({
    issueNumber: currentIssue.number,
    login: "contributor",
    fetchIssue: async () => currentIssue,
    listAssignedIssues: async () => {
      if (listFailure) throw new Error(listFailure);
      return issues;
    },
    removeAssignment: async (number, login) => {
      onRemove.push({ number, login });
      currentIssue.assignees = currentIssue.assignees.filter((assignee) => assignee.login !== login);
    },
    addCommentOnce: async (number, body) => {
      if (!comments.some((comment) => comment.number === number && comment.body.includes("<!-- hackradar-active-assignment-limit -->"))) {
        comments.push({ number, body });
      }
    },
  });
}

await test("zero assignments permit a claim", async () => {
  assert.equal(countActiveIssueAssignments([], "contributor"), 0);
  assert.ok(countActiveIssueAssignments([], "contributor") < MAX_ACTIVE_ISSUE_ASSIGNMENTS);
});

await test("four assignments permit the fifth", async () => {
  const issues = Array.from({ length: 4 }, (_, index) => issue(index + 1, ["contributor"]));
  assert.equal(countActiveIssueAssignments(issues, "contributor"), 4);
  assert.ok(countActiveIssueAssignments(issues, "contributor") < MAX_ACTIVE_ISSUE_ASSIGNMENTS);

  const currentIssue = issue(5, ["contributor"]);
  const removals = [];
  const result = await enforce({
    currentIssue,
    issues: [...issues, currentIssue],
    onRemove: removals,
    comments: [],
  });
  assert.equal(result.status, "allowed");
  assert.equal(result.count, 5);
  assert.deepEqual(removals, []);
});

await test("five assignments reject the sixth and remove only that contributor", async () => {
  const existing = Array.from({ length: 5 }, (_, index) => issue(index + 1, ["contributor"]));
  const currentIssue = issue(6, ["contributor", "another-user"]);
  const onRemove = [];
  const comments = [];
  const result = await enforce({ currentIssue, issues: [...existing, currentIssue], onRemove, comments });

  assert.equal(result.status, "removed");
  assert.deepEqual(onRemove, [{ number: 6, login: "contributor" }]);
  assert.deepEqual(currentIssue.assignees.map(({ login }) => login), ["another-user"]);
  assert.match(comments[0].body, /limit of 5 active issue assignments/);
  assert.match(comments[0].body, /assignment to this issue has been removed/);
});

await test("closing an assigned issue releases a slot", async () => {
  const issues = Array.from({ length: 5 }, (_, index) => issue(index + 1, ["contributor"]));
  issues[0].state = "closed";
  assert.equal(countActiveIssueAssignments(issues, "contributor"), 4);
});

await test("unassigning an issue releases a slot", async () => {
  const issues = Array.from({ length: 5 }, (_, index) => issue(index + 1, ["contributor"]));
  issues[0].assignees = [];
  assert.equal(countActiveIssueAssignments(issues, "contributor"), 4);
});

await test("reopening an assigned issue makes it count again", async () => {
  const issues = Array.from({ length: 5 }, (_, index) => issue(index + 1, ["contributor"]));
  issues[0].state = "closed";
  assert.equal(countActiveIssueAssignments(issues, "contributor"), 4);
  issues[0].state = "open";
  assert.equal(countActiveIssueAssignments(issues, "contributor"), 5);
});

await test("closed issues and pull requests do not count", async () => {
  assert.equal(countActiveIssueAssignments([
    issue(1, ["contributor"], "closed"),
    issue(2, ["contributor"], "open", true),
    issue(3, ["contributor"]),
  ], "contributor"), 1);
});

await test("assignments belonging to other contributors do not count", async () => {
  assert.equal(countActiveIssueAssignments([
    issue(1, ["another-user"]),
    issue(2, ["contributor"]),
  ], "contributor"), 1);
});

await test("contributors can independently reach five assignments", async () => {
  const issues = [
    ...Array.from({ length: 5 }, (_, index) => issue(index + 1, ["first-user"])),
    ...Array.from({ length: 5 }, (_, index) => issue(index + 6, ["second-user"])),
  ];
  assert.equal(countActiveIssueAssignments(issues, "first-user"), 5);
  assert.equal(countActiveIssueAssignments(issues, "second-user"), 5);
});

await test("concurrent same-contributor events are serialized and leave no more than five", async () => {
  const workflow = await readFile(new URL("../.github/workflows/assignment-limit.yml", import.meta.url), "utf8");
  assert.match(workflow, /group: active-issue-assignment-limit-\$\{\{[^}]*assignee\.login/);
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /- assigned/);

  const existing = Array.from({ length: 4 }, (_, index) => issue(index + 1, ["contributor"]));
  const assignmentA = issue(5, ["contributor"]);
  const assignmentB = issue(6, ["contributor"]);
  const assignedIssues = [...existing, assignmentA, assignmentB];
  const removals = [];
  const comments = [];
  let serial = Promise.resolve();
  const events = [assignmentA, assignmentB].map((currentIssue) => {
    const run = serial.then(() => enforce({
      currentIssue,
      issues: assignedIssues,
      onRemove: removals,
      comments,
    }));
    serial = run.catch(() => {});
    return run;
  });
  await Promise.all(events);
  assert.equal(countActiveIssueAssignments(assignedIssues, "contributor"), 5);
  assert.equal(removals.length, 1);
});

await test("duplicate assignment events do not duplicate comments or remove twice", async () => {
  const existing = Array.from({ length: 5 }, (_, index) => issue(index + 1, ["contributor"]));
  const currentIssue = issue(6, ["contributor"]);
  const issues = [...existing, currentIssue];
  const removals = [];
  const comments = [];
  await enforce({ currentIssue, issues, onRemove: removals, comments });
  const repeated = await enforce({ currentIssue, issues, onRemove: removals, comments });
  assert.equal(repeated.status, "not-active");
  assert.equal(removals.length, 1);
  assert.equal(comments.length, 1);
});

await test("closed or no-longer-assigned triggering issues are left untouched", async () => {
  for (const currentIssue of [issue(7, ["contributor"], "closed"), issue(8)]) {
    const removals = [];
    const comments = [];
    const result = await enforce({
      currentIssue,
      issues: [currentIssue],
      onRemove: removals,
      comments,
    });
    assert.equal(result.status, "not-active");
    assert.deepEqual(removals, []);
    assert.equal(comments.length, 0);
  }
});

await test("assigned issue pagination reads every result page", async () => {
  const environment = {
    GITHUB_REPOSITORY: process.env.GITHUB_REPOSITORY,
    GITHUB_API_URL: process.env.GITHUB_API_URL,
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
  };
  const originalFetch = globalThis.fetch;
  const requests = [];
  process.env.GITHUB_REPOSITORY = "owner/repo";
  process.env.GITHUB_API_URL = "https://api.test";
  process.env.GITHUB_TOKEN = "test-token";
  globalThis.fetch = async (url) => {
    const parsedUrl = new URL(url);
    requests.push(parsedUrl.searchParams.get("page"));
    const page = parsedUrl.searchParams.get("page");
    const records = page === "1"
      ? [
          ...Array.from({ length: 99 }, (_, index) => issue(index + 1, ["contributor"])),
          issue(100, ["contributor"], "open", true),
        ]
      : [issue(101, ["contributor"]), issue(102, ["contributor"])];
    return new Response(JSON.stringify(records), { status: 200 });
  };

  try {
    const { listOpenAssignedIssues } = await import(
      `./hackradar-contributor-automation.mjs?pagination-test=${Date.now()}`
    );
    const results = await listOpenAssignedIssues("contributor");
    assert.deepEqual(requests, ["1", "2"]);
    assert.equal(results.length, 101);
    assert.equal(countActiveIssueAssignments(results, "contributor"), 101);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

await test("API verification failures remove the triggering assignment and report failure", async () => {
  const currentIssue = issue(6, ["contributor"]);
  const onRemove = [];
  const comments = [];
  await assert.rejects(
    enforce({ currentIssue, issues: [], onRemove, comments, listFailure: "API unavailable" }),
    /could not verify active assignments.*removed the triggering assignment as a precaution.*API unavailable/i,
  );
  assert.deepEqual(onRemove, [{ number: 6, login: "contributor" }]);
  assert.equal(comments.length, 1);
  assert.match(comments[0].body, /assignment to this issue has been removed/);
});

console.log("All issue assignment limit tests passed");
