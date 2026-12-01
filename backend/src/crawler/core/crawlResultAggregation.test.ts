import test from "node:test";
import assert from "node:assert/strict";
import {
  combineCrawlResults,
  classifyCrawlResult,
} from "./crawlResultAggregation";
import type { CrawlResult } from "./types";

const createResult = (overrides: Partial<CrawlResult> = {}): CrawlResult => ({
  source: "devpost",
  pages: 1,
  itemsFound: 2,
  newItems: 1,
  updatedItems: 0,
  duplicates: 1,
  failed: 0,
  durationMs: 100,
  requests: 2,
  averageResponseTimeMs: 50,
  ...overrides,
});

test("combines listing and detail counters without overwriting", () => {
  const result = combineCrawlResults(
    createResult(),
    createResult({ pages: 2, itemsFound: 3, newItems: 2, failed: 1 }),
  );

  assert.equal(result.pages, 3);
  assert.equal(result.itemsFound, 5);
  assert.equal(result.newItems, 3);
  assert.equal(result.failed, 1);
  assert.equal(result.requests, 4);
});

test("combines detail-only results", () => {
  const empty = createResult({
    pages: 0,
    itemsFound: 0,
    newItems: 0,
    updatedItems: 0,
    duplicates: 0,
    requests: 0,
    durationMs: 0,
  });
  const details = createResult({ pages: 2, requests: 3 });

  const result = combineCrawlResults(empty, details);

  assert.equal(result.pages, 2);
  assert.equal(result.itemsFound, 2);
  assert.equal(result.requests, 3);
});

test("classifies combined results with no failures as success", () => {
  const result = combineCrawlResults(createResult(), createResult());
  assert.deepEqual(classifyCrawlResult(result), {
    status: "success",
    success: true,
    failureCount: 0,
  });
});

test("preserves listing-only results", () => {
  const result = createResult();
  assert.equal(classifyCrawlResult(result).status, "success");
});

test("classifies detail failures as partial success when items were found", () => {
  const result = createResult({ failed: 2 });
  assert.deepEqual(classifyCrawlResult(result), {
    status: "partial_success",
    success: false,
    failureCount: 2,
  });
});

test("classifies all-failed crawls as failure", () => {
  const result = createResult({
    itemsFound: 3,
    newItems: 0,
    updatedItems: 0,
    duplicates: 0,
    failed: 3,
  });
  assert.equal(classifyCrawlResult(result).status, "failure");
  assert.equal(classifyCrawlResult(result).success, false);
});

test("preserves full success when no records fail", () => {
  assert.equal(classifyCrawlResult(createResult()).success, true);
});
