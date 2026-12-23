import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool, query } from './db.js';
import { asyncRoute } from './http.js';
import { requireAuth, requireRoles } from './auth.js';

const router = Router();
router.use(requireAuth, requireRoles('owner_admin'));

const employeeFields = z.object({
  full_name: z.string().trim().min(2).max(120),
  job_title: z.string().trim().min(2).max(60),
  phone: z.string().trim().min(7).max(30),
  joining_date: z.string().date(),
  monthly_salary: z.coerce.number().min(0),
  is_available: z.boolean().optional(),
  licence_number: z.string().trim().min(4).max(80).optional(),
  licence_expiry: z.string().date().optional(),
  email: z.string().email().optional(),
  password: z.string().min(12).max(128).optional(),
});

const employeeSchema = employeeFields.refine((employee) => Boolean(employee.licence_number) === Boolean(employee.licence_expiry), {
  message: 'Driver licence number and expiry must be provided together',
}).refine((employee) => Boolean(employee.email) === Boolean(employee.password), {
  message: 'Employee login requires both email and password',
});

router.get('/', asyncRoute(async (_request, response) => {
  const result = await query(
    `SELECT e.*, u.email,
       COALESCE(a.present_days, 0)::int AS present_days,
       COALESCE(a.absent_days, 0)::int AS absent_days
     FROM employees e
     LEFT JOIN users u ON u.id = e.user_id
     LEFT JOIN LATERAL (
       SELECT count(*) FILTER (WHERE status = 'present') AS present_days,
              count(*) FILTER (WHERE status = 'absent') AS absent_days
       FROM employee_attendance WHERE employee_id = e.id
         AND attendance_date >= date_trunc('month', CURRENT_DATE)::date
     ) a ON true
     WHERE e.is_active ORDER BY e.full_name`,
  );
  return response.json({ employees: result.rows });
}));

router.post('/', asyncRoute(async (request, response) => {
  const parsed = employeeSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0].message });
  const employee = parsed.data;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let userId = null;
    if (employee.email) {
      const passwordHash = await bcrypt.hash(employee.password, 12);
      const userResult = await client.query(
        `INSERT INTO users (email, password_hash, role)
         VALUES (lower($1), $2, 'staff') RETURNING id`,
        [employee.email, passwordHash],
      );
      userId = userResult.rows[0].id;
    }
    const result = await client.query(
      `INSERT INTO employees (
         user_id, full_name, job_title, phone, joining_date, monthly_salary,
         licence_number, licence_expiry, is_available
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [userId, employee.full_name, employee.job_title, employee.phone, employee.joining_date,
        employee.monthly_salary, employee.licence_number ?? null, employee.licence_expiry ?? null,
        employee.is_available ?? true],
    );
    await client.query('COMMIT');
    return response.status(201).json({ employee: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

router.patch('/:id', asyncRoute(async (request, response) => {
  const parsed = employeeFields.partial().omit({ email: true, password: true })
    .refine((employee) => Boolean(employee.licence_number) === Boolean(employee.licence_expiry), {
      message: 'Driver licence number and expiry must be provided together',
    })
    .safeParse(request.body);
  if (!parsed.success || Object.keys(request.body).length === 0) {
    return response.status(400).json({ error: parsed.success ? 'Provide at least one field' : parsed.error.issues[0].message });
  }
  const assignments = Object.keys(parsed.data).map((field, index) => `${field} = $${index + 1}`);
  const values = Object.values(parsed.data);
  values.push(request.params.id);
  const result = await query(
    `UPDATE employees SET ${assignments.join(', ')} WHERE id = $${values.length} AND is_active RETURNING *`,
    values,
  );
  if (!result.rows[0]) return response.status(404).json({ error: 'Employee not found' });
  return response.json({ employee: result.rows[0] });
}));

router.delete('/:id', asyncRoute(async (request, response) => {
  const result = await query(
    'UPDATE employees SET is_active = false, is_available = false WHERE id = $1 AND is_active RETURNING id',
    [request.params.id],
  );
  if (!result.rows[0]) return response.status(404).json({ error: 'Employee not found' });
  return response.status(204).end();
}));

router.post('/:id/attendance', asyncRoute(async (request, response) => {
  const parsed = z.object({
    attendance_date: z.string().date(),
    status: z.enum(['present', 'absent', 'leave']),
    note: z.string().max(500).optional(),
  }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0].message });
  const result = await query(
    `INSERT INTO employee_attendance (employee_id, attendance_date, status, note)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (employee_id, attendance_date)
     DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note RETURNING *`,
    [request.params.id, parsed.data.attendance_date, parsed.data.status, parsed.data.note ?? null],
  );
  return response.status(201).json({ attendance: result.rows[0] });
}));

router.post('/:id/adjustments', asyncRoute(async (request, response) => {
  const parsed = z.object({
    adjustment_date: z.string().date(),
    kind: z.enum(['advance', 'deduction']),
    amount: z.coerce.number().positive(),
    note: z.string().trim().min(2).max(500),
  }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0].message });
  const result = await query(
    `INSERT INTO salary_adjustments (employee_id, adjustment_date, kind, amount, note, created_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [request.params.id, parsed.data.adjustment_date, parsed.data.kind, parsed.data.amount,
      parsed.data.note, request.user.id],
  );
  return response.status(201).json({ adjustment: result.rows[0] });
}));

