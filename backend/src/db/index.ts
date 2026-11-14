import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import * as schema from './schema';

type DatabaseInstance = ReturnType<typeof drizzle>;

let pool: Pool | null = null;
let dbInstance: DatabaseInstance | null = null;

export function getDatabaseSslOptions(connectionString: string, env = process.env): false | { rejectUnauthorized: true } {
  const databaseUrl = new URL(connectionString);
  const host = databaseUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const localDatabase = ['localhost', '127.0.0.1', '::1'].includes(host);
  if (env.NODE_ENV === 'production' && !localDatabase) {
    const sslMode = databaseUrl.searchParams.get('sslmode')?.toLowerCase();
    const sslOption = databaseUrl.searchParams.get('ssl')?.toLowerCase();
    const verifiedSslModes = new Set(['require', 'verify-ca', 'verify-full']);
    if (
      env.DATABASE_SSL === 'false' ||
      (sslMode && !verifiedSslModes.has(sslMode)) ||
      ['false', '0', 'no-verify'].includes(sslOption || '')
    ) {
      throw new Error('Remote production PostgreSQL requires TLS with certificate verification.');
    }
  }
  const sslDisabled = env.DATABASE_SSL === 'false' || localDatabase;
  return sslDisabled ? false : { rejectUnauthorized: true };
}

function createDatabase(): DatabaseInstance {
  if (dbInstance) {
    return dbInstance;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to initialize the PostgreSQL connection.');
  }

  const sslOptions = getDatabaseSslOptions(connectionString);

  pool = new Pool({
    connectionString,
    ssl: sslOptions,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  dbInstance = drizzle(pool, { schema });
  console.info(JSON.stringify({ event: 'postgres_pool_initialized', tls: sslOptions !== false, maxConnections: 10 }));
  return dbInstance;
}

export function getDatabase(): DatabaseInstance {
  return createDatabase();
}

export function getPool(): Pool {
  createDatabase();

  if (!pool) {
    throw new Error('PostgreSQL pool failed to initialize.');
  }

  return pool;
}

export async function closeDatabasePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    dbInstance = null;
  }
}

const dbProxy = new Proxy({} as DatabaseInstance, {
  get(_target, property, receiver) {
    const database = createDatabase();
    const value = Reflect.get(database as object, property, receiver);
    return typeof value === 'function' ? value.bind(database) : value;
  },
  set(_target, property, value, receiver) {
    const database = createDatabase();
    return Reflect.set(database as object, property, value, receiver);
  },
  has(_target, property) {
    const database = createDatabase();
    return property in database;
  },
  ownKeys() {
    const database = createDatabase();
    return Reflect.ownKeys(database as object);
  },
  getOwnPropertyDescriptor(_target, property) {
    const database = createDatabase();
    return Object.getOwnPropertyDescriptor(database as object, property);
  },
}) as DatabaseInstance;

export const db = dbProxy;

export type Database = DatabaseInstance;
