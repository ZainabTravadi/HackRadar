import { readFile } from "fs/promises";
import { fileURLToPath, pathToFileURL } from "url";
import path from "path";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = path.join(ROOT_DIR, ".github", "hackradar-contributor-config.json");
const GITHUB_API_BASE = process.env.GITHUB_API_URL || "https://api.github.com";
const GITHUB_GRAPHQL_BASE = process.env.GITHUB_GRAPHQL_URL || "https://api.github.com/graphql";
const GITHUB_REPOSITORY = process.env.GITHUB_REPOSITORY || "";
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const GITHUB_TOKEN_SOURCE = process.env.GITHUB_TOKEN ? "GITHUB_TOKEN" : process.env.GH_TOKEN ? "GH_TOKEN" : "none";
export const MAX_ACTIVE_ISSUE_ASSIGNMENTS = 5;

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "of",
  "on",
  "or",
  "our",
  "the",
  "their",
  "this",
  "to",
  "want",
  "we",
  "with",
  "work",
  "work on",
  "work on it",
  "you",
  "your",
]);

export async function loadContributorConfig() {
  const raw = await readFile(CONFIG_PATH, "utf8");
  return JSON.parse(raw);
}

export function normalizeText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeTokens(value) {
  return normalizeText(value)
    .split(" ")
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export function inferTrackIdsFromLabels(labels, config) {
  const labelSet = new Set(labels.map((label) => normalizeText(label)));
  return config.tracks
    .filter((track) => (config.trackLabels[track.id] || []).some((label) => labelSet.has(normalizeText(label))))
    .map((track) => track.id);
}

export function inferCanonicalLabelsFromTrackIds(trackIds, config) {
  const labels = [];
  for (const trackId of trackIds) {
    const trackLabels = config.trackLabels[trackId] || [];
    labels.push(...trackLabels);
  }
  return unique(labels);
}

export function inferIssueKindFromLabels(labels) {
  const normalized = new Set(labels.map((label) => normalizeText(label)));
  if (normalized.has("bug")) return "bug-report";
  if (normalized.has("enhancement")) return "feature-request";
  return null;
}

export function parseHiddenMetadata(body) {
  const text = String(body || "");
  const trackMatch = text.match(/<!--\s*hackradar-track:\s*([a-z0-9-]+)\s*-->/i);
  const kindMatch = text.match(/<!--\s*hackradar-kind:\s*([a-z0-9-]+)\s*-->/i);
  const templateMatch = text.match(/<!--\s*hackradar-template:\s*([a-z0-9-]+)\s*-->/i);
  const difficultyMatch = text.match(/<!--\s*hackradar-difficulty-suggested:\s*(easy|medium|hard|expert)\s*-->/i);
  return {
    trackId: trackMatch?.[1] || templateMatch?.[1] || null,
    kindId: kindMatch?.[1] || null,
    difficultySuggestion: difficultyMatch?.[1]?.toLowerCase() || null,
  };
}

export function parseFellowshipSelection(body) {
  const text = String(body || "");
  if (!text) return false;

  const question = /Are you completing this contribution as part of the HackRadar Fellowship\?/i;
  const questionIndex = text.search(question);
  if (questionIndex >= 0) {
    const window = text.slice(questionIndex, questionIndex + 240);
    if (/\bYes\b/i.test(window) && !/\bNo\b/i.test(window)) {
      return true;
    }
    if (/\bNo\b/i.test(window) && !/\bYes\b/i.test(window)) {
      return false;
    }
  }

  const checkedPatterns = [
    /This contribution is part of the HackRadar Fellowship/i,
    /Are you completing this contribution as part of the HackRadar Fellowship\?[\s\S]{0,200}\[\s*x\s*\]/i,
    /HackRadar Fellowship[\s\S]{0,120}\[\s*x\s*\]/i,
    /\[\s*x\s*\]\s*Yes[\s\S]{0,120}HackRadar Fellowship/i,
  ];

  const uncheckedPatterns = [
    /This contribution is not part of the HackRadar Fellowship/i,
    /Are you completing this contribution as part of the HackRadar Fellowship\?[\s\S]{0,200}\[\s*\]\s*No/i,
  ];

  if (uncheckedPatterns.some((pattern) => pattern.test(text))) {
    return false;
  }

  return checkedPatterns.some((pattern) => pattern.test(text));
}

const WOCS_LEVELS = ["level 1", "level 2", "level 3"];

// Match only a complete, uniquely named template section and its exact checkbox.
function checkedTemplateSection(body, heading, checkbox) {
  const lines = String(body || "").replace(/\r\n/g, "\n").split("\n");
  let fence = null;
  const indexes = [];
  for (const [index, line] of lines.entries()) {
    const delimiter = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (delimiter) {
      if (!fence) fence = delimiter[1];
      else if (delimiter[1][0] === fence[0] && delimiter[1].length >= fence.length) fence = null;
      continue;
    }
    if (!fence && line === heading) indexes.push(index);
  }
  if (indexes.length !== 1) return false;
  const section = [];
  for (const line of lines.slice(indexes[0] + 1)) {
    if (/^#{1,3}\s/.test(line)) break;
    if (line.trim()) section.push(line.trim());
  }
  return section.length > 0 && section[0] === checkbox &&
    !section.slice(1).some((line) => /^- \[[ xX]\]/.test(line));
}

export function parseWocsIssueSelection(body) {
  return checkedTemplateSection(body, "### WOCS 2026 Participation", "- [X] This issue is intended for Winter of Code Social (WOCS) 2026.") ||
    checkedTemplateSection(body, "### WOCS 2026 Participation", "- [x] This issue is intended for Winter of Code Social (WOCS) 2026.");
}

export function parseWocsPrSelection(body) {
  return checkedTemplateSection(body, "### WOCS 2026 Participation", "- [X] This pull request is intended to count towards Winter of Code Social (WOCS) 2026.") ||
    checkedTemplateSection(body, "### WOCS 2026 Participation", "- [x] This pull request is intended to count towards Winter of Code Social (WOCS) 2026.");
}

export function validateWocsEligibility(declared, linkedIssues, prLabels) {
  if (!declared) return null;
  const hasEligibleIssue = linkedIssues.some((issue) => {
    const names = new Set((issue.labels || []).map((label) => label.name || label));
    return !issue.pull_request && names.has("wocs") && WOCS_LEVELS.filter((level) => names.has(level)).length === 1;
  });
  const labels = new Set(prLabels);
  if (!hasEligibleIssue || !labels.has("wocs") || WOCS_LEVELS.filter((level) => labels.has(level)).length !== 1) {
    return "WOCS requires maintainer review: link an issue with the wocs label and exactly one of level 1, level 2, or level 3; the PR must also have wocs and exactly one level. Ask a maintainer to correct the labels and rerun this workflow.";
  }
  return null;
}

export function extractLinkedIssueNumbers(body) {
  const text = String(body || "");
  const issueNumbers = new Set();

  for (const match of text.matchAll(/(?:fixes|closes|resolves|refs?|references?)\s+#(\d+)/gi)) {
    issueNumbers.add(Number(match[1]));
  }

  if (issueNumbers.size > 0) {
    return [...issueNumbers];
  }

  const directMatches = [...text.matchAll(/(^|[^\w])#(\d+)\b/g)].map((match) => Number(match[2]));
  const uniqueDirectMatches = unique(directMatches);

  if (uniqueDirectMatches.length === 1 && /related issue|related issues|related ticket/i.test(text)) {
    return uniqueDirectMatches;
  }

  return uniqueDirectMatches.length === 1 && /closes|fixes|resolves/i.test(text) ? uniqueDirectMatches : [];
}

export function tokenSimilarity(left, right) {
  const leftTokens = new Set(normalizeTokens(left));
  const rightTokens = new Set(normalizeTokens(right));
  if (leftTokens.size === 0 || rightTokens.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) {
      intersection += 1;
    }
  }

  const union = new Set([...leftTokens, ...rightTokens]).size;
  return union === 0 ? 0 : intersection / union;
}

export function issueSimilarityScore(leftIssue, rightIssue) {
  const leftText = `${leftIssue.title || ""}\n${leftIssue.body || ""}`;
  const rightText = `${rightIssue.title || ""}\n${rightIssue.body || ""}`;
  const leftTitle = normalizeText(leftIssue.title || "");
  const rightTitle = normalizeText(rightIssue.title || "");

  if (!leftTitle || !rightTitle) {
    return 0;
  }

  if (leftTitle === rightTitle) {
    return 1;
  }

  const titleScore = tokenSimilarity(leftIssue.title || "", rightIssue.title || "");
  const bodyScore = tokenSimilarity(leftText, rightText);

  const leftLabels = new Set((leftIssue.labels || []).map((label) => normalizeText(typeof label === "string" ? label : label.name)));
  const rightLabels = new Set((rightIssue.labels || []).map((label) => normalizeText(typeof label === "string" ? label : label.name)));
  let labelOverlap = 0;
  for (const label of leftLabels) {
    if (rightLabels.has(label)) {
      labelOverlap += 1;
    }
  }
  const labelScore = leftLabels.size === 0 && rightLabels.size === 0 ? 0 : labelOverlap / new Set([...leftLabels, ...rightLabels]).size;

  const substringScore =
    leftTitle.includes(rightTitle) || rightTitle.includes(leftTitle) ? 1 : 0;

  return Math.min(1, titleScore * 0.5 + bodyScore * 0.3 + labelScore * 0.15 + substringScore * 0.05);
}

export function pickDuplicateCandidate(issue, existingIssues) {
  let best = null;

  for (const candidate of existingIssues) {
    if (candidate.number === issue.number) {
      continue;
    }

    const score = issueSimilarityScore(issue, candidate);
    if (!best || score > best.score) {
      best = { issue: candidate, score };
    }
  }

  if (!best || best.score < 0.45) {
    return null;
  }

  return {
    ...best,
    confidence: best.score >= 0.8 ? "high" : "low",
  };
}

export function isContributionIssue(issue, config) {
  const labels = (issue.labels || []).map((label) => (typeof label === "string" ? label : label.name));
  const trackIds = inferTrackIdsFromLabels(labels, config);
  const kindId = inferIssueKindFromLabels(labels);
  const metadata = parseHiddenMetadata(issue.body);

  return trackIds.length > 0 || Boolean(kindId || metadata.trackId || metadata.kindId);
}

export function buildCanonicalLabels(issue, config) {
  const labels = (issue.labels || []).map((label) => (typeof label === "string" ? label : label.name));
  const metadata = parseHiddenMetadata(issue.body);
  const trackIds = unique([
    ...(metadata.trackId ? [metadata.trackId] : []),
    ...inferTrackIdsFromLabels(labels, config),
  ]).filter((trackId) => config.tracks.some((track) => track.id === trackId));
  const kindId = metadata.kindId || inferIssueKindFromLabels(labels);
  const canonical = inferCanonicalLabelsFromTrackIds(trackIds, config);

  if (kindId === "bug-report") {
    canonical.push("bug");
  }
  if (kindId === "feature-request") {
    canonical.push("enhancement");
  }

  if (parseFellowshipSelection(issue.body)) {
    canonical.push(config.canonicalFellowshipLabel);
  }

  return unique(canonical);
}

export function buildInheritableLabels(issueLabels, config) {
  const labels = issueLabels.map((label) => (typeof label === "string" ? label : label.name));
  const canonical = new Set(config.inheritableLabels.map((label) => normalizeText(label)));
  return unique(labels.filter((label) => canonical.has(normalizeText(label))));
}

export function ownershipWindowExpired(assignedAt, now = new Date()) {
  if (!assignedAt) {
    return false;
  }

  const assignmentTime = new Date(assignedAt).getTime();
  const currentTime = new Date(now).getTime();
  if (Number.isNaN(assignmentTime) || Number.isNaN(currentTime)) {
    return false;
  }

  return currentTime - assignmentTime >= 72 * 60 * 60 * 1000;
}

export function parseIssueTemplateBody(body) {
  const text = String(body || "");
  const trackIdMatch = text.match(/<!--\s*hackradar-track:\s*([a-z0-9-]+)\s*-->/i);
  const kindIdMatch = text.match(/<!--\s*hackradar-kind:\s*([a-z0-9-]+)\s*-->/i);
  return {
    trackId: trackIdMatch?.[1] || null,
    kindId: kindIdMatch?.[1] || null,
    fellowship: parseFellowshipSelection(text),
    linkedIssues: extractLinkedIssueNumbers(text),
  };
}

export function resolvePullRequestLabelTarget(event, configuredRepository) {
  const pullRequest = event?.pull_request;
  const issueNumber = pullRequest?.number;
  const baseRepository = pullRequest?.base?.repo?.full_name;

  if (!Number.isSafeInteger(issueNumber) || issueNumber < 1) {
    throw new Error("Pull request event is missing a valid pull_request.number");
  }
  if (typeof baseRepository !== "string" || !/^[^/]+\/[^/]+$/.test(baseRepository)) {
    throw new Error("Pull request event is missing pull_request.base.repo.full_name");
  }
  if (configuredRepository && configuredRepository.toLowerCase() !== baseRepository.toLowerCase()) {
    throw new Error(
      `Pull request base repository ${baseRepository} does not match configured repository ${configuredRepository}`,
    );
  }

  return { repository: baseRepository, issueNumber };
}

async function githubRequest(method, route, body) {
  if (!GITHUB_REPOSITORY) {
    throw new Error("GITHUB_REPOSITORY is required");
  }

  const url = route.startsWith("http") ? route : `${GITHUB_API_BASE}${route}`;
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  if (GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${GITHUB_TOKEN}`;
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  const payload = text ? safeJsonParse(text) : null;

  if (!response.ok) {
    const message = typeof payload?.message === "string" ? payload.message : response.statusText || "Unknown error";
    const acceptedPermissions = response.headers.get("x-accepted-github-permissions") || "unavailable";
    const requestId = response.headers.get("x-github-request-id") || "unavailable";
    const error = new Error(
      `GitHub API ${method} ${route} failed: ${response.status} ${message}; ` +
        `X-Accepted-GitHub-Permissions: ${acceptedPermissions}; ` +
        `X-GitHub-Request-Id: ${requestId}; token source: ${GITHUB_TOKEN_SOURCE}`,
    );
    error.status = response.status;
    error.body = payload || text;
    throw error;
  }

  return payload;
}

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function githubPaginate(route) {
  const results = [];
  let page = 1;

  while (true) {
    const joiner = route.includes("?") ? "&" : "?";
    const data = await githubRequest("GET", `${route}${joiner}per_page=100&page=${page}`);
    if (!Array.isArray(data) || data.length === 0) {
      break;
    }

    results.push(...data);
    if (data.length < 100) {
      break;
    }

    page += 1;
  }

  return results;
}

async function ensureLabels(config) {
  const existing = await githubPaginate(`/repos/${GITHUB_REPOSITORY}/labels`);
  const byName = new Map(existing.map((label) => [normalizeText(label.name), label]));

  for (const label of config.labels) {
    const existingLabel = byName.get(normalizeText(label.name));
    const payload = {
      name: label.name,
      color: label.color,
      description: label.description,
    };

    if (!existingLabel) {
      await githubRequest("POST", `/repos/${GITHUB_REPOSITORY}/labels`, payload);
      continue;
    }

    if (
      normalizeText(existingLabel.color || "") !== normalizeText(label.color || "") ||
      normalizeText(existingLabel.description || "") !== normalizeText(label.description || "")
    ) {
      await githubRequest("PATCH", `/repos/${GITHUB_REPOSITORY}/labels/${encodeURIComponent(label.name)}`, payload);
    }
  }
}

async function listOpenIssues() {
  const issues = await githubPaginate(`/repos/${GITHUB_REPOSITORY}/issues?state=open&sort=created&direction=desc`);
  return issues.filter((issue) => !issue.pull_request);
}

async function listRecentPullRequests(days = 4) {
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const query = `repo:${GITHUB_REPOSITORY} is:pr created:>=${from}`;
  const results = [];
  let page = 1;

  while (true) {
    const payload = await githubRequest("GET", `/search/issues?q=${encodeURIComponent(query)}&per_page=100&page=${page}`);
    const items = Array.isArray(payload?.items) ? payload.items : [];
    if (items.length === 0) {
      break;
    }

    results.push(...items);
    if (items.length < 100) {
      break;
    }

    page += 1;
  }

  return results;
}

async function listIssueEvents(issueNumber) {
  return githubPaginate(`/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}/events`);
}

async function listIssueComments(issueNumber) {
  return githubPaginate(`/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}/comments`);
}

async function commentExists(issueNumber, marker) {
  const comments = await listIssueComments(issueNumber);
  return comments.some((comment) => String(comment.body || "").includes(marker));
}

async function addIssueComment(issueNumber, body) {
  await githubRequest("POST", `/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}/comments`, { body });
}

async function addIssueLabels(issueNumber, labels) {
  const uniqueLabels = unique(labels);
  if (uniqueLabels.length === 0) {
    return;
  }

  await githubRequest("POST", `/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}/labels`, { labels: uniqueLabels });
}

async function removeIssueAssignees(issueNumber, assignees) {
  if (!assignees || assignees.length === 0) {
    return;
  }

  await githubRequest("DELETE", `/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}/assignees`, {
    assignees,
  });
}

async function assignIssue(issueNumber, assignee) {
  await githubRequest("POST", `/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}/assignees`, {
    assignees: [assignee],
  });
}

async function getIssue(issueNumber) {
  return githubRequest("GET", `/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}`);
}

function issueLabelNames(issue) {
  return (issue.labels || []).map((label) => label.name || label);
}

function logAssignment(event, details) {
  console.log(JSON.stringify({ automation: "issue-assignment", ...details, event }));
}

const KNOWN_AUTOMATION_ACCOUNTS = new Set([
  "copilot",
  "copilot-swe-agent",
  "cursor",
  "devin",
  "openai-codex",
  "chatgpt-codex",
  "sweep",
  "coderabbitai",
  "dependabot",
  "renovate",
  "github-actions",
]);

function isBotUser(user) {
  if (!user) return false;

  const login = String(user.login || "").trim().toLowerCase();

  return Boolean(
    user.type === "Bot" ||
    /\[bot\]$/i.test(login) ||
    KNOWN_AUTOMATION_ACCOUNTS.has(login)
  );
}

async function handleIssueOpened(config, event, options = {}) {
  const issue = event.issue;
  if (!issue || isBotUser(issue.user)) {
    return;
  }

  const canonicalLabels = buildCanonicalLabels(issue, config);
  if (parseWocsIssueSelection(issue.body) && !(issue.labels || []).some((label) => (label.name || label) === "wocs")) {
    try {
      const label = await githubRequest("GET", `/repos/${GITHUB_REPOSITORY}/labels/wocs`);
      if (label?.name !== "wocs") throw new Error("exact label not found");
    } catch (error) {
      throw new Error(`Expected repository label "wocs" is missing or inaccessible: ${error.message}`);
    }
    canonicalLabels.push("wocs");
  }
  const labelsToAdd = canonicalLabels.filter((label) => !new Set((issue.labels || []).map((entry) => entry.name || entry)).has(label));

  if (labelsToAdd.length > 0) {
    await addIssueLabels(issue.number, labelsToAdd);
  }

  const isContribution = isContributionIssue(issue, config);
  if (isContribution && !issue.assignees?.length) {
    const issueLabels = new Set((issue.labels || []).map((entry) => entry.name || entry));
    if (!issueLabels.has("up-for-grabs")) {
      await addIssueLabels(issue.number, ["up-for-grabs"]);
    }
  }

  if (!isContribution || issue.user?.login?.toLowerCase() === config.maintainerIssueAuthor?.toLowerCase()) {
    return;
  }

  const openContributionIssues = await countOpenContributionIssuesByUser(issue.user.login, config);
  if (openContributionIssues > 7) {
    await addContributionLimitNotice(issue, issue.user.login, openContributionIssues);
    return;
  }

  if (!options.skipAssignment && issue.assignees?.length === 0) {
    if (!(await hasAssignmentSlot(issue.number, issue.user.login))) {
      return;
    }

    try {
      await assignIssue(issue.number, issue.user.login);
      console.log(`Assigned issue #${issue.number} to ${issue.user.login}`);
      if (!issue.labels?.some((label) => (label.name || label) === "in progress")) {
        await addIssueLabels(issue.number, ["in progress"]);
      }
    } catch (error) {
      console.log(`Could not assign issue #${issue.number} to ${issue.user.login}: ${error.message}`);
    }
  }
}

