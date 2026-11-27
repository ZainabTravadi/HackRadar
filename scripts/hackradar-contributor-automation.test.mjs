import assert from "assert";
import {
  buildCanonicalLabels,
  buildInheritableLabels,
  extractLinkedIssueNumbers,
  inferTrackIdsFromLabels,
  issueSimilarityScore,
  loadContributorConfig,
  normalizeText,
  ownershipWindowExpired,
  parseFellowshipSelection,
  parseHiddenMetadata,
  parseWocsIssueSelection,
  parseWocsPrSelection,
  validateWocsEligibility,
  pickDuplicateCandidate,
} from "./hackradar-contributor-automation.mjs";

const config = await loadContributorConfig();

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

test("normalizes text for matching", () => {
  assert.strictEqual(normalizeText("  HackRadar Fellowship! "), "hackradar fellowship");
});

test("detects track labels from actual labels", () => {
  const trackIds = inferTrackIdsFromLabels(["crawler", "data"], config);
  assert.deepStrictEqual(trackIds, ["crawler-data"]);
});

test("parses hidden metadata", () => {
  const parsed = parseHiddenMetadata("<!-- hackradar-track: frontend --><!-- hackradar-kind: contribution --><!-- hackradar-difficulty-suggested: hard -->");
  assert.strictEqual(parsed.trackId, "frontend");
  assert.strictEqual(parsed.kindId, "contribution");
  assert.strictEqual(parsed.difficultySuggestion, "hard");
});

test("detects fellowship checkbox text", () => {
  assert.strictEqual(
    parseFellowshipSelection("- [x] This contribution is part of the HackRadar Fellowship"),
    true,
  );
  assert.strictEqual(
    parseFellowshipSelection("- [x] This contribution is not part of the HackRadar Fellowship"),
    false,
  );
});

test("extracts linked issue references", () => {
  assert.deepStrictEqual(
    extractLinkedIssueNumbers("Closes #12\nFixes #34\nRelated issue #56"),
    [12, 34],
  );
  assert.deepStrictEqual(extractLinkedIssueNumbers("Related issue #56"), [56]);
});

test("builds canonical labels from a track", () => {
  const issue = {
    number: 1,
    title: "Improve crawler coverage",
    body: "<!-- hackradar-track: crawler-data --><!-- hackradar-kind: contribution -->\n- [x] This contribution is part of the HackRadar Fellowship",
    labels: [],
  };
  assert.deepStrictEqual(buildCanonicalLabels(issue, config).sort(), ["crawler", "data", "hackradar fellowship"]);
});

test("inherits only repository-approved labels", () => {
  const labels = buildInheritableLabels(["crawler", "needs triage", "hackradar fellowship", "duplicate"], config).sort();
  assert.deepStrictEqual(labels, ["crawler", "hackradar fellowship"]);
});

test("recognizes only the exact WOCS form section", () => {
  const heading = "### WOCS 2026 Participation";
  const issue = "This issue is intended for Winter of Code Social (WOCS) 2026.";
  assert.equal(parseWocsIssueSelection(`${heading}\r\n\r\n- [X] ${issue}\r\n\r\n### Confirmations`), true);
  for (const body of [`${heading}\n\n- [ ] ${issue}`, `- [x] ${issue}`, `${heading}\n- [x] unrelated`, `${heading}\n- [x] ${issue} extra`, `\`\`\`\n${heading}\n- [x] ${issue}\n\`\`\`\n${heading}`]) {
    assert.equal(parseWocsIssueSelection(body), false);
  }
  assert.equal(parseWocsPrSelection(`${heading}\n\n- [x] This pull request is intended to count towards Winter of Code Social (WOCS) 2026.\n\nTick this box only if your contribution is intended for WOCS.\n\n## Changes made`), true);
});

test("validates WOCS independently and inherits every maintainer level", () => {
  for (const level of ["level 1", "level 2", "level 3"]) {
    const inherited = buildInheritableLabels(["wocs", level, "hackradar fellowship", "asoc"], config);
    assert.ok(inherited.includes("wocs") && inherited.includes(level) && inherited.includes("hackradar fellowship"));
    assert.equal(validateWocsEligibility(true, [{ labels: ["wocs", level] }], inherited), null);
  }
  assert.equal(validateWocsEligibility(false, [], []), null);
  assert.match(validateWocsEligibility(true, [], []), /maintainer review/);
  assert.match(validateWocsEligibility(true, [{ labels: ["wocs"] }], ["wocs", "level 1"]), /maintainer review/);
  assert.match(validateWocsEligibility(true, [{ labels: ["wocs", "level 1"] }], ["wocs", "level 1", "level 2"]), /exactly one/);
});

test("scores duplicates and prefers close title matches", () => {
  const source = { number: 10, title: "Add frontend search filters", body: "Please add filters", labels: ["frontend"] };
  const candidate = { number: 11, title: "Add frontend search filters", body: "Please add filters", labels: ["frontend"] };
  assert.ok(issueSimilarityScore(source, candidate) > 0.9);
  const picked = pickDuplicateCandidate(source, [candidate]);
  assert.strictEqual(picked?.issue.number, 11);
});

test("expiry calculation uses 72 hours", () => {
  assert.strictEqual(ownershipWindowExpired("2026-08-11T00:00:00.000Z", new Date("2026-08-13T23:59:59.000Z")), false);
  assert.strictEqual(ownershipWindowExpired("2026-08-10T00:00:00.000Z", new Date("2026-08-13T00:00:00.000Z")), true);
});

console.log("All HackRadar contributor automation tests passed");
