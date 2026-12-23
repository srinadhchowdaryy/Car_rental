import './env.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';

try {
  const schemaPath = new URL('./schema.sql', import.meta.url);
  const schema = await readFile(fileURLToPath(schemaPath), 'utf8');
  const trackingMigrationPath = new URL('./migrations/002_live_tracking_alerts.sql', import.meta.url);
  const trackingMigration = await readFile(fileURLToPath(trackingMigrationPath), 'utf8');
  const migrations = [
    ['001_initial_schema', schema],
    ['002_live_tracking_alerts', trackingMigration],
  ];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('car-rental-schema'))");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    for (const [migrationName, migrationSql] of migrations) {
      const existing = await client.query(
        'SELECT 1 FROM schema_migrations WHERE name = $1',
        [migrationName],
      );
      if (existing.rowCount > 0) continue;
      await client.query(migrationSql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [migrationName]);
    }
    await client.query('COMMIT');
    console.log('Database schema is current.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error('Database migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}