router.get('/:id/payments', asyncRoute(async (request, response) => {
  const result = await query(
    'SELECT * FROM salary_payments WHERE employee_id = $1 ORDER BY paid_on DESC LIMIT 100',
    [request.params.id],
  );
  return response.json({ payments: result.rows });
}));

router.post('/:id/payments', asyncRoute(async (request, response) => {
  const parsed = z.object({
    period_start: z.string().date(),
    period_end: z.string().date(),
    paid_on: z.string().date(),
    gross_amount: z.coerce.number().min(0).optional(),
    note: z.string().max(500).optional(),
  }).safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0].message });
  const payment = parsed.data;
  if (payment.period_end < payment.period_start) return response.status(400).json({ error: 'Period end must not be before period start' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const employeeResult = await client.query(
      'SELECT id, monthly_salary FROM employees WHERE id = $1 AND is_active FOR UPDATE',
      [request.params.id],
    );
    const employee = employeeResult.rows[0];
    if (!employee) {
      await client.query('ROLLBACK');
      return response.status(404).json({ error: 'Employee not found' });
    }
    const adjustmentResult = await client.query(
      `SELECT COALESCE(sum(amount), 0)::numeric AS amount
       FROM salary_adjustments WHERE employee_id = $1 AND adjustment_date BETWEEN $2 AND $3`,
      [employee.id, payment.period_start, payment.period_end],
    );
    const deductions = Number(adjustmentResult.rows[0].amount);
    const gross = payment.gross_amount ?? Number(employee.monthly_salary);
    const net = Number((gross - deductions).toFixed(2));
    if (net < 0) {
      await client.query('ROLLBACK');
      return response.status(400).json({ error: 'Advances and deductions exceed gross salary for this period' });
    }
    const result = await client.query(
      `INSERT INTO salary_payments (
         employee_id, period_start, period_end, paid_on, gross_amount,
         deductions_amount, net_amount, note, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [employee.id, payment.period_start, payment.period_end, payment.paid_on,
        gross, deductions, net, payment.note ?? null, request.user.id],
    );
    await client.query(
      `INSERT INTO expenses (expense_date, amount, category, note, salary_payment_id, created_by)
       VALUES ($1, $2, 'salaries', $3, $4, $5)`,
      [payment.paid_on, net, `Salary payment: ${employee.id}`, result.rows[0].id, request.user.id],
    );
    await client.query('COMMIT');
    return response.status(201).json({ payment: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

export default router;