import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from './db.js';
import {
  clearSessionCookie,
  createSessionToken,
  requireAuth,
  setSessionCookie,
} from './auth.js';

const router = Router();
const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});
const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(12).max(128),
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/).optional(),
  mileage_alert_consent: z.boolean().default(false),
}).refine((account) => !account.mileage_alert_consent || Boolean(account.phone), {
  message: 'A phone number is required to receive mileage alert calls',
});

router.post('/register', async (request, response, next) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: 'Use a valid email and a password of at least 12 characters' });
  }
  try {
    const email = parsed.data.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const result = await query(
      `INSERT INTO users (email, password_hash, role, phone, mileage_alert_consent)
       VALUES ($1, $2, 'customer', $3, $4) RETURNING id, email, role, phone, mileage_alert_consent`,
      [email, passwordHash, parsed.data.phone ?? null, parsed.data.mileage_alert_consent],
    );
    const user = result.rows[0];
    setSessionCookie(response, createSessionToken(user));
    return response.status(201).json({ user: {
      id: user.id, email: user.email, role: user.role,
      phone: user.phone, mileage_alert_consent: user.mileage_alert_consent,
    } });
  } catch (error) {
    return next(error);
  }
});

router.post('/login', async (request, response, next) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: 'Enter a valid email and password' });
  }

  try {
    const email = parsed.data.email.trim().toLowerCase();
    const result = await query(
      `SELECT id, email, password_hash, role, is_active, phone, mileage_alert_consent
       FROM users WHERE lower(email) = $1`,
      [email],
    );
    const user = result.rows[0];
    const passwordMatches = user && await bcrypt.compare(parsed.data.password, user.password_hash);

    if (!passwordMatches || !user.is_active) {
      return response.status(401).json({ error: 'Email or password is incorrect' });
    }

    const token = createSessionToken(user);
    setSessionCookie(response, token);
    return response.json({
      user: {
        id: user.id, email: user.email, role: user.role,
        phone: user.phone, mileage_alert_consent: user.mileage_alert_consent,
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/me', requireAuth, (request, response) => {
  return response.json({ user: request.user });
});

router.post('/logout', (_request, response) => {
  clearSessionCookie(response);
  return response.status(204).end();
});

export default router;