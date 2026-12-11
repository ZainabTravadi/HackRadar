import assert from 'node:assert/strict';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Hackathon } from '../../src/db/schema';
import { computeHackathonStatus } from '../../src/pipeline/status';
import { sortHackathons } from '../../src/utils/hackathonSorting';

export function mockListQuery(rows: Hackathon[], query: { sql: string; params: unknown[] }, orders: Parameters<PgDialect['sqlToQuery']>[0][]) {
  assert.match(query.sql, /least\(/i);
  assert.match(query.sql, /case/i);
  const dialect = new PgDialect();
  const order = dialect.sqlToQuery(orders[0]).sql;
  assert.match(dialect.sqlToQuery(orders[1]).sql, /"slug" asc/);
  const sort = order.includes('updated_at') ? 'newest' : order.includes('lower(') ? (order.includes(' desc') ? 'name-desc' : 'name-asc') : order.includes(' desc') ? 'deadline-latest' : 'closing';
  const requested = query.params.find(p => ['open', 'ended', 'upcoming', 'closing_soon'].includes(String(p)));
  const mode = query.params.find(p => ['online', 'hybrid', 'in_person', 'unknown'].includes(String(p)));
  const search = query.params.find(p => typeof p === 'string' && p.startsWith('%'));
  let limit: number | undefined;
  let offset = 0;
  const builder = {
    $dynamic: () => builder,
    limit: (n: number) => { limit = n; return builder; },
    offset: (n: number) => { offset = n; return builder; },
    then: (resolve: (items: Hackathon[]) => void) => {
      const filtered = rows.filter(row => {
        const status = computeHackathonStatus({ registrationDeadline: row.registrationDeadline, submissionDeadline: row.submissionDeadline, startDate: row.startDate, eventEndDate: row.endDate });
        return (requested ? status === requested : status !== 'ended') && (!mode || row.mode === mode) &&
          (!search || row.title.toLowerCase().includes(String(search).slice(1, -1).toLowerCase()));
      });
      resolve(sortHackathons(filtered, sort).slice(offset, limit === undefined ? undefined : offset + limit));
    },
  };
  return builder;
}
