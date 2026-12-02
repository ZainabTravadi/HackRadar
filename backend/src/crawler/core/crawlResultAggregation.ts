import type { CrawlResult } from "./types";

type AggregatedResult = CrawlResult & { successfulStage?: boolean };

function count(value: number | undefined): number {
  if (value === undefined) return 0;
  if (!Number.isFinite(value) || value < 0) throw new Error('Invalid crawl counter');
  return value;
}

function stageSucceeded(result: CrawlResult): boolean {
  return count(result.failed) === 0 && (count(result.pages) > 0 || count(result.requests) > 0 || count(result.itemsFound) > 0);
}

export function combineCrawlResults(
  listings: CrawlResult,
  details: CrawlResult,
): AggregatedResult {
  if (listings.failed === undefined || details.failed === undefined) throw new Error('Missing crawl failure count');
  const requests = count(listings.requests) + count(details.requests);

  return {
    ...listings,
    ...details,
    source: listings.source,
    pages: count(listings.pages) + count(details.pages),
    itemsFound: count(listings.itemsFound) + count(details.itemsFound),
    newItems: count(listings.newItems) + count(details.newItems),
    updatedItems: count(listings.updatedItems) + count(details.updatedItems),
    duplicates: count(listings.duplicates) + count(details.duplicates),
    failed: count(listings.failed) + count(details.failed),
    durationMs: count(listings.durationMs) + count(details.durationMs),
    requests,
    averageResponseTimeMs: requests
      ? (count(listings.averageResponseTimeMs) * count(listings.requests) +
          count(details.averageResponseTimeMs) * count(details.requests)) /
        requests
      : 0,
    accepted: count(listings.accepted) + count(details.accepted),
    rejected: count(listings.rejected) + count(details.rejected),
    invalidPages: count(listings.invalidPages) + count(details.invalidPages),
    parserErrors: count(listings.parserErrors) + count(details.parserErrors),
    successfulStage: (listings as AggregatedResult).successfulStage || (details as AggregatedResult).successfulStage || stageSucceeded(listings) || stageSucceeded(details),
  };
}

export function classifyCrawlResult(result: AggregatedResult): {
  status: "success" | "partial_success" | "failure";
  success: boolean;
  failureCount: number;
} {
  if (!result || result.failed === undefined) throw new Error('Missing crawl failure count');
  const failureCount = count(result.failed);

  if (failureCount === 0) {
    return { status: "success", success: true, failureCount: 0 };
  }

  // A successful stage with no records is still useful work; a no-op stage is not.
  if (result.successfulStage || count(result.newItems) > 0 || count(result.updatedItems) > 0 || count(result.duplicates) > 0 || count(result.accepted) > 0) {
    return { status: "partial_success", success: false, failureCount };
  }

  return { status: "failure", success: false, failureCount };
}
