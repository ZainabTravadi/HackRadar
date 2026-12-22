import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(await readFile(path.join(root, ".github/hackradar-contributor-config.json"), "utf8"));
const { parse } = createRequire(path.join(root, "frontend/package.json"))("yaml");
for (const name of await readdir(path.join(root, ".github/ISSUE_TEMPLATE"))) {
  if (!name.endsWith(".yml") || name === "config.yml") continue;
  const template = parse(await readFile(path.join(root, ".github/ISSUE_TEMPLATE", name), "utf8"));
  const field = template.body.find(entry => entry.id === "wocs_2026");
  assert.equal(field?.type, "checkboxes", name);
  assert.deepEqual(field.attributes.options, [{ label: "This issue is intended for Winter of Code Social (WOCS) 2026.", required: false }], name);
}
const tmp = await mkdtemp(path.join(os.tmpdir(), "hackradar-wocs-"));
const eventPath = path.join(tmp, "event.json");
let linkedLabels = [], writes = [], labelExists = true;
let openIssues = [], assignments = [], comments = [];
const server = createServer(async (req, res) => {
  const url = req.url;
  let status = 200, data;
  if (req.method === "GET" && url.startsWith("/repos/test/repo/labels?")) data = config.labels;
  else if (req.method === "GET" && url === "/repos/test/repo/labels/wocs") {
    status = labelExists ? 200 : 404; data = labelExists ? { name: "wocs" } : { message: "Not Found" };
  } else if (req.method === "GET" && url === "/repos/test/repo/issues/12") data = { number: 12, labels: linkedLabels.map(name => ({ name })) };
  else if (req.method === "GET" && url === "/repos/test/repo/issues/10") data = { number: 10, state: "open", title: "Example", body: "", labels: [{ name: "frontend" }], assignees: assignments.map(login => ({ login })) };
  else if (req.method === "GET" && url.startsWith("/repos/test/repo/issues?state=open&sort=created&")) data = openIssues;
  else if (req.method === "GET" && url.startsWith("/repos/test/repo/issues?state=open&assignee=")) data = [];
  else if (req.method === "GET" && url.startsWith("/repos/test/repo/issues/10/comments?")) data = [];
  else if (req.method === "POST" && ["/repos/test/repo/issues/10/assignees", "/repos/test/repo/issues/10/comments"].includes(url)) {
    let body = "";
    for await (const chunk of req) body += chunk;
    const payload = JSON.parse(body);
    if (url.endsWith("/assignees")) assignments.push(...payload.assignees);
    else comments.push(payload.body);
    data = [];
  }
  else if (req.method === "POST" && /\/issues\/\d+\/labels$/.test(url)) {
    let body = ""; for await (const chunk of req) body += chunk;
    writes.push(JSON.parse(body).labels); data = [];
  } else { status = 500; data = { message: `Unexpected request ${req.method} ${url}` }; }
  res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data));
});
async function run(command, event) {
  writes = []; assignments = []; comments = [];
  await writeFile(eventPath, JSON.stringify(event));
  const child = spawn(process.execPath, [path.join(root, "scripts/hackradar-contributor-automation.mjs"), command], {
    cwd: root, env: { ...process.env, GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, GITHUB_REPOSITORY: "test/repo", GITHUB_TOKEN: "test-token", GITHUB_EVENT_PATH: eventPath }, stdio: ["ignore", "pipe", "pipe"],
  });
  let output = ""; child.stdout.on("data", chunk => output += chunk); child.stderr.on("data", chunk => output += chunk);
  const code = await new Promise((resolve, reject) => { child.on("error", reject); child.on("close", resolve); });
  return { code, output, writes, assignments, comments };
}
const issueBody = checked => `### WOCS 2026 Participation\n\n- [${checked ? "X" : " "}] This issue is intended for Winter of Code Social (WOCS) 2026.\n\n### Confirmations`;
const issueEvent = body => ({ issue: { number: 10, title: "Example", body, labels: [{ name: "hackradar fellowship" }, { name: "existing" }], user: { login: "owner", type: "User" } } });
const prBody = checked => `Closes #12\n\n### WOCS 2026 Participation\n\n- [${checked ? "x" : " "}] This pull request is intended to count towards Winter of Code Social (WOCS) 2026.\n\n## Changes made`;
const prEvent = (body, labels = []) => ({ pull_request: { number: 34, body, labels: labels.map(name => ({ name })), user: { login: "contributor", type: "User" }, base: { repo: { full_name: "test/repo" } } } });
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  let result = await run("issue-opened", issueEvent(issueBody(true)));
  assert.equal(result.code, 0); assert.deepEqual(result.writes, [["wocs"]]);
  result = await run("issue-opened", issueEvent(issueBody(false)));
  assert.equal(result.code, 0); assert.deepEqual(result.writes, []);
  result = await run("issue-opened", issueEvent(`Unrelated\n- [x] This issue is intended for Winter of Code Social (WOCS) 2026.`));
  assert.equal(result.code, 0); assert.deepEqual(result.writes, []);
  labelExists = false; result = await run("issue-opened", issueEvent(issueBody(true)));
  assert.equal(result.code, 1); assert.match(result.output, /Expected repository label "wocs" is missing/); assert.deepEqual(result.writes, []); labelExists = true;
  const contributionEvent = login => ({
    issue: {
      number: 10, title: "Add a frontend search control", body: "", state: "open", assignees: [],
      labels: [{ name: "frontend" }], user: { login, type: "User" },
    },
  });
  for (const login of ["zainabtravadi", "another-maintainer"]) {
    const event = contributionEvent(login);
    openIssues = Array.from({ length: 8 }, (_, index) => ({
      ...event.issue, number: 100 + index, title: "Audit deployment settings",
    }));
    result = await run("issue-opened", event);
    assert.equal(result.code, 0, result.output);
    assert.ok(result.writes.flat().includes("up-for-grabs"));
    assert.deepEqual(result.assignments, []);
    assert.equal(result.comments.some(body => body.includes("hackradar-open-issue-limit")), login === "another-maintainer");
    assert.equal(result.writes.flat().includes("blocked"), login === "another-maintainer");
  }
  openIssues = [];
  result = await run("issue-opened", contributionEvent("ZainabTravadi"));
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(result.assignments, []);
  result = await run("issue-opened", contributionEvent("contributor"));
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(result.assignments, ["contributor"]);
  result = await run("issue-claimed", {
    ...contributionEvent("ZainabTravadi"),
    comment: { id: 501, created_at: "2026-01-01T00:00:00Z", body: "/claim", user: { login: "contributor", type: "User" } },
  });
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(result.assignments, ["contributor"]);
  for (const level of ["level 1", "level 2", "level 3"]) {
    linkedLabels = ["wocs", level, "hackradar fellowship"];
    result = await run("pr-labels", prEvent(prBody(true), ["existing", "hackradar fellowship"]));
    assert.equal(result.code, 0, result.output); assert.deepEqual(result.writes, [["wocs", level]]);
  }
  linkedLabels = []; result = await run("pr-labels", prEvent(prBody(false)));
  assert.equal(result.code, 0); assert.deepEqual(result.writes, []);
  result = await run("pr-labels", prEvent(prBody(true)));
  assert.equal(result.code, 1); assert.match(result.output, /maintainer review/);
  linkedLabels = ["wocs", "level 1"]; result = await run("pr-labels", prEvent(prBody(true), ["level 2"]));
  assert.equal(result.code, 1); assert.match(result.output, /exactly one/);
  console.log("WOCS issue and PR API integration scenarios passed.");
} finally {
  await new Promise(resolve => server.close(resolve));
  await rm(tmp, { recursive: true, force: true });
}
