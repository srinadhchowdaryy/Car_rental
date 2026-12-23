import { Router } from 'express';
import { z } from 'zod';
import { query } from './db.js';
import { asyncRoute } from './http.js';
import { requireAuth, requireRoles } from './auth.js';

const router = Router();
router.use(requireAuth, requireRoles('owner_admin'));

router.get('/', asyncRoute(async (_request, response) => {
  const result = await query(
    `SELECT u.id, u.email, u.phone, u.mileage_alert_consent, u.is_active, u.created_at,
       count(b.id)::int AS booking_count,
       count(b.id) FILTER (WHERE b.status IN ('requested', 'confirmed', 'picked_up'))::int AS active_booking_count,
       max(b.created_at) AS last_booking_at
     FROM users u
     LEFT JOIN bookings b ON b.customer_id = u.id
     WHERE u.role = 'customer'
     GROUP BY u.id
     ORDER BY u.created_at DESC`,
  );
  return response.json({ accounts: result.rows });
}));

router.patch('/:id/access', asyncRoute(async (request, response) => {
  const parsed = z.object({ is_active: z.boolean() }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: 'is_active must be true or false' });
  const result = await query(
    `UPDATE users SET is_active = $1, updated_at = now()
     WHERE id = $2 AND role = 'customer'
     RETURNING id, email, is_active`,
    [parsed.data.is_active, request.params.id],
  );
  if (!result.rows[0]) return response.status(404).json({ error: 'Customer account not found' });
  return response.json({ account: result.rows[0] });
}));

export default router;
