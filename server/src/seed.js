import './env.js';
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { pool } from './db.js';
import { calculatePrice } from './pricing.js';

const demoPassword = process.env.DEMO_PASSWORD ?? 'WayfareDemo!2026';
const demoReasonPrefix = '[Wayfare demo]';
const carSeeds = [
  ['TN 01 AB 1001', 'Maruti Suzuki', 'Swift Dzire', 2023, 'Sedan', 5, 'Petrol', 'Manual', 2300, 900],
  ['TN 01 AB 1002', 'Hyundai', 'Creta', 2024, 'SUV', 5, 'Petrol', 'Automatic', 3600, 1000],
  ['TN 01 AB 1003', 'Toyota', 'Innova Crysta', 2022, 'MPV', 7, 'Diesel', 'Manual', 4300, 1200],
  ['TN 01 AB 1004', 'Tata', 'Nexon EV', 2024, 'SUV', 5, 'Electric', 'Automatic', 3900, 1000],
  ['TN 01 AB 1005', 'Maruti Suzuki', 'Baleno', 2023, 'Hatchback', 5, 'Petrol', 'Manual', 2100, 800],
  ['TN 01 AB 1006', 'Mahindra', 'XUV700', 2023, 'SUV', 7, 'Diesel', 'Automatic', 4800, 1400],
  ['TN 01 AB 1007', 'Hyundai', 'i20', 2022, 'Hatchback', 5, 'Petrol', 'Automatic', 2200, 800],
  ['TN 01 AB 1008', 'Toyota', 'Innova Hycross', 2024, 'MPV', 7, 'Hybrid', 'Automatic', 5200, 1500],
  ['TN 01 AB 1009', 'Honda', 'City', 2023, 'Sedan', 5, 'Petrol', 'Automatic', 3000, 1000],
  ['TN 01 AB 1010', 'Kia', 'Carens', 2023, 'MPV', 7, 'Diesel', 'Manual', 3900, 1200],
  ['TN 01 AB 1011', 'Tata', 'Punch', 2024, 'SUV', 5, 'Petrol', 'Manual', 2500, 900],
  ['TN 01 AB 1012', 'Maruti Suzuki', 'Ertiga', 2022, 'MPV', 7, 'Petrol', 'Manual', 3400, 1100],
  ['TN 01 AB 1013', 'Toyota', 'Glanza', 2023, 'Hatchback', 5, 'Petrol', 'Manual', 2200, 800],
  ['TN 01 AB 1014', 'Mahindra', 'Thar', 2023, 'SUV', 4, 'Diesel', 'Manual', 4200, 1300],
  ['TN 01 AB 1015', 'Force', 'Traveller', 2021, 'Van', 12, 'Diesel', 'Manual', 6500, 1800],
];

const employeeSeeds = [
  ['Ravi Kumar', 'Driver', '+91 98400 10001', 32000, 'TN-DL-100001'],
  ['Meena Raj', 'Driver', '+91 98400 10002', 31000, 'TN-DL-100002'],
  ['Arun Prakash', 'Driver', '+91 98400 10003', 33000, 'TN-DL-100003'],
  ['Karthik Selvam', 'Driver', '+91 98400 10004', 30000, 'TN-DL-100004'],
  ['Lakshmi Devi', 'Mechanic', '+91 98400 10005', 36000, null],
  ['Joseph Victor', 'Cleaner', '+91 98400 10006', 22000, null],
  ['Nisha Anand', 'Manager', '+91 98400 10007', 48000, null],
  ['Pradeep Rajan', 'Fleet Assistant', '+91 98400 10008', 26000, null],
];

