ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS mileage_alert_consent boolean NOT NULL DEFAULT false;

ALTER TABLE cars
  ADD COLUMN IF NOT EXISTS traccar_device_id bigint,
  ADD COLUMN IF NOT EXISTS condition_status text NOT NULL DEFAULT 'good'
    CHECK (condition_status IN ('good', 'fair', 'needs_repair')),
  ADD COLUMN IF NOT EXISTS condition_notes text,
  ADD COLUMN IF NOT EXISTS condition_checked_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS cars_traccar_device_id_unique
  ON cars (traccar_device_id)
  WHERE traccar_device_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS car_positions (
  id bigserial PRIMARY KEY,
  car_id uuid NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
  tracker_position_id bigint NOT NULL UNIQUE,
  fix_time timestamptz NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  speed_kph numeric(8, 2) CHECK (speed_kph >= 0),
  address text,
  total_distance_m double precision CHECK (total_distance_m >= 0),
  distance_km numeric(10, 4) NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS car_positions_car_fix_time_idx
  ON car_positions (car_id, fix_time DESC);

CREATE TABLE IF NOT EXISTS mileage_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings(id),
  car_id uuid NOT NULL REFERENCES cars(id),
  customer_id uuid NOT NULL REFERENCES users(id),
  distance_km numeric(10, 2) NOT NULL CHECK (distance_km > 300),
  detected_at timestamptz NOT NULL DEFAULT now(),
  call_status text NOT NULL DEFAULT 'pending'
    CHECK (call_status IN ('pending', 'sent', 'failed', 'skipped', 'not_configured')),
  twilio_call_sid text,
  call_error text
);

CREATE INDEX IF NOT EXISTS mileage_alerts_detected_at_idx
  ON mileage_alerts (detected_at DESC);