export async function handleIssueClaim(config, event) {
  const eventIssue = event.issue;
  const eventComment = event.comment;
  if (!eventIssue || !eventComment || eventIssue.pull_request) {
    return;
  }

  const eventText = String(eventComment.body || "").trim();
  const issueNumber = eventIssue.number;
  logAssignment("workflow_trigger_received", { repository: GITHUB_REPOSITORY, issue_number: issueNumber, username: eventComment.user?.login || "unknown", comment_is_claim: /^\/(?:claim|assign)$/i.test(eventText) });
  try {
    const comments = await listIssueComments(issueNumber);
    if (!comments.some((comment) => String(comment.id) === String(eventComment.id))) comments.push(eventComment);
    const claims = comments
      .filter((comment) => !isBotUser(comment.user) && /^\/(?:claim|assign)$/i.test(String(comment.body || "").trim()))
      .filter((comment) => comment.id !== undefined && !Number.isNaN(Date.parse(comment.created_at || "")))
      .sort((left, right) => {
        const timeDifference = Date.parse(left.created_at) - Date.parse(right.created_at);
        if (timeDifference) return timeDifference;
        const leftId = String(left.id);
        const rightId = String(right.id);
        return /^\d+$/.test(leftId) && /^\d+$/.test(rightId)
          ? (BigInt(leftId) < BigInt(rightId) ? -1 : BigInt(leftId) > BigInt(rightId) ? 1 : 0)
          : leftId.localeCompare(rightId);
      });
    const completed = new Set(comments.flatMap((comment) => {
      const markers = [...String(comment.body || "").matchAll(/<!-- hackradar-claim-result:(\d+):(?:success|rejected|failed) -->/g)];
      return markers.map((match) => match[1]);
    }));
    const mark = async (claim, status, message) => {
      const id = String(claim.id);
      if (completed.has(id)) return;
      const marker = `<!-- hackradar-claim-result:${id}:${status} -->`;
      await addIssueComment(issueNumber, `${marker}\n@${claim.user.login} ${message}`);
      completed.add(id);
      comments.push({ body: marker, user: { login: "github-actions[bot]" } });
      logAssignment(status === "success" ? "claimant_notified_success" : status === "failed" ? "claimant_notified_failure" : "claimant_notified_rejection", { repository: GITHUB_REPOSITORY, issue_number: issueNumber, username: claim.user.login, claim_comment_id: id });
    };

    // Always drain the durable comment ledger, not just the webhook comment.
    let issue;
    let eligible = false;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      issue = await getIssue(issueNumber);
      const labels = issueLabelNames(issue);
      eligible = isContributionIssue(issue, config) || labels.includes("up-for-grabs");
      logAssignment("eligibility_checked", { repository: GITHUB_REPOSITORY, issue_number: issueNumber, username: eventComment.user.login, labels, assignees: (issue.assignees || []).map((assignee) => assignee.login), eligible, attempt: attempt + 1 });
      if (eligible || attempt === 3) break;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
    if (!eligible) {
      for (const claim of claims) await mark(claim, "rejected", "I couldn't confirm this issue is eligible for assignment yet. A maintainer may need to finish labeling it; please try /assign again shortly.");
      return;
    }
    let assignmentOwner = (issue.assignees || []).map((assignee) => assignee.login).filter(Boolean)[0] || null;
    const ownerClaim = assignmentOwner ? claims.find((claim) => claim.user.login === assignmentOwner) : null;
    const earliestPendingClaim = claims.find((claim) => !completed.has(String(claim.id)));
    if (assignmentOwner && ownerClaim && earliestPendingClaim &&
        !completed.has(String(ownerClaim.id)) && String(earliestPendingClaim.id) !== String(ownerClaim.id)) {
      // Recover from an older run that assigned a later comment before the
      // durable ledger was introduced. Only replace an owner with a claim comment.
      await removeIssueAssignees(issueNumber, [assignmentOwner]);
      issue = await getIssue(issueNumber);
      assignmentOwner = (issue.assignees || []).map((assignee) => assignee.login).filter(Boolean)[0] || null;
    }
    if (assignmentOwner && ownerClaim && assignmentOwner === ownerClaim.user.login && !completed.has(String(ownerClaim.id))) {
      await mark(ownerClaim, "success", "your claim is verified and this issue is assigned to you.");
    }

    const failures = [];
    for (const claim of claims) {
      if (completed.has(String(claim.id))) continue;
      const login = claim.user.login;
      issue = await getIssue(issueNumber);
      const currentAssignees = (issue.assignees || []).map((assignee) => assignee.login).filter(Boolean);
      if (currentAssignees.length) {
        if (currentAssignees.includes(login)) {
          await mark(claim, "success", "your claim is verified and this issue is assigned to you.");
        } else {
          await mark(claim, "rejected", `this issue is already assigned to @${currentAssignees.join(", @")}.`);
        }
        continue;
      }
      const activeIssues = await listOpenAssignedIssues(login);
      const count = countActiveIssueAssignments(activeIssues, login);
      if (count >= MAX_ACTIVE_ISSUE_ASSIGNMENTS) {
        await mark(claim, "rejected", `you've reached HackRadar's limit of ${MAX_ACTIVE_ISSUE_ASSIGNMENTS} active issue assignments. Close or release an assigned issue before claiming another.`);
        continue;
      }
      try {
        await assignIssue(issueNumber, login);
        logAssignment("api_succeeded", { repository: GITHUB_REPOSITORY, issue_number: issueNumber, username: login, claim_comment_id: String(claim.id) });
        let verifiedIssue;
        try {
          verifiedIssue = await getIssue(issueNumber);
        } catch (error) {
          await removeIssueAssignees(issueNumber, [login]);
          throw new Error(`Could not verify assignment after the API write; removed @${login} as a precaution. ${error.message}`);
        }
        let verifiedAssignees = (verifiedIssue.assignees || []).map((assignee) => assignee.login).filter(Boolean);
        if (!verifiedAssignees.includes(login)) {
          throw new Error(`GitHub accepted the assignment request but issue #${issueNumber} does not list @${login} as an assignee`);
        }
        if (verifiedAssignees.length > 1) {
          const pendingClaims = claims.filter((entry) => !completed.has(String(entry.id)));
          const claimants = new Set(pendingClaims.map((entry) => entry.user.login));
          const unrelated = verifiedAssignees.filter((assignee) => assignee !== login && !claimants.has(assignee));
          if (unrelated.length) {
            await removeIssueAssignees(issueNumber, [login]);
            throw new Error(`Issue #${issueNumber} acquired an unrelated assignee during the claim; preserved @${unrelated.join(", @")} and removed @${login}`);
          }
          const winner = pendingClaims.find((entry) => verifiedAssignees.includes(entry.user.login))?.user.login;
          if (!winner) throw new Error(`Could not select a claimant from the verified assignee state for issue #${issueNumber}`);
          await removeIssueAssignees(issueNumber, verifiedAssignees.filter((assignee) => assignee !== winner));
          verifiedIssue = await getIssue(issueNumber);
          verifiedAssignees = (verifiedIssue.assignees || []).map((assignee) => assignee.login).filter(Boolean);
          if (verifiedAssignees.length !== 1 || verifiedAssignees[0] !== winner) {
            throw new Error(`Concurrent assignment reconciliation did not leave the expected assignee @${winner}; current assignees: ${verifiedAssignees.join(", ") || "none"}`);
          }
        }
        assignmentOwner = verifiedAssignees[0];
        if (!issueLabelNames(verifiedIssue).includes("in progress")) await addIssueLabels(issueNumber, ["in progress"]);
        const winningClaim = claims.find((entry) => entry.user.login === assignmentOwner && !completed.has(String(entry.id))) || claim;
        await mark(winningClaim, "success", "your claim is verified and this issue is assigned to you.");
      } catch (error) {
        await mark(claim, "failed", `I couldn't complete or verify your assignment request. Please retry /assign or ask a maintainer to check the workflow logs. Details: ${error.message}`);
        logAssignment("request_failed", { repository: GITHUB_REPOSITORY, issue_number: issueNumber, username: login, claim_comment_id: String(claim.id), error: error.message });
        failures.push(error);
      }
    }
    if (failures.length) throw new Error(`${failures.length} claim request(s) failed: ${failures.map((error) => error.message).join("; ")}`);
  } catch (error) {
    logAssignment("claim_scan_failed", { repository: GITHUB_REPOSITORY, issue_number: issueNumber, username: eventComment.user.login, error: error.message });
    throw error;
  }
}

