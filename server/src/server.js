import './env.js';
import { app } from './app.js';
import { pool } from './db.js';
import { startTrackerPolling } from './tracking.js';

const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, () => {
  console.log(`Car Rental API listening on http://localhost:${port}`);
  startTrackerPolling();
});

async function shutdown() {
  server.close();
  await pool.end();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);