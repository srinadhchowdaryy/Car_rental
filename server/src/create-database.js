import './env.js';
import pg from 'pg';

const { Client } = pg;

async function createDatabase() {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL in .env first');
  const connectionUrl = new URL(process.env.DATABASE_URL);
  const databaseName = decodeURIComponent(connectionUrl.pathname.replace(/^\//, ''));
  if (!/^[a-zA-Z0-9_]+$/.test(databaseName)) throw new Error('Database name must contain only letters, numbers, and underscores');
  connectionUrl.pathname = '/postgres';

  const client = new Client({ connectionString: connectionUrl.toString() });
  try {
    await client.connect();
    const result = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [databaseName]);
    if (result.rowCount) {
      console.log(`Database ${databaseName} already exists.`);
      return;
    }
    await client.query(`CREATE DATABASE "${databaseName}"`);
    console.log(`Created database ${databaseName}.`);
  } finally {
    await client.end();
  }
}

try {
  await createDatabase();
} catch (error) {
  console.error('Database creation failed:', error.message);
  process.exitCode = 1;
}