import assert from 'node:assert/strict';

import { getDatabaseSslOptions } from '../src/db';

assert.equal(getDatabaseSslOptions('postgres://localhost:5432/db', { NODE_ENV: 'production' }), false);
assert.deepEqual(getDatabaseSslOptions('postgres://db.example:5432/db', { NODE_ENV: 'production' }), {
  rejectUnauthorized: true,
});
assert.throws(() => getDatabaseSslOptions('postgres://db.example/db', {
  NODE_ENV: 'production', DATABASE_SSL: 'false',
}), /requires TLS/);
assert.throws(() => getDatabaseSslOptions('postgres://db.example/db?sslmode=disable', {
  NODE_ENV: 'production',
}), /requires TLS/);
assert.throws(() => getDatabaseSslOptions('postgres://db.example/db?ssl=no-verify', {
  NODE_ENV: 'production',
}), /requires TLS/);

console.info('PostgreSQL production TLS configuration tests passed.');
