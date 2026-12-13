import { sql } from 'drizzle-orm';

import { db } from '../db';
import { hackathons } from '../db/schema';
import { hackathonStatusSql } from './status';

// Recompute status from the shared lifecycle rule instead of trusting stored values.
// The event end date alone can end an event; there is no start date fallback.
export async function updateStatuses(now = new Date()): Promise<void> {
  const computedStatus = hackathonStatusSql(
    {
      registrationDeadline: hackathons.registrationDeadline,
      submissionDeadline: hackathons.submissionDeadline,
      startDate: hackathons.startDate,
      endDate: hackathons.endDate,
    },
    now,
  );

  await db.execute(sql`
    UPDATE ${hackathons}
    SET status = (${computedStatus})::status_enum
    WHERE status IS DISTINCT FROM (${computedStatus})::status_enum
  `);

  console.info('[Status] Updated hackathon statuses from current lifecycle dates');
}