export function countActiveIssueAssignments(issues, login) {
  const normalizedLogin = String(login || "").toLowerCase();
  if (!normalizedLogin) {
    return 0;
  }

  return issues.filter((issue) =>
    issue.state === "open" &&
    !issue.pull_request &&
    (issue.assignees || []).some((assignee) => String(assignee.login || "").toLowerCase() === normalizedLogin),
  ).length;
}

export async function listOpenAssignedIssues(login) {
  const issues = await githubPaginate(
    `/repos/${GITHUB_REPOSITORY}/issues?state=open&assignee=${encodeURIComponent(login)}`,
  );
  return issues.filter((issue) => issue.state === "open" && !issue.pull_request);
}

async function hasAssignmentSlot(issueNumber, login) {
  const issues = await listOpenAssignedIssues(login);
  if (countActiveIssueAssignments(issues, login) < MAX_ACTIVE_ISSUE_ASSIGNMENTS) {
    return true;
  }

  await addAssignmentLimitNotice(issueNumber, login, false);
  return false;
}

function assignmentLimitComment(login, removed, unableToVerify = false) {
  const marker = "<!-- hackradar-active-assignment-limit -->";
  const action = unableToVerify && !removed
    ? "The workflow could not remove this assignment; please alert a maintainer."
    : removed
      ? "Your assignment to this issue has been removed."
      : "This issue was not assigned to you.";
  const reason = unableToVerify
    ? `GitHub could not verify your active assignments, so the workflow removed this assignment as a precaution to avoid exceeding HackRadar's limit of ${MAX_ACTIVE_ISSUE_ASSIGNMENTS}.`
    : `You've reached HackRadar's limit of ${MAX_ACTIVE_ISSUE_ASSIGNMENTS} active issue assignments. To keep contributions fair and give everyone an opportunity to participate, you can work on up to ${MAX_ACTIVE_ISSUE_ASSIGNMENTS} open issues at a time.`;
  return `${marker}\nHey @${login}! ${reason} ${action} Once one of your existing assigned issues is closed or you're unassigned from it, you'll be able to claim another issue. Thanks for contributing to HackRadar!`;
}

