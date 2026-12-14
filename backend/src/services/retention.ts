export const APPLICATION_RETENTION_DAYS = 90;
export const RETENTION_BATCH_SIZE = 100;

export function resolveRetentionMode(
  args: string[],
  deleteEnabled: string | undefined,
  integrationTestsPassed: string | undefined,
  legalApproval: string | undefined,
): boolean {
  const applyRequested = args.includes('--apply');
  if (args.includes('--dry-run') && applyRequested) throw new Error('Choose either --dry-run or --apply.');
  if (applyRequested && (deleteEnabled !== 'true' || integrationTestsPassed !== 'true' || legalApproval !== 'true')) {
    throw new Error('Deletion requires --apply and explicit deletion, integration-test, and legal approval gates.');
  }
  return !applyRequested;
}

export type ApplicationRetentionState = {
  concludedAt: Date | null;
  initiativeStatus: string | null;
  retentionHold: boolean;
};

export function isApplicationExpired(state: ApplicationRetentionState, now: Date): boolean {
  if (state.retentionHold || state.initiativeStatus !== 'concluded' || !state.concludedAt || !Number.isFinite(state.concludedAt.getTime())) return false;
  const expiry = state.concludedAt.getTime() + APPLICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  return expiry <= now.getTime();
}

export type RetentionRunSummary = { examined: number; eligible: number; deleted: number; skipped: number; failed: number; dryRun: boolean };

export async function runApplicationRetention(
  repo: {
    tryLock: () => Promise<boolean>;
    unlock: () => Promise<void>;
    inspect: (limit: number) => Promise<ApplicationRetentionState[]>;
    deleteExpired: (limit: number, now: Date) => Promise<number>;
  },
  options: { now?: Date; dryRun: boolean; retries?: number },
): Promise<RetentionRunSummary> {
  const now = options.now ?? new Date();
  if (!Number.isFinite(now.getTime())) throw new Error('Retention clock must be a valid timestamp.');
  const summary: RetentionRunSummary = { examined: 0, eligible: 0, deleted: 0, skipped: 0, failed: 0, dryRun: options.dryRun };
  if (!(await repo.tryLock())) {
    summary.skipped = 1;
    return summary;
  }
  try {
    const rows = await repo.inspect(RETENTION_BATCH_SIZE);
    summary.examined = rows.length;
    summary.eligible = rows.filter((row) => isApplicationExpired(row, now)).length;
    summary.skipped = rows.length - summary.eligible;
    if (options.dryRun || summary.eligible === 0) return summary;
    const attempts = Math.max(1, Math.min(options.retries ?? 3, 5));
    while (true) {
      let batchDeleted = 0;
      let batchSucceeded = false;
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
          batchDeleted = await repo.deleteExpired(RETENTION_BATCH_SIZE, now);
          batchSucceeded = true;
          break;
        } catch {
          if (attempt === attempts) {
            summary.failed = Math.max(1, summary.eligible - summary.deleted);
            return summary;
          }
          await new Promise((resolve) => setTimeout(resolve, 50 * 2 ** (attempt - 1)));
        }
      }
      if (!batchSucceeded || batchDeleted === 0) break;
      summary.deleted += batchDeleted;
      summary.eligible = Math.max(summary.eligible, summary.deleted);
    }
    return summary;
  } finally {
    await repo.unlock();
  }
}
