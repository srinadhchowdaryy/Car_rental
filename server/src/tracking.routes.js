import { Router } from 'express';
import { query } from './db.js';
import { asyncRoute } from './http.js';
import { requireAuth, requireRoles } from './auth.js';

const router = Router();

router.get('/live', requireAuth, requireRoles('owner_admin', 'staff'), asyncRoute(async (_request, response) => {
  const result = await query(
    `SELECT c.id, c.registration_number, c.brand, c.model,
       c.traccar_device_id,
       latest.fix_time AS last_fix_time,
       latest.latitude, latest.longitude, latest.speed_kph, latest.address,
       usage.distance_km AS distance_last_24_hours_km,
       active.booking_id,
       alert.id AS mileage_alert_id,
       alert.detected_at AS mileage_alert_at,
       alert.call_status AS mileage_alert_call_status
     FROM cars c
     LEFT JOIN LATERAL (
       SELECT fix_time, latitude, longitude, speed_kph, address
       FROM car_positions WHERE car_id = c.id
       ORDER BY fix_time DESC, id DESC LIMIT 1
     ) latest ON true
     LEFT JOIN LATERAL (
       SELECT COALESCE(sum(distance_km), 0)::numeric(10, 2) AS distance_km
       FROM car_positions
      WHERE car_id = c.id AND fix_time >= now() - interval '24 hours' AND fix_time <= now()
     ) usage ON true
     LEFT JOIN LATERAL (
       SELECT id AS booking_id FROM bookings
       WHERE car_id = c.id AND status = 'picked_up'
       ORDER BY picked_up_at DESC LIMIT 1
     ) active ON true
     LEFT JOIN mileage_alerts alert ON alert.booking_id = active.booking_id
     WHERE c.status <> 'retired'
     ORDER BY c.brand, c.model`,
  );
  return response.json({ cars: result.rows.map((car) => ({
    ...car,
    distance_last_24_hours_km: Number(car.distance_last_24_hours_km),
    over_daily_limit: Number(car.distance_last_24_hours_km) > 300,
  })) });
}));

export default router;
