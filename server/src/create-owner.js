import './env.js';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

try {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.OWNER_PASSWORD;
  if (!email || !email.includes('@') || !password || password.length < 12) {
    throw new Error('Set OWNER_EMAIL and an OWNER_PASSWORD of at least 12 characters in .env.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE users IN EXCLUSIVE MODE');
    const { rows } = await client.query("SELECT count(*)::int AS owner_count FROM users WHERE role = 'owner_admin'");
    if (rows[0].owner_count > 0) {
      throw new Error('Owner bootstrap is only allowed before the first owner account is created.');
    }
    const passwordHash = await bcrypt.hash(password, 12);
    await client.query(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, 'owner_admin')`,
      [email, passwordHash],
    );
    await client.query('COMMIT');
    console.log(`Created the initial owner account for ${email}.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error('Owner account creation failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}