async function addAssignmentLimitNotice(issueNumber, login, removed) {
  const marker = "<!-- hackradar-active-assignment-limit -->";
  if (!(await commentExists(issueNumber, marker))) {
    await addIssueComment(issueNumber, assignmentLimitComment(login, removed));
  }
}

export async function enforceActiveIssueAssignmentLimit({
  issueNumber,
  login,
  fetchIssue,
  listAssignedIssues,
  removeAssignment,
  addCommentOnce,
}) {
  const failClosed = async (reason, error) => {
    const cleanupFailures = [];
    let removed = false;
    try {
      await removeAssignment(issueNumber, login);
      removed = true;
    } catch (cleanupError) {
      cleanupFailures.push(`assignment removal failed: ${cleanupError.message}`);
    }
    try {
      await addCommentOnce(issueNumber, assignmentLimitComment(login, removed, true));
    } catch (cleanupError) {
      cleanupFailures.push(`notification failed: ${cleanupError.message}`);
    }
    const cleanupMessage = cleanupFailures.length > 0 ? `; ${cleanupFailures.join("; ")}` : "";
    const removalStatus = removed ? "removed" : "could not remove";
    throw new Error(`Could not verify ${reason} for @${login}; ${removalStatus} the triggering assignment as a precaution. ${error.message}${cleanupMessage}`);
  };

  let issue;
  try {
    issue = await fetchIssue(issueNumber);
  } catch (error) {
    await failClosed("the triggering issue", error);
  }

  const currentlyAssigned = issue?.state === "open" &&
    !issue.pull_request &&
    (issue.assignees || []).some((assignee) => String(assignee.login || "").toLowerCase() === login.toLowerCase());
  if (!currentlyAssigned) {
    return { status: "not-active" };
  }

  let count;
  try {
    count = countActiveIssueAssignments(await listAssignedIssues(login), login);
  } catch (error) {
    await failClosed("active assignments", error);
  }

  if (count <= MAX_ACTIVE_ISSUE_ASSIGNMENTS) {
    return { status: "allowed", count };
  }

  await removeAssignment(issueNumber, login);
  await addCommentOnce(issueNumber, assignmentLimitComment(login, true));
  return { status: "removed", count };
}

