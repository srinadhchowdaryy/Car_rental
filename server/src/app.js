import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import authRoutes from './auth.routes.js';
import fleetRoutes from './fleet.routes.js';
import bookingRoutes from './bookings.routes.js';
import employeeRoutes from './employees.routes.js';
import expenseRoutes from './expenses.routes.js';
import reportRoutes from './reports.routes.js';
import assistantRoutes from './assistant.routes.js';
import trackingRoutes from './tracking.routes.js';
import accountRoutes from './accounts.routes.js';
import { query } from './db.js';

export const app = express();
const clientDistPath = fileURLToPath(new URL('../../client/dist/', import.meta.url));
const clientIndexPath = fileURLToPath(new URL('../../client/dist/index.html', import.meta.url));

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'https:'],
    },
  },
}));
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', async (_request, response, next) => {
  try {
    await query('SELECT 1');
    return response.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    return next(error);
  }
});
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 }), authRoutes);
app.use('/api/cars', fleetRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/tracking', trackingRoutes);
app.use('/api/accounts', accountRoutes);

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(clientDistPath));
  app.get('*', (request, response, next) => {
    if (request.path.startsWith('/api/')) return next();
    return response.sendFile(clientIndexPath, (error) => {
      if (error) next(error);
    });
  });
}

app.use((error, _request, response, _next) => {
  if (error.code === '28P01'
    || error.message?.includes('client password must be a string')
    || error.message?.includes('password authentication failed')) {
    return response.status(503).json({
      error: 'Database credentials are not configured. Copy .env.example to .env and set the PostgreSQL password in DATABASE_URL.',
    });
  }
  if (error.code === '23P01') {
    return response.status(409).json({ error: 'The car or driver is already booked for part of those dates' });
  }
  if (error.code === '23505') {
    return response.status(409).json({ error: 'A record with that value already exists' });
  }
  if (error.code === '22P02' || error.code === '23503') {
    return response.status(400).json({ error: 'One or more submitted values are invalid' });
  }
  if (error.code === '42P01') {
    return response.status(503).json({
      error: 'The database schema is not initialized. Run the database migration before signing in.',
    });
  }

  const pendingErrors = [error];
  while (pendingErrors.length > 0) {
    const currentError = pendingErrors.pop();
    if (!currentError) continue;
    if (['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'ENOTFOUND', 'ETIMEDOUT'].includes(currentError.code)
      || currentError.code?.startsWith('08')) {
      return response.status(503).json({
        error: 'PostgreSQL is unavailable. Start the database and apply the schema before signing in.',
      });
    }
    if (currentError.cause) pendingErrors.push(currentError.cause);
    if (Array.isArray(currentError.errors)) pendingErrors.push(...currentError.errors);
  }

  console.error(error);
  response.status(500).json({ error: 'An unexpected server error occurred' });
});