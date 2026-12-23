CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner_admin', 'staff', 'customer')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_unique ON users (lower(email));

CREATE TABLE employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  job_title text NOT NULL,
  phone text NOT NULL,
  joining_date date NOT NULL,
  monthly_salary numeric(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_salary >= 0),
  licence_number text,
  licence_expiry date,
  is_available boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((licence_number IS NULL) = (licence_expiry IS NULL))
);

CREATE TABLE cars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_number text NOT NULL UNIQUE,
  brand text NOT NULL,
  model text NOT NULL,
  year integer NOT NULL CHECK (year BETWEEN 1950 AND 2100),
  vehicle_type text NOT NULL,
  seats smallint NOT NULL CHECK (seats > 0),
  fuel_type text NOT NULL,
  transmission text NOT NULL,
  photo_url text,
  odometer_km integer NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  insurance_due_date date,
  service_due_date date,
  status text NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'booked', 'on_trip', 'maintenance', 'retired')),
  daily_rate_without_driver numeric(12, 2) NOT NULL CHECK (daily_rate_without_driver >= 0),
  daily_rate_with_driver numeric(12, 2) NOT NULL CHECK (daily_rate_with_driver >= daily_rate_without_driver),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES users(id),
  car_id uuid NOT NULL REFERENCES cars(id),
  driver_employee_id uuid REFERENCES employees(id),
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'confirmed', 'picked_up', 'returned', 'closed', 'cancelled')),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  rental_period tstzrange GENERATED ALWAYS AS (tstzrange(start_at, end_at, '[)')) STORED,
  pickup_location text NOT NULL,
  dropoff_location text NOT NULL,
  driver_preference text NOT NULL CHECK (driver_preference IN ('with_driver', 'self_drive')),
  stated_reason text,
  passenger_count smallint CHECK (passenger_count > 0),
  daily_rate_snapshot numeric(12, 2) NOT NULL CHECK (daily_rate_snapshot >= 0),
  rental_subtotal numeric(12, 2) NOT NULL CHECK (rental_subtotal >= 0),
  driver_fee numeric(12, 2) NOT NULL DEFAULT 0 CHECK (driver_fee >= 0),
  tax_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  deposit_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  total_due numeric(12, 2) NOT NULL CHECK (total_due >= 0),
  licence_name text,
  licence_number text,
  licence_expiry date,
  licence_verified_by uuid REFERENCES users(id),
  licence_verified_at timestamptz,
  pickup_odometer_km integer CHECK (pickup_odometer_km >= 0),
  return_odometer_km integer CHECK (return_odometer_km >= 0),
  return_fuel_level smallint CHECK (return_fuel_level BETWEEN 0 AND 100),
  return_damage_notes text,
  late_fee numeric(12, 2) NOT NULL DEFAULT 0 CHECK (late_fee >= 0),
  damage_fee numeric(12, 2) NOT NULL DEFAULT 0 CHECK (damage_fee >= 0),
  deposit_refund numeric(12, 2) CHECK (deposit_refund >= 0),
  picked_up_at timestamptz,
  returned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at),
  CHECK (driver_preference <> 'self_drive' OR driver_employee_id IS NULL),
  CHECK ((licence_number IS NULL) = (licence_expiry IS NULL)),
  CHECK (licence_verified_at IS NULL OR licence_verified_by IS NOT NULL)
);

ALTER TABLE bookings ADD CONSTRAINT bookings_car_no_overlap
  EXCLUDE USING gist (car_id WITH =, rental_period WITH &&)
  WHERE (status IN ('requested', 'confirmed', 'picked_up'));
ALTER TABLE bookings ADD CONSTRAINT bookings_driver_no_overlap
  EXCLUDE USING gist (driver_employee_id WITH =, rental_period WITH &&)
  WHERE (driver_employee_id IS NOT NULL AND status IN ('requested', 'confirmed', 'picked_up'));
CREATE INDEX bookings_customer_created_idx ON bookings (customer_id, created_at DESC);
CREATE INDEX bookings_status_start_idx ON bookings (status, start_at);

CREATE TABLE employee_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'leave')),
  note text,
  UNIQUE (employee_id, attendance_date)
);

CREATE TABLE salary_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id),
  adjustment_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('advance', 'deduction')),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  note text NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE salary_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES employees(id),
  period_start date NOT NULL,
  period_end date NOT NULL,
  paid_on date NOT NULL,
  gross_amount numeric(12, 2) NOT NULL CHECK (gross_amount >= 0),
  deductions_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (deductions_amount >= 0),
  net_amount numeric(12, 2) NOT NULL CHECK (net_amount >= 0),
  note text,
  created_by uuid REFERENCES users(id),
  CHECK (period_end >= period_start),
  UNIQUE (employee_id, period_start, period_end)
);

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date date NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  category text NOT NULL CHECK (category IN (
    'fuel', 'maintenance', 'repairs', 'insurance', 'road_tax', 'rent',
    'utilities', 'salaries', 'marketing', 'other'
  )),
  note text NOT NULL,
  receipt_url text,
  car_id uuid REFERENCES cars(id) ON DELETE SET NULL,
  salary_payment_id uuid UNIQUE REFERENCES salary_payments(id) ON DELETE SET NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_date_category_idx ON expenses (expense_date, category);

CREATE TABLE booking_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now(),
  note text
);