async function handleIssueAssigned(event) {
  const issue = event.issue;
  const login = event.assignee?.login;
  if (!issue || issue.pull_request || !login) {
    return;
  }

  await enforceActiveIssueAssignmentLimit({
    issueNumber: issue.number,
    login,
    fetchIssue: fetchIssueDetails,
    listAssignedIssues: listOpenAssignedIssues,
    removeAssignment: async (number, assignee) => removeIssueAssignees(number, [assignee]),
    addCommentOnce: async (number, body) => {
      const marker = "<!-- hackradar-active-assignment-limit -->";
      if (!(await commentExists(number, marker))) {
        await addIssueComment(number, body);
      }
    },
  });
}

async function countOpenContributionIssuesByUser(login, config) {
  const issues = await listOpenIssues();
  return issues.filter((issue) => issue.user?.login === login && isContributionIssue(issue, config)).length;
}

async function addContributionLimitNotice(issue, login, count) {
  const marker = "<!-- hackradar-open-issue-limit -->";
  const alreadyCommented = await commentExists(issue.number, marker);

  if (!alreadyCommented) {
    await addIssueComment(
      issue.number,
      `${marker}\n@${login} already has ${count} open contribution issue(s).\n\nHackRadar keeps a 7-issue ownership window so active contributors can move work forward without permanently locking issues.`,
    );
  }

  const labels = new Set((issue.labels || []).map((label) => (label.name || label)));
  const labelsToAdd = [];
  if (!labels.has("blocked")) {
    labelsToAdd.push("blocked");
  }
  if (!labels.has("needs triage")) {
    labelsToAdd.push("needs triage");
  }
  if (labelsToAdd.length > 0) {
    await addIssueLabels(issue.number, labelsToAdd);
  }
}

