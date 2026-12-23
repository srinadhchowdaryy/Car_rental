import jwt from 'jsonwebtoken';
import { query } from './db.js';

const COOKIE_NAME = 'crms_session';
const SESSION_DURATION = '8h';
const VALID_ROLES = new Set(['owner_admin', 'staff', 'customer']);

export function createSessionToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required');
  }

  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: SESSION_DURATION, issuer: 'car-rental-management' },
  );
}

export function setSessionCookie(response, token) {
  response.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(response) {
  response.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax', path: '/' });
}

export async function requireAuth(request, response, next) {
  const token = request.cookies?.[COOKIE_NAME]
    ?? request.headers.authorization?.replace(/^Bearer\s+/i, '');

  if (!token || !process.env.JWT_SECRET) {
    return response.status(401).json({ error: 'Authentication required' });
  }

  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET, {
      issuer: 'car-rental-management',
    });
    if (typeof claims === 'string') {
      return response.status(401).json({ error: 'Invalid session' });
    }
    const result = await query(
      'SELECT id, email, role, is_active, phone, mileage_alert_consent FROM users WHERE id = $1',
      [claims.sub],
    );
    const user = result.rows[0];
    if (!user?.is_active || !VALID_ROLES.has(user.role)) {
      clearSessionCookie(response);
      return response.status(401).json({ error: 'Session is no longer active' });
    }
    request.user = {
      id: user.id, email: user.email, role: user.role,
      phone: user.phone, mileage_alert_consent: user.mileage_alert_consent,
    };
    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      clearSessionCookie(response);
      return response.status(401).json({ error: 'Invalid or expired session' });
    }
    return next(error);
  }
}

export function requireRoles(...roles) {
  const allowedRoles = new Set(roles);
  return (request, response, next) => {
    if (!request.user || !allowedRoles.has(request.user.role)) {
      return response.status(403).json({ error: 'You do not have permission to access this resource' });
    }
    return next();
  };
}