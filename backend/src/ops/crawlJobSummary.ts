export type CrawlResultSummary = {
  success: number;
  failed: number;
  skipped: number;
  totalSources: number;
  status: 'failed' | 'skipped' | 'succeeded';
};

export function summarizeCrawlResults(
  results: Array<{ success: boolean; skipped?: boolean }>,
): CrawlResultSummary {
  const success = results.filter((result) => result.success).length;
  const skipped = results.filter((result) => result.skipped === true).length;
  const failed = results.filter((result) => !result.success && result.skipped !== true).length;

  return {
    success,
    failed,
    skipped,
    totalSources: results.length,
    status: failed > 0 ? 'failed' : skipped > 0 && success === 0 ? 'skipped' : 'succeeded',
  };
}