function issueLooksLikeHackRadarContribution(issue) {
  const labels = (issue.labels || []).map((label) => (label.name || label));
  const normalized = new Set(labels.map((label) => normalizeText(label)));
  const metadata = parseHiddenMetadata(issue.body);

  if (metadata.trackId) {
    return true;
  }

  return [
    "frontend",
    "backend",
    "crawler",
    "data",
    "design",
    "documentation",
    "community",
    "testing",
    "accessibility",
    "bug",
    "enhancement",
    "hackradar fellowship",
  ].some((label) => normalized.has(label));
}

async function fetchIssueDetails(issueNumber) {
  return githubRequest("GET", `/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}`);
}

async function pickPrimaryLinkedIssue(issueNumbers) {
  const qualifyingIssues = [];

  // Deterministic policy: choose the lowest-numbered qualifying issue.
  for (const issueNumber of [...new Set(issueNumbers)].sort((a, b) => a - b)) {
    try {
      const issue = await fetchIssueDetails(issueNumber);

      if (
        issue &&
        !issue.pull_request &&
        issueLooksLikeHackRadarContribution(issue)
      ) {
        qualifyingIssues.push(issue);
      }
    } catch (error) {
      if (error?.status === 404) {
        console.log(`Linked issue #${issueNumber} was not found; skipping it.`);
        continue;
      }
      throw error;
    }
  }

  return qualifyingIssues.sort((a, b) => a.number - b.number)[0] || null;
}

async function sendContributionToBackend(payload) {
  const baseUrl = (process.env.HACKRADAR_BACKEND_URL || "").trim().replace(/\/$/, "");
  const secret = (process.env.HACKRADAR_INTERNAL_SECRET || process.env.INTERNAL_SECRET || "").trim();

  if (!baseUrl || !secret) {
    throw new Error("HACKRADAR_BACKEND_URL and HACKRADAR_INTERNAL_SECRET are required.");
  }

  const response = await fetch(`${baseUrl}/internal/fellowship/contributions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify(payload),
  });

  const responseText = await response.text();
  const parsed = responseText ? safeJsonParse(responseText) : {};

  if (!response.ok) {
    throw new Error(
      `Contribution sync failed for PR #${payload.prNumber}: ${response.status} ${parsed?.error || responseText || response.statusText}`
    );
  }

  if (parsed?.recorded === false && !parsed?.duplicate) {
    throw new Error(
      `Contribution rejected for PR #${payload.prNumber}: ${parsed?.reason || "Unknown backend reason"}`
    );
  }

  if (parsed?.duplicate) {
    console.log(`Contribution already recorded for PR #${payload.prNumber}.`);
    return { success: true, duplicate: true };
  }

  console.log(`Recorded contribution for PR #${payload.prNumber}.`);
  return { success: true, duplicate: false };
}

async function recordOneMergedPullRequest(pr) {
  if (!pr || !pr.merged_at || isBotUser(pr.user)) {
    return;
  }

  const linkedIssueNumbers = extractLinkedIssueNumbers(String(pr.body || ""));
  const primaryIssue = linkedIssueNumbers.length > 0
    ? await pickPrimaryLinkedIssue(linkedIssueNumbers)
    : null;

  const issueLabels = primaryIssue
    ? (primaryIssue.labels || []).map((label) => label.name || label)
    : [];

  await sendContributionToBackend({
    repository: GITHUB_REPOSITORY,
    prNumber: pr.number,
    prUrl: pr.html_url,
    githubUsername: pr.user?.login,
    issueNumber: primaryIssue?.number ?? null,
    linkedIssueNumbers,
    issueLabels,
    issueBody: primaryIssue?.body || "",
    mergedAt: pr.merged_at,
    additions: pr.additions ?? 0,
    deletions: pr.deletions ?? 0,
  });
}

async function handleFellowshipContributionRecord(config, event) {
  await recordOneMergedPullRequest(event.pull_request);
}

async function backfillFellowshipContributions() {
  if (!GITHUB_REPOSITORY) {
    throw new Error("GITHUB_REPOSITORY is required for historical backfill");
  }

  console.log(`Starting merged PR backfill for ${GITHUB_REPOSITORY}...`);

  const closedPullRequests = await githubPaginate(
    `/repos/${GITHUB_REPOSITORY}/pulls?state=closed&sort=created&direction=asc`
  );

  let mergedCount = 0;

  for (const listedPr of closedPullRequests) {
    if (!listedPr.merged_at || isBotUser(listedPr.user)) {
      continue;
    }

    const pr = await githubRequest(
      "GET",
      `/repos/${GITHUB_REPOSITORY}/pulls/${listedPr.number}`
    );

    if (!pr.merged_at) {
      continue;
    }

    await recordOneMergedPullRequest(pr);
    mergedCount += 1;

    console.log(`Backfill processed merged PR #${pr.number}`);
  }

  console.log(`Backfill complete. Processed ${mergedCount} merged human PRs.`);
}

async function handleDuplicateDetection(config, event) {
  const issue = event.issue;
  if (!issue || issue.pull_request || isBotUser(issue.user)) {
    return;
  }

  if (!isContributionIssue(issue, config)) {
    return;
  }

  const marker = "<!-- hackradar-duplicate-suspected -->";
  const alreadyCommented = await commentExists(issue.number, marker);
  const existingIssues = await listOpenIssues();
  const candidate = pickDuplicateCandidate(issue, existingIssues);

  if (!candidate) {
    if (!alreadyCommented && !issue.labels?.some((label) => (label.name || label) === "needs triage")) {
      await addIssueLabels(issue.number, ["needs triage"]);
    }
    return null;
  }

  if (!issue.labels?.some((label) => (label.name || label) === "duplicate")) {
    await addIssueLabels(issue.number, ["duplicate"]);
  }

  if (
    candidate.confidence === "high" &&
    issue.assignees?.length === 1 &&
    issue.assignees[0]?.login === issue.user?.login
  ) {
    await removeIssueAssignees(issue.number, [issue.user.login]);
  }

  if (!alreadyCommented) {
    await addIssueComment(
      issue.number,
      `${marker}\nPossible duplicate - please check #${candidate.issue.number}.\n\nThis is an advisory match, and maintainers will make the final call.`,
    );
  }

  return candidate;
}

async function handlePrLabelInheritance(config, event) {
  const pr = event.pull_request;
  if (!pr || isBotUser(pr.user)) {
    return;
  }
  const target = resolvePullRequestLabelTarget(event, GITHUB_REPOSITORY);

  const body = String(pr.body || "");
  const linkedIssueNumbers = extractLinkedIssueNumbers(body);
  const labels = new Set();
  const linkedIssues = [];

  for (const issueNumber of linkedIssueNumbers) {
    try {
      const issue = await githubRequest("GET", `/repos/${GITHUB_REPOSITORY}/issues/${issueNumber}`);
      linkedIssues.push(issue);
      const issueLabels = (issue.labels || []).map((label) => label.name || label);
      for (const label of buildInheritableLabels(issueLabels, config)) {
        labels.add(label);
      }
      if (parseFellowshipSelection(issue.body)) {
        labels.add(config.canonicalFellowshipLabel);
      }
    } catch (error) {
      console.log(`Could not load linked issue #${issueNumber}: ${error.message}`);
    }
  }

  if (parseFellowshipSelection(body)) {
    labels.add(config.canonicalFellowshipLabel);
  }

  const existing = new Set((pr.labels || []).map((label) => label.name || label));
  const missing = [...labels].filter((label) => !existing.has(label));

  if (missing.length > 0) {
    await githubRequest("POST", `/repos/${target.repository}/issues/${target.issueNumber}/labels`, {
      labels: unique(missing),
    });
  }

  const wocsError = validateWocsEligibility(parseWocsPrSelection(body), linkedIssues, [...existing, ...missing]);
  if (wocsError) throw new Error(wocsError);
}

function pickAssignmentTimestamp(events, assigneeLogin) {
  const assignedEvents = events.filter(
    (event) => event.event === "assigned" && event.assignee?.login === assigneeLogin,
  );
  if (assignedEvents.length === 0) {
    return null;
  }

  return assignedEvents[assignedEvents.length - 1].created_at || null;
}

function pullRequestQualifies(pr, issueNumber, assignmentTimestamp) {
  if (!assignmentTimestamp) {
    return false;
  }

  const createdAt = new Date(pr.created_at).getTime();
  const assignedAt = new Date(assignmentTimestamp).getTime();
  if (Number.isNaN(createdAt) || Number.isNaN(assignedAt)) {
    return false;
  }

  if (createdAt < assignedAt) {
    return false;
  }

  const issueRefs = extractLinkedIssueNumbers(`${pr.title || ""}\n${pr.body || ""}`);
  return issueRefs.includes(issueNumber);
}

async function handleOwnershipExpiry(config) {
  const issues = await listOpenIssues();
  const candidateIssues = issues.filter((issue) => isContributionIssue(issue, config) && (issue.assignees || []).length === 1);
  if (candidateIssues.length === 0) {
    return;
  }

  const recentPullRequests = await listRecentPullRequests(4);

  for (const issue of candidateIssues) {
    const assignee = issue.assignees[0]?.login;
    if (!assignee) {
      continue;
    }

    const events = await listIssueEvents(issue.number);
    const assignmentTimestamp = pickAssignmentTimestamp(events, assignee);
    if (!assignmentTimestamp) {
      continue;
    }

    const deadline = new Date(new Date(assignmentTimestamp).getTime() + 72 * 60 * 60 * 1000);
    const now = new Date();
    if (now < deadline) {
      continue;
    }

    const qualifiedPr = recentPullRequests.find((pr) => pullRequestQualifies(pr, issue.number, assignmentTimestamp));
    if (qualifiedPr) {
      continue;
    }

    const marker = "<!-- hackradar-ownership-expired -->";
    const alreadyCommented = await commentExists(issue.number, marker);
    if (!alreadyCommented) {
      await addIssueComment(
        issue.number,
        `${marker}\nThe 72-hour ownership window for this issue has expired, so the assignment has been cleared.\n\nThe issue is still open and available for another contributor.`,
      );
    }

    await removeIssueAssignees(issue.number, [assignee]);
    if (!issue.labels?.some((label) => (label.name || label) === "needs triage")) {
      await addIssueLabels(issue.number, ["needs triage"]);
    }
  }
}

async function main() {
  const command = process.argv[2];
  const config = await loadContributorConfig();
  const event = command === "backfill-fellowship" ? null : await readEvent();

  switch (command) {
    case "ensure-labels":
      await ensureLabels(config);
      break;
    case "issue-opened": {
      await ensureLabels(config);
      const duplicateCandidate = await handleDuplicateDetection(config, event);
      await handleIssueOpened(config, event, { skipAssignment: Boolean(duplicateCandidate) });
      break;
    }
    case "issue-claimed":
      await handleIssueClaim(config, event);
      break;
    case "issue-assigned":
      await handleIssueAssigned(event);
      break;
    case "pr-labels":
      await ensureLabels(config);
      await handlePrLabelInheritance(config, event);
      break;
    case "record-fellowship":
      await handleFellowshipContributionRecord(config, event);
      break;
    case "backfill-fellowship":
      await backfillFellowshipContributions();
      break;
    case "expire-ownership":
      await ensureLabels(config);
      await handleOwnershipExpiry(config);
      break;
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

async function readEvent() {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) {
    throw new Error("GITHUB_EVENT_PATH is required");
  }

  const raw = await readFile(eventPath, "utf8");
  return JSON.parse(raw);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}