function dateOffset(days) {
  const date = new Date();
  date.setUTCHours(9, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function isoDate(date) { return date.toISOString().slice(0, 10); }

async function ensureUser(client, email, passwordHash, role) {
  const existing = await client.query('SELECT id, role FROM users WHERE lower(email) = lower($1)', [email]);
  if (existing.rows[0]) {
    if (existing.rows[0].role !== role) throw new Error(`${email} exists but is not a ${role} account`);
    return existing.rows[0].id;
  }
  const created = await client.query(
    'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
    [email, passwordHash, role],
  );
  return created.rows[0].id;
}

async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Sample data seeding is disabled in production');
  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const ownerPassword = process.env.OWNER_PASSWORD;
  if (!ownerEmail || !ownerEmail.includes('@') || !ownerPassword || ownerPassword.length < 12) {
    throw new Error('Set OWNER_EMAIL and OWNER_PASSWORD (12+ characters) in .env before seeding');
  }
  if (demoPassword.length < 12) throw new Error('DEMO_PASSWORD must contain at least 12 characters');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ownerHash = await bcrypt.hash(ownerPassword, 12);
    const ownerId = await ensureUser(client, ownerEmail, ownerHash, 'owner_admin');
    const demoHash = await bcrypt.hash(demoPassword, 12);
    const demoCustomerIds = [];
    for (let index = 1; index <= 6; index += 1) {
      demoCustomerIds.push(await ensureUser(client, `customer${index}@wayfare.local`, demoHash, 'customer'));
    }
    const staffUserId = await ensureUser(client, 'staff@wayfare.local', demoHash, 'staff');

    const carIds = [];
    for (const [registration, brand, model, year, type, seats, fuel, transmission, rate, driverRate] of carSeeds) {
      const car = await client.query(
        `INSERT INTO cars (
           registration_number, brand, model, year, vehicle_type, seats,
           fuel_type, transmission, odometer_km, insurance_due_date,
           service_due_date, daily_rate_without_driver, daily_rate_with_driver
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (registration_number) DO UPDATE SET registration_number = EXCLUDED.registration_number
         RETURNING id`,
        [registration, brand, model, year, type, seats, fuel, transmission,
          12000 + carIds.length * 1850, isoDate(dateOffset(100 + carIds.length)),
          isoDate(dateOffset(25 + carIds.length)), rate, rate + driverRate],
      );
      carIds.push(car.rows[0].id);
    }

    const employeeIds = [];
    for (let index = 0; index < employeeSeeds.length; index += 1) {
      const [name, title, phone, salary, licence] = employeeSeeds[index];
      const userId = index === 6 ? staffUserId : null;
      const existing = await client.query('SELECT id FROM employees WHERE full_name = $1 AND phone = $2', [name, phone]);
      if (existing.rows[0]) {
        employeeIds.push(existing.rows[0].id);
        continue;
      }
      const created = await client.query(
        `INSERT INTO employees (
           user_id, full_name, job_title, phone, joining_date, monthly_salary,
           licence_number, licence_expiry
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [userId, name, title, phone, isoDate(dateOffset(-700 + index * 36)), salary,
          licence, licence ? isoDate(dateOffset(260 + index * 10)) : null],
      );
      employeeIds.push(created.rows[0].id);
    }

    for (let employeeIndex = 0; employeeIndex < employeeIds.length; employeeIndex += 1) {
      for (let day = 1; day <= 10; day += 1) {
        const attendanceDate = dateOffset(-day - Math.floor((day - 1) / 5) * 2);
        await client.query(
          `INSERT INTO employee_attendance (employee_id, attendance_date, status)
           VALUES ($1,$2,$3) ON CONFLICT (employee_id, attendance_date) DO NOTHING`,
          [employeeIds[employeeIndex], isoDate(attendanceDate), day === 7 && employeeIndex === 5 ? 'leave' : 'present'],
        );
      }
    }

    const driverIds = employeeIds.slice(0, 4);
    for (let index = 0; index < 20; index += 1) {
      const reason = `${demoReasonPrefix} booking ${String(index + 1).padStart(2, '0')}`;
      const exists = await client.query('SELECT 1 FROM bookings WHERE stated_reason = $1', [reason]);
      if (exists.rowCount) continue;
      const carIndex = index % carIds.length;
      const start = dateOffset(-65 + index * 4);
      const days = 1 + (index % 3);
      const end = new Date(start.getTime() + days * 86_400_000);
      const isPast = end < new Date();
      const status = index === 16 ? 'picked_up'
        : index === 18 ? 'requested'
          : index === 19 ? 'confirmed'
            : index === 4 ? 'cancelled'
              : isPast ? (index % 2 === 0 ? 'closed' : 'returned')
                : (index % 2 === 0 ? 'requested' : 'confirmed');
      const withDriver = index % 3 !== 0;
      const car = await client.query('SELECT * FROM cars WHERE id = $1', [carIds[carIndex]]);
      const driverFeePerDay = withDriver ? Number(car.rows[0].daily_rate_with_driver) - Number(car.rows[0].daily_rate_without_driver) : 0;
      const price = calculatePrice({ dailyRate: car.rows[0].daily_rate_without_driver, driverFeePerDay, startAt: start, endAt: end });
      const customerId = demoCustomerIds[index % demoCustomerIds.length];
      const licenceVerified = !withDriver && index % 2 === 1;
      const inserted = await client.query(
        `INSERT INTO bookings (
          customer_id, car_id, driver_employee_id, status, start_at, end_at,
          pickup_location, dropoff_location, driver_preference, stated_reason,
          passenger_count, daily_rate_snapshot, rental_subtotal, driver_fee,
          tax_amount, deposit_amount, total_due, licence_name, licence_number,
          licence_expiry, licence_verified_by, licence_verified_at,
          pickup_odometer_km, return_odometer_km, return_fuel_level,
          return_damage_notes, late_fee, damage_fee, deposit_refund, picked_up_at, returned_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
          $21, CASE WHEN $21::uuid IS NULL THEN NULL ELSE now() END,
          $22,$23,$24,$25,$26,$27,$28,
          CASE WHEN $4 IN ('picked_up', 'returned', 'closed') THEN $5 END,
          CASE WHEN $4 IN ('returned', 'closed') THEN now() END
        ) RETURNING id`,
        [customerId, carIds[carIndex], withDriver ? driverIds[index % driverIds.length] : null,
          status, start.toISOString(), end.toISOString(), 'Wayfare Garage, Chennai',
          ['Mahabalipuram', 'Ooty', 'Pondicherry', 'Coimbatore'][index % 4],
          withDriver ? 'with_driver' : 'self_drive', reason, withDriver ? 4 : 3,
          price.dailyRate, price.rentalSubtotal, price.driverFee, price.taxAmount,
          price.depositAmount, price.totalDue,
          withDriver ? null : 'Demo Customer', withDriver ? null : `TN-DL-DEMO-${index + 1}`,
          withDriver ? null : isoDate(dateOffset(400)), licenceVerified ? ownerId : null,
          ['picked_up', 'returned', 'closed'].includes(status) ? 18400 + index * 120 : null,
          ['returned', 'closed'].includes(status) ? 18450 + index * 120 : null,
          ['returned', 'closed'].includes(status) ? 70 : null,
          index === 9 ? 'Small scratch on rear bumper' : null,
          ['returned', 'closed'].includes(status) && index % 4 === 1 ? 500 : 0,
          index === 9 ? 1200 : 0,
          ['returned', 'closed'].includes(status) ? Math.max(0, price.depositAmount - (index === 9 ? 1200 : 0)) : null],
      );
      await client.query(
        `INSERT INTO booking_status_history (booking_id, to_status, changed_by, note)
         VALUES ($1,$2,$3,'Demo seed record')`,
        [inserted.rows[0].id, status, ownerId],
      );
    }

    const expenseCategories = ['fuel', 'maintenance', 'repairs', 'insurance', 'road_tax', 'rent', 'utilities', 'marketing', 'other'];
    for (let month = 0; month < 3; month += 1) {
      for (let index = 0; index < 10; index += 1) {
        const note = `${demoReasonPrefix} expense M${month + 1}-${index + 1}`;
        const category = expenseCategories[(month * 10 + index) % expenseCategories.length];
        await client.query(
          `INSERT INTO expenses (expense_date, amount, category, note, car_id, created_by)
           SELECT $1,$2,$3,$4,$5,$6
           WHERE NOT EXISTS (SELECT 1 FROM expenses WHERE note = $4)`,
          [isoDate(dateOffset(-15 - month * 30 - index)), 1200 + month * 450 + index * 315,
            category, note, index % 3 === 0 ? carIds[(index + month) % carIds.length] : null, ownerId],
        );
      }
    }

    for (let month = 0; month < 3; month += 1) {
      const periodStart = new Date();
      periodStart.setUTCDate(1);
      periodStart.setUTCMonth(periodStart.getUTCMonth() - month);
      const periodEnd = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 0));
      const paidOn = month === 0 ? new Date() : periodEnd;
      for (let employeeIndex = 0; employeeIndex < employeeIds.length; employeeIndex += 1) {
        const employee = await client.query('SELECT monthly_salary FROM employees WHERE id = $1', [employeeIds[employeeIndex]]);
        const gross = Number(employee.rows[0].monthly_salary);
        const payment = await client.query(
          `INSERT INTO salary_payments (
             employee_id, period_start, period_end, paid_on, gross_amount,
             deductions_amount, net_amount, note, created_by
           ) VALUES ($1,$2,$3,$4,$5,0,$5,'Demo seeded salary', $6)
           ON CONFLICT (employee_id, period_start, period_end) DO NOTHING
           RETURNING id`,
          [employeeIds[employeeIndex], isoDate(periodStart), isoDate(periodEnd), isoDate(paidOn), gross, ownerId],
        );
        if (payment.rows[0]) {
          await client.query(
            `INSERT INTO expenses (expense_date, amount, category, note, salary_payment_id, created_by)
             VALUES ($1,$2,'salaries',$3,$4,$5)`,
            [isoDate(paidOn), gross, `${demoReasonPrefix} salary ${month + 1}-${employeeIndex + 1}`, payment.rows[0].id, ownerId],
          );
        }
      }
    }

    await client.query('COMMIT');
    console.log('Seeded owner, 15 cars, 8 employees, 20 bookings, attendance, and three months of expenses.');
    console.log(`Owner sign-in: ${ownerEmail}`);
    console.log(`Demo staff: staff@wayfare.local / ${demoPassword}`);
    console.log(`Demo customer: customer1@wayfare.local / ${demoPassword}`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await seed();
  } catch (error) {
    console.error('Sample data seed failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}