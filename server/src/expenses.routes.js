import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { z } from 'zod';
import { query } from './db.js';
import { asyncRoute } from './http.js';
import { requireAuth, requireRoles } from './auth.js';

const router = Router();
router.use(requireAuth, requireRoles('owner_admin'));
const uploadsDirectory = fileURLToPath(new URL('../uploads/', import.meta.url));
const allowedTypes = new Map([
  ['application/pdf', '.pdf'],
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
]);
const expenseSchema = z.object({
  expense_date: z.string().date(),
  amount: z.coerce.number().positive(),
  category: z.enum(['fuel', 'maintenance', 'repairs', 'insurance', 'road_tax', 'rent', 'utilities', 'salaries', 'marketing', 'other']),
  note: z.string().trim().min(2).max(1000),
  car_id: z.string().uuid().nullable().optional(),
});

router.get('/', asyncRoute(async (request, response) => {
  const from = request.query.from ? String(request.query.from) : '1900-01-01';
  const to = request.query.to ? String(request.query.to) : '2999-12-31';
  const result = await query(
    `SELECT x.*, c.registration_number
     FROM expenses x LEFT JOIN cars c ON c.id = x.car_id
     WHERE x.expense_date BETWEEN $1 AND $2
     ORDER BY x.expense_date DESC, x.created_at DESC LIMIT 500`,
    [from, to],
  );
  return response.json({ expenses: result.rows });
}));

router.post('/', asyncRoute(async (request, response) => {
  const parsed = expenseSchema.safeParse(request.body);
  if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0].message });
  const expense = parsed.data;
  const result = await query(
    `INSERT INTO expenses (expense_date, amount, category, note, car_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [expense.expense_date, expense.amount, expense.category, expense.note, expense.car_id ?? null, request.user.id],
  );
  return response.status(201).json({ expense: result.rows[0] });
}));

router.post('/:id/receipt', express.raw({ type: [...allowedTypes.keys()], limit: '8mb' }), asyncRoute(async (request, response) => {
  const extension = allowedTypes.get(request.get('content-type')?.split(';')[0]);
  if (!extension || !Buffer.isBuffer(request.body) || request.body.length === 0) {
    return response.status(400).json({ error: 'Upload a PDF, JPEG, or PNG receipt (max 8 MB)' });
  }
  const receiptName = `${randomUUID()}${extension}`;
  await mkdir(uploadsDirectory, { recursive: true });
  await writeFile(path.join(uploadsDirectory, receiptName), request.body, { flag: 'wx' });
  const result = await query(
    'UPDATE expenses SET receipt_url = $1 WHERE id = $2 RETURNING id, receipt_url',
    [receiptName, request.params.id],
  );
  if (!result.rows[0]) return response.status(404).json({ error: 'Expense not found' });
  return response.json({ expense: result.rows[0] });
}));

router.get('/:id/receipt', asyncRoute(async (request, response) => {
  const result = await query('SELECT receipt_url FROM expenses WHERE id = $1', [request.params.id]);
  const receiptName = result.rows[0]?.receipt_url;
  if (!receiptName) return response.status(404).json({ error: 'Receipt not found' });
  if (!/^[0-9a-f-]+\.(pdf|jpg|png)$/.test(receiptName)) return response.status(404).json({ error: 'Receipt not found' });
  const receiptPath = path.join(uploadsDirectory, receiptName);
  try {
    const file = await readFile(receiptPath);
    response.type(path.extname(receiptName));
    response.set('Content-Disposition', 'inline');
    return response.send(file);
  } catch (error) {
    if (error.code === 'ENOENT') return response.status(404).json({ error: 'Receipt file is missing' });
    throw error;
  }
}));

router.delete('/:id', asyncRoute(async (request, response) => {
  const result = await query('DELETE FROM expenses WHERE id = $1 RETURNING id', [request.params.id]);
  if (!result.rows[0]) return response.status(404).json({ error: 'Expense not found' });
  return response.status(204).end();
}));

export default router;