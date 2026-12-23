import { Router } from 'express';
import { z } from 'zod';
import { query } from './db.js';
import { asyncRoute } from './http.js';
import { calculateProfit } from './profit.js';
import { requireAuth, requireRoles } from './auth.js';

const router = Router();
router.use(requireAuth, requireRoles('owner_admin'));

function parsePeriod(request, response, next) {
  const parsed = z.object({ from: z.string().date(), to: z.string().date() }).safeParse(request.query);
  if (!parsed.success || parsed.data.to < parsed.data.from) {
    response.status(400).json({ error: 'Provide a valid from and to date range' });
    return;
  }
  request.reportPeriod = parsed.data;
  return next();
}

const moneyRow = (row) => ({
  rentalIncome: Number(row.rental_income),
  driverIncome: Number(row.driver_income),
  lateFees: Number(row.late_fees),
  damageFees: Number(row.damage_fees),
  expenses: Number(row.expenses),
});

router.get('/summary', parsePeriod, asyncRoute(async (request, response) => {
  const { from, to } = request.reportPeriod;
  const [totals, fleet, today] = await Promise.all([
    query(
      `SELECT
         (SELECT COALESCE(sum(rental_subtotal), 0) FROM bookings
          WHERE status IN ('returned', 'closed') AND returned_at::date BETWEEN $1 AND $2) AS rental_income,
         (SELECT COALESCE(sum(driver_fee), 0) FROM bookings
          WHERE status IN ('returned', 'closed') AND returned_at::date BETWEEN $1 AND $2) AS driver_income,
         (SELECT COALESCE(sum(late_fee), 0) FROM bookings
          WHERE status IN ('returned', 'closed') AND returned_at::date BETWEEN $1 AND $2) AS late_fees,
         (SELECT COALESCE(sum(damage_fee), 0) FROM bookings
          WHERE status IN ('returned', 'closed') AND returned_at::date BETWEEN $1 AND $2) AS damage_fees,
         (SELECT COALESCE(sum(amount), 0) FROM expenses WHERE expense_date BETWEEN $1 AND $2) AS expenses`,
      [from, to],
    ),
    query(`SELECT
      count(*) FILTER (WHERE status = 'available') AS available,
      count(*) FILTER (WHERE status IN ('booked', 'on_trip')) AS booked,
      count(*) FILTER (WHERE status = 'maintenance') AS maintenance
      FROM (
        SELECT c.id,
          CASE
            WHEN c.status = 'maintenance' THEN 'maintenance'
            WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.car_id = c.id AND b.status = 'picked_up' AND b.rental_period @> now()) THEN 'on_trip'
            WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.car_id = c.id AND b.status IN ('requested', 'confirmed') AND b.rental_period @> now()) THEN 'booked'
            ELSE 'available'
          END AS status
        FROM cars c WHERE c.status <> 'retired'
      ) current_fleet`),
    query(`SELECT
      count(*) FILTER (WHERE status = 'confirmed' AND start_at::date = CURRENT_DATE) AS pickups,
      count(*) FILTER (WHERE status = 'picked_up' AND end_at::date = CURRENT_DATE) AS returns
      FROM bookings`),
  ]);
  const amounts = moneyRow(totals.rows[0]);
  const profit = calculateProfit(amounts);
  return response.json({
    period: { from, to },
    ...profit,
    breakdown: { rentalIncome: amounts.rentalIncome, driverIncome: amounts.driverIncome, lateFees: amounts.lateFees, damageFees: amounts.damageFees },
    fleet: fleet.rows[0],
    today: today.rows[0],
  });
}));

router.get('/cars', parsePeriod, asyncRoute(async (request, response) => {
  const { from, to } = request.reportPeriod;
  const fromTime = `${from}T00:00:00Z`;
  const toExclusive = new Date(`${to}T00:00:00Z`);
  toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);
  const result = await query(
    `SELECT c.id, c.registration_number, c.brand, c.model,
       COALESCE(b.rental_income, 0) AS rental_income,
       COALESCE(b.driver_income, 0) AS driver_income,
       COALESCE(b.late_fees, 0) AS late_fees,
       COALESCE(b.damage_fees, 0) AS damage_fees,
       COALESCE(x.car_costs, 0) AS car_costs,
       COALESCE(b.utilization_days, 0) AS utilization_days,
       CASE WHEN c.status = 'retired' THEN 0 ELSE
         round(100.0 * COALESCE(b.utilization_days, 0) /
           GREATEST(1, extract(epoch FROM ($3::timestamptz - $2::timestamptz)) / 86400), 1)
       END AS utilization_percent
     FROM cars c
     LEFT JOIN LATERAL (
       SELECT sum(rental_subtotal) AS rental_income,
         sum(driver_fee) AS driver_income, sum(late_fee) AS late_fees,
         sum(damage_fee) AS damage_fees,
         sum(GREATEST(0, extract(epoch FROM
           (LEAST(end_at, $3::timestamptz) - GREATEST(start_at, $2::timestamptz))) / 86400)) AS utilization_days
       FROM bookings WHERE car_id = c.id AND status IN ('returned', 'closed')
         AND returned_at::date BETWEEN $1 AND $4
     ) b ON true
     LEFT JOIN LATERAL (
       SELECT sum(amount) AS car_costs FROM expenses
       WHERE car_id = c.id AND expense_date BETWEEN $1 AND $4
     ) x ON true
     WHERE c.status <> 'retired' OR COALESCE(b.rental_income, 0) > 0
     ORDER BY c.registration_number`,
    [from, fromTime, toExclusive.toISOString(), to],
  );
  const cars = result.rows.map((row) => {
    const income = Number(row.rental_income) + Number(row.driver_income) + Number(row.late_fees) + Number(row.damage_fees);
    const costs = Number(row.car_costs);
    return {
      ...row,
      earnings: Number(income.toFixed(2)),
      car_costs: costs,
      net: Number((income - costs).toFixed(2)),
      utilization_days: Number(Number(row.utilization_days).toFixed(1)),
      utilization_percent: Number(Number(row.utilization_percent).toFixed(1)),
    };
  });
  return response.json({ period: { from, to }, cars });
}));

function csvCell(value) {
  const text = String(value ?? '');
  return `"${text.replaceAll('"', '""')}"`;
}

router.get('/export.csv', parsePeriod, asyncRoute(async (request, response) => {
  const { from, to } = request.reportPeriod;
  const result = await query(
    `SELECT c.registration_number, c.brand, c.model,
       COALESCE(sum(b.rental_subtotal), 0) AS rental_income,
       COALESCE(sum(b.driver_fee), 0) AS driver_income,
       COALESCE(sum(b.late_fee), 0) AS late_fees,
       COALESCE(sum(b.damage_fee), 0) AS damage_fees,
       COALESCE((SELECT sum(x.amount) FROM expenses x WHERE x.car_id = c.id
         AND x.expense_date BETWEEN $1 AND $2), 0) AS car_costs
     FROM cars c LEFT JOIN bookings b ON b.car_id = c.id
       AND b.status IN ('returned', 'closed') AND b.returned_at::date BETWEEN $1 AND $2
     WHERE c.status <> 'retired' GROUP BY c.id ORDER BY c.registration_number`,
    [from, to],
  );
  const headers = ['Registration', 'Brand', 'Model', 'Rental income (INR)', 'Driver income (INR)', 'Late fees (INR)', 'Damage fees (INR)', 'Car expenses (INR)', 'Earnings (INR)', 'Net (INR)'];
  const rows = result.rows.map((row) => {
    const earnings = Number(row.rental_income) + Number(row.driver_income) + Number(row.late_fees) + Number(row.damage_fees);
    return [row.registration_number, row.brand, row.model, row.rental_income, row.driver_income,
      row.late_fees, row.damage_fees, row.car_costs, earnings, earnings - Number(row.car_costs)];
  });
  response.set('Content-Type', 'text/csv; charset=utf-8');
  response.set('Content-Disposition', `attachment; filename="car-report-${from}-to-${to}.csv"`);
  return response.send([headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n'));
}));

export default router;