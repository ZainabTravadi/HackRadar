import 'dotenv/config';
import { closeDatabasePool } from '../db';
import { runDeadlineAlertBatch } from '../services/deadlineAlerts';

async function main(): Promise<void> {
  const result = await runDeadlineAlertBatch();
  console.info(JSON.stringify({ event: 'deadline_alert_batch_completed', ...result }));
  if (result.failed > 0) process.exitCode = 1;
}
void main().catch(async () => {
  console.error(JSON.stringify({ event: 'deadline_alert_batch_failed' }));
  process.exitCode = 1;
}).finally(async () => { await closeDatabasePool(); });
