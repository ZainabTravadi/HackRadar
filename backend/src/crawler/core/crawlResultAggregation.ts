import type { CrawlResult } from "./types";

export function combineCrawlResults(
  listings: CrawlResult,
  details: CrawlResult,
): CrawlResult {
  const requests = listings.requests + details.requests;

  return {
    ...listings,
    ...details,
    source: listings.source,
    pages: listings.pages + details.pages,
    itemsFound: listings.itemsFound + details.itemsFound,
    newItems: listings.newItems + details.newItems,
    updatedItems: listings.updatedItems + details.updatedItems,
    duplicates: listings.duplicates + details.duplicates,
    failed: listings.failed + details.failed,
    durationMs: listings.durationMs + details.durationMs,
    requests,
    averageResponseTimeMs: requests
      ? (listings.averageResponseTimeMs * listings.requests +
          details.averageResponseTimeMs * details.requests) /
        requests
      : 0,
    accepted: (listings.accepted ?? 0) + (details.accepted ?? 0),
    rejected: (listings.rejected ?? 0) + (details.rejected ?? 0),
    invalidPages: (listings.invalidPages ?? 0) + (details.invalidPages ?? 0),
    parserErrors: (listings.parserErrors ?? 0) + (details.parserErrors ?? 0),
  };
}

export function classifyCrawlResult(result: CrawlResult): {
  status: "success" | "partial_success" | "failure";
  success: boolean;
  failureCount: number;
} {
  const failureCount = Math.max(0, result.failed ?? 0);

  if (failureCount === 0) {
    return { status: "success", success: true, failureCount: 0 };
  }

  if (result.newItems > 0 || result.updatedItems > 0 || result.duplicates > 0) {
    return { status: "partial_success", success: false, failureCount };
  }

  return { status: "failure", success: false, failureCount };
}
