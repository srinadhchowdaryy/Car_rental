import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from './db.js';
import { asyncRoute } from './http.js';
import { requireAuth, requireRoles } from './auth.js';

const router = Router();
const carSchema = z.object({
  registration_number: z.string().trim().min(2).max(24),
  brand: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  year: z.coerce.number().int().min(1950).max(2100),
  vehicle_type: z.string().trim().min(1).max(40),
  seats: z.coerce.number().int().min(1).max(60),
  fuel_type: z.string().trim().min(1).max(30),
  transmission: z.string().trim().min(1).max(30),
  photo_url: z.string().url().nullable().optional(),
  traccar_device_id: z.coerce.number().int().positive().nullable().optional(),
  condition_status: z.enum(['good', 'fair', 'needs_repair']).default('good'),
  condition_notes: z.string().trim().max(1000).nullable().optional(),
  odometer_km: z.coerce.number().int().min(0).default(0),
  insurance_due_date: z.string().date().nullable().optional(),
  service_due_date: z.string().date().nullable().optional(),
  daily_rate_without_driver: z.coerce.number().min(0),
  daily_rate_with_driver: z.coerce.number().min(0),
});

router.get('/', asyncRoute(async (request, response) => {
  const { search, type, seats, fuel, max_price: maxPrice, with_driver: withDriver, start_at: startAt, end_at: endAt } = request.query;
  if ((startAt && !endAt) || (!startAt && endAt) || (startAt && new Date(endAt) <= new Date(startAt))) {
    return response.status(400).json({ error: 'Provide a valid start_at and end_at date range' });
  }
  const clauses = ["c.status NOT IN ('retired', 'maintenance', 'on_trip')"];
  const values = [];
  const add = (value) => { values.push(value); return `$${values.length}`; };
  if (search) {
    const term = add(`%${String(search).slice(0, 100)}%`);
    clauses.push(`(c.brand ILIKE ${term} OR c.model ILIKE ${term} OR c.registration_number ILIKE ${term})`);
  }
  if (type) clauses.push(`c.vehicle_type = ${add(String(type))}`);
  if (seats) clauses.push(`c.seats >= ${add(Number(seats))}`);
  if (fuel) clauses.push(`c.fuel_type = ${add(String(fuel))}`);
  const rateColumn = withDriver === 'true' ? 'daily_rate_with_driver' : 'daily_rate_without_driver';
  if (maxPrice) clauses.push(`c.${rateColumn} <= ${add(Number(maxPrice))}`);
  if (startAt && endAt) {
    const start = add(new Date(String(startAt)).toISOString());
    const end = add(new Date(String(endAt)).toISOString());
    clauses.push(`NOT EXISTS (
      SELECT 1 FROM bookings b WHERE b.car_id = c.id
      AND b.status IN ('requested', 'confirmed', 'picked_up')
      AND b.rental_period && tstzrange(${start}::timestamptz, ${end}::timestamptz, '[)')
    )`);
  }
  const result = await query(
    `SELECT c.*,
       CASE
         WHEN c.status IN ('maintenance', 'retired') THEN c.status
         WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.car_id = c.id AND b.status = 'picked_up'
           AND b.rental_period @> now()) THEN 'on_trip'
         WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.car_id = c.id
           AND b.status IN ('requested', 'confirmed') AND b.rental_period @> now()) THEN 'booked'
         ELSE 'available'
       END AS status
     FROM cars c WHERE ${clauses.join(' AND ')} ORDER BY c.brand, c.model LIMIT 100`,
    values,
  );
  return response.json({ cars: result.rows });
}));

router.get('/management', requireAuth, requireRoles('owner_admin', 'staff'), asyncRoute(async (_request, response) => {
  const result = await query(
    `SELECT c.*,
       CASE
         WHEN c.status = 'maintenance' THEN 'maintenance'
         WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.car_id = c.id AND b.status = 'picked_up'
           AND b.rental_period @> now()) THEN 'on_trip'
         WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.car_id = c.id
           AND b.status IN ('requested', 'confirmed') AND b.rental_period @> now()) THEN 'booked'
         ELSE 'available'
       END AS status
     FROM cars c WHERE c.status <> 'retired' ORDER BY c.brand, c.model`,
  );
  return response.json({ cars: result.rows });
}));

router.patch('/:id/operational-status', requireAuth, requireRoles('owner_admin'), asyncRoute(async (request, response) => {
  const parsed = z.object({ status: z.enum(['available', 'maintenance']) }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: 'status must be available or maintenance' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const car = await client.query('SELECT id FROM cars WHERE id = $1 AND status <> $2 FOR UPDATE', [request.params.id, 'retired']);
    if (!car.rows[0]) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'Car not found' });
    }
    if (parsed.data.status === 'maintenance') {
      const activeBooking = await client.query(
        `SELECT 1 FROM bookings WHERE car_id = $1
         AND status IN ('requested', 'confirmed', 'picked_up') LIMIT 1`,
        [request.params.id],
      );
      if (activeBooking.rowCount) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'A car with an active rental cannot be moved to maintenance' });
      }
    }
    const result = await client.query(
      'UPDATE cars SET status = $1, updated_at = now() WHERE id = $2 RETURNING id, status',
      [parsed.data.status, request.params.id],
    );
    await client.query('COMMIT');
    return response.json({ car: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}));

router.get('/:id', asyncRoute(async (request, response) => {
  const result = await query('SELECT * FROM cars WHERE id = $1 AND status <> $2', [request.params.id, 'retired']);
  if (!result.rows[0]) return response.status(404).json({ error: 'Car not found' });
  return response.json({ car: result.rows[0] });
}));

router.post('/', requireAuth, requireRoles('owner_admin'), asyncRoute(async (request, response) => {
  const parsed = carSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0].message });
  const car = parsed.data;
  const columns = Object.keys(car);
  const values = Object.values(car);
  const placeholders = values.map((_, index) => `$${index + 1}`);
  const result = await query(
    `INSERT INTO cars (${columns.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
    values,
  );
  return response.status(201).json({ car: result.rows[0] });
}));

router.patch('/:id', requireAuth, requireRoles('owner_admin'), asyncRoute(async (request, response) => {
  const parsed = carSchema.partial().safeParse(request.body);
  if (!parsed.success || Object.keys(request.body).length === 0) {
    return response.status(400).json({ error: parsed.success ? 'Provide at least one field' : parsed.error.issues[0].message });
  }
  const columns = Object.keys(parsed.data);
  const values = Object.values(parsed.data);
  const assignments = columns.map((column, index) => `${column} = $${index + 1}`);
  if (columns.includes('condition_status') || columns.includes('condition_notes')) assignments.push('condition_checked_at = now()');
  values.push(request.params.id);
  const result = await query(
    `UPDATE cars SET ${assignments.join(', ')}, updated_at = now() WHERE id = $${values.length} AND status <> 'retired' RETURNING *`,
    values,
  );
  if (!result.rows[0]) return response.status(404).json({ error: 'Car not found' });
  return response.json({ car: result.rows[0] });
}));

router.delete('/:id', requireAuth, requireRoles('owner_admin'), asyncRoute(async (request, response) => {
  const result = await query(
    "UPDATE cars SET status = 'retired', updated_at = now() WHERE id = $1 AND status <> 'retired' RETURNING id",
    [request.params.id],
  );
  if (!result.rows[0]) return response.status(404).json({ error: 'Car not found' });
  return response.status(204).end();
}));

export default router;