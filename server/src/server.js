import './env.js';
import { app } from './app.js';
import { pool } from './db.js';
import { startTrackerPolling } from './tracking.js';

const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Car Rental API listening on port ${port}`);
  startTrackerPolling();
});

async function shutdown() {
  server.close();
  await pool.end();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);