import type { IncomingMessage, ServerResponse } from 'node:http';
import { getPool } from '../db';

type SendJson = (
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  origin?: string | null,
) => void;

const REQUIRED_COLUMNS: Record<string, string[]> = {
  fellowship_contributions: [
    'application_id',
    'issue_number',
    'difficulty',
  ],
  initiative_applications: [
    'privacy_consent_at',
    'privacy_policy_version',
    'initiative_id',
    'retention_hold',
  ],
  initiatives: [
    'id',
    'slug',
    'status',
    'concluded_at',
    'created_at',
    'updated_at',
  ],
};

export function validateRequiredSchema(
  rows: Array<{
    table_name?: unknown;
    column_name?: unknown;
    is_nullable?: unknown;
  }>,
): boolean {
  const columns = new Map<string, string>();

  for (const row of rows) {
    const table = String(row.table_name ?? '');
    const column = String(row.column_name ?? '');
    const nullable = String(row.is_nullable ?? '');

    columns.set(`${table}.${column}`, nullable);
  }

  for (const [table, requiredColumns] of Object.entries(REQUIRED_COLUMNS)) {
    for (const column of requiredColumns) {
      if (!columns.has(`${table}.${column}`)) {
        return false;
      }
    }
  }

  for (const column of [
    'application_id',
    'issue_number',
    'difficulty',
  ]) {
    if (columns.get(`fellowship_contributions.${column}`) !== 'YES') {
      return false;
    }
  }

  return true;
}

export async function handleHealthRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  origin: string | undefined,
  sendJson: SendJson,
): Promise<boolean> {
  if (url.pathname === '/health' && req.method === 'GET') {
    sendJson(
      res,
      200,
      {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      },
      origin,
    );
    return true;
  }

  if (url.pathname === '/health/ready' && req.method === 'GET') {
    try {
      await getPool().query('SELECT 1');

      const schema = await getPool().query(
        `
          SELECT table_name, column_name, is_nullable
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = ANY($1::text[])
        `,
        [Object.keys(REQUIRED_COLUMNS)],
      );

      if (!validateRequiredSchema(schema.rows)) {
        throw new Error('Required database schema is incomplete.');
      }

      sendJson(
        res,
        200,
        {
          status: 'ready',
          database: 'connected',
          timestamp: new Date().toISOString(),
        },
        origin,
      );
    } catch {
      sendJson(
        res,
        503,
        { status: 'not_ready', database: 'unavailable' },
        origin,
      );
    }

    return true;
  }

  return false;
}
