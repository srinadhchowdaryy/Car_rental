import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from './db.js';
import { asyncRoute } from './http.js';
import { calculatePrice } from './pricing.js';
import { requireAuth, requireRoles } from './auth.js';

const router = Router();
const bookingSchema = z.object({
  car_id: z.string().uuid(),
  start_at: z.string().datetime({ offset: true }),
  end_at: z.string().datetime({ offset: true }),
  pickup_location: z.string().trim().min(2).max(200),
  dropoff_location: z.string().trim().min(2).max(200),
  driver_preference: z.enum(['with_driver', 'self_drive']),
  stated_reason: z.string().trim().max(1000).optional(),
  passenger_count: z.coerce.number().int().min(1).max(60),
  licence_name: z.string().trim().min(2).max(120).optional(),
  licence_number: z.string().trim().min(4).max(80).optional(),
  licence_expiry: z.string().date().optional(),
  customer_phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/).optional(),
  mileage_alert_consent: z.boolean().default(false),
});

router.get('/', requireAuth, asyncRoute(async (request, response) => {
  const isCustomer = request.user.role === 'customer';
  const result = await query(
    `SELECT b.*, c.registration_number, c.brand, c.model, e.full_name AS driver_name,
       u.email AS customer_email, u.phone AS customer_phone
     FROM bookings b JOIN cars c ON c.id = b.car_id
     JOIN users u ON u.id = b.customer_id
     LEFT JOIN employees e ON e.id = b.driver_employee_id
     WHERE ($1::boolean = false OR b.customer_id = $2)
     ORDER BY b.created_at DESC LIMIT 200`,
    [isCustomer, request.user.id],
  );
  return response.json({ bookings: result.rows });
}));

router.post('/', requireAuth, requireRoles('customer'), asyncRoute(async (request, response) => {
  const parsed = bookingSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0].message });
  const booking = parsed.data;
  if (new Date(booking.end_at) <= new Date(booking.start_at)) {
    return response.status(400).json({ error: 'Drop-off must be after pickup' });
  }
  if (booking.driver_preference === 'self_drive' && !(booking.licence_name && booking.licence_number && booking.licence_expiry)) {
    return response.status(400).json({ error: 'Self-drive bookings require licence name, number, and expiry date' });
  }
  if (booking.mileage_alert_consent && !booking.customer_phone) {
    return response.status(400).json({ error: 'A phone number is required to receive mileage alert calls' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const carResult = await client.query('SELECT * FROM cars WHERE id = $1 FOR UPDATE', [booking.car_id]);
    const car = carResult.rows[0];
    if (!car || ['retired', 'maintenance', 'on_trip'].includes(car.status)) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'This car is not available for bookings' });
    }

    let driverEmployeeId = null;
    if (booking.driver_preference === 'with_driver') {
      const driverResult = await client.query(
        `SELECT e.id FROM employees e
         WHERE e.is_active AND e.is_available AND e.job_title ILIKE '%driver%'
         AND (e.licence_expiry IS NULL OR e.licence_expiry >= $1::date)
         AND NOT EXISTS (
           SELECT 1 FROM bookings b WHERE b.driver_employee_id = e.id
           AND b.status IN ('requested', 'confirmed', 'picked_up')
           AND b.rental_period && tstzrange($1::timestamptz, $2::timestamptz, '[)')
         )
         ORDER BY e.id FOR UPDATE SKIP LOCKED LIMIT 1`,
        [booking.start_at, booking.end_at],
      );
      driverEmployeeId = driverResult.rows[0]?.id ?? null;
      if (!driverEmployeeId) {
        await client.query('ROLLBACK');
        return response.status(409).json({ error: 'No driver is available for those dates' });
      }
    }

    const driverFeePerDay = booking.driver_preference === 'with_driver'
      ? Number(car.daily_rate_with_driver) - Number(car.daily_rate_without_driver)
      : 0;
    const price = calculatePrice({
      dailyRate: car.daily_rate_without_driver,
      driverFeePerDay,
      startAt: booking.start_at,
      endAt: booking.end_at,
    });
    const result = await client.query(
      `INSERT INTO bookings (
         customer_id, car_id, driver_employee_id, start_at, end_at,
         pickup_location, dropoff_location, driver_preference, stated_reason,
         passenger_count, daily_rate_snapshot, rental_subtotal, driver_fee,
         tax_amount, deposit_amount, total_due, licence_name, licence_number, licence_expiry
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19
       ) RETURNING *`,
      [
        request.user.id, booking.car_id, driverEmployeeId, booking.start_at, booking.end_at,
        booking.pickup_location, booking.dropoff_location, booking.driver_preference,
        booking.stated_reason ?? null, booking.passenger_count, price.dailyRate,
        price.rentalSubtotal, price.driverFee, price.taxAmount, price.depositAmount, price.totalDue,
        booking.licence_name ?? null, booking.licence_number ?? null, booking.licence_expiry ?? null,
      ],
    );
    await client.query(
      `INSERT INTO booking_status_history (booking_id, to_status, changed_by)
       VALUES ($1, 'requested', $2)`,
      [result.rows[0].id, request.user.id],
    );
    await client.query(
      `UPDATE users SET phone = COALESCE($1, phone), mileage_alert_consent = $2, updated_at = now()
       WHERE id = $3`,
      [booking.customer_phone ?? null, booking.mileage_alert_consent, request.user.id],
    );
    await client.query('COMMIT');
    return response.status(201).json({ booking: result.rows[0], price });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

router.patch('/:id/licence', requireAuth, requireRoles('owner_admin', 'staff'), asyncRoute(async (request, response) => {
  const parsed = z.object({ verified: z.boolean() }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: 'verified must be true or false' });
  const result = await query(
    `UPDATE bookings SET licence_verified_by = $1,
       licence_verified_at = CASE WHEN $2 THEN now() ELSE NULL END,
       updated_at = now()
     WHERE id = $3 AND driver_preference = 'self_drive' AND licence_number IS NOT NULL
     RETURNING id, licence_verified_at`,
    [parsed.data.verified ? request.user.id : null, parsed.data.verified, request.params.id],
  );
  if (!result.rows[0]) return response.status(404).json({ error: 'Self-drive booking with licence details not found' });
  return response.json({ booking: result.rows[0] });
}));

const transitions = {
  requested: ['confirmed', 'cancelled'],
  confirmed: ['picked_up', 'cancelled'],
  picked_up: ['returned'],
  returned: ['closed'],
  closed: [],
  cancelled: [],
};

router.patch('/:id/status', requireAuth, requireRoles('owner_admin', 'staff'), asyncRoute(async (request, response) => {
  const parsed = z.object({
    status: z.enum(['confirmed', 'picked_up', 'returned', 'closed', 'cancelled']),
    pickup_odometer_km: z.coerce.number().int().min(0).optional(),
    return_odometer_km: z.coerce.number().int().min(0).optional(),
    return_fuel_level: z.coerce.number().int().min(0).max(100).optional(),
    return_damage_notes: z.string().max(2000).optional(),
    late_fee: z.coerce.number().min(0).optional(),
    damage_fee: z.coerce.number().min(0).optional(),
    deposit_refund: z.coerce.number().min(0).optional(),
    note: z.string().max(500).optional(),
  }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0].message });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const currentResult = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [request.params.id]);
    const current = currentResult.rows[0];
    const update = parsed.data;
    if (!current) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'Booking not found' });
    }
    if (!transitions[current.status]?.includes(update.status)) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: `Cannot move a ${current.status} booking to ${update.status}` });
    }
    if (update.status === 'picked_up' && current.driver_preference === 'self_drive' && !current.licence_verified_at) {
      await client.query('ROLLBACK');
      return response.status(409).json({ error: 'Verify the driving licence before pickup' });
    }
    if (update.status === 'picked_up' && update.pickup_odometer_km === undefined) {
      await client.query('ROLLBACK');
      return response.status(400).json({ error: 'Pickup odometer is required' });
    }
    if (update.status === 'returned' && (update.return_odometer_km === undefined
      || update.return_fuel_level === undefined || update.deposit_refund === undefined)) {
      await client.query('ROLLBACK');
      return response.status(400).json({ error: 'Return odometer, fuel level, and deposit refund are required' });
    }
    if (update.status === 'picked_up') {
      const carResult = await client.query('SELECT odometer_km FROM cars WHERE id = $1 FOR UPDATE', [current.car_id]);
      if (update.pickup_odometer_km < Number(carResult.rows[0].odometer_km)) {
        await client.query('ROLLBACK');
        return response.status(400).json({ error: 'Pickup odometer cannot be below the vehicle odometer' });
      }
    }
    if (update.status === 'returned' && update.return_odometer_km < Number(current.pickup_odometer_km)) {
      await client.query('ROLLBACK');
      return response.status(400).json({ error: 'Return odometer cannot be below pickup odometer' });
    }
    const result = await client.query(
      `UPDATE bookings SET status = $1,
         pickup_odometer_km = COALESCE($2, pickup_odometer_km),
         return_odometer_km = COALESCE($3, return_odometer_km),
         return_fuel_level = COALESCE($4, return_fuel_level),
         return_damage_notes = COALESCE($5, return_damage_notes),
         late_fee = COALESCE($6, late_fee), damage_fee = COALESCE($7, damage_fee),
         deposit_refund = COALESCE($8, deposit_refund),
         picked_up_at = CASE WHEN $1 = 'picked_up' THEN now() ELSE picked_up_at END,
         returned_at = CASE WHEN $1 = 'returned' THEN now() ELSE returned_at END,
         updated_at = now()
       WHERE id = $9 RETURNING *`,
      [update.status, update.pickup_odometer_km ?? null, update.return_odometer_km ?? null,
        update.return_fuel_level ?? null, update.return_damage_notes ?? null, update.late_fee ?? null,
        update.damage_fee ?? null, update.deposit_refund ?? null, current.id],
    );
    await client.query(
      `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, note)
       VALUES ($1, $2, $3, $4, $5)`,
      [current.id, current.status, update.status, request.user.id, update.note ?? null],
    );
    if (update.status === 'returned') {
      await client.query(
        'UPDATE cars SET odometer_km = $1, updated_at = now() WHERE id = $2',
        [update.return_odometer_km, current.car_id],
      );
    }
    await client.query('COMMIT');
    return response.json({ booking: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

export default router;