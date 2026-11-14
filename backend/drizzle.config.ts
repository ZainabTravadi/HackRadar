import { defineConfig } from 'drizzle-kit';

import 'dotenv/config';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL must be defined before running Drizzle Kit.');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  // Runtime migrations and journal live with the schema under src/db.
  out: './src/db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: databaseUrl,
  },
  strict: true,
  verbose: true,
});
