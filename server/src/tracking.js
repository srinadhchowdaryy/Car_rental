import { query } from './db.js';
import { distanceDeltaKm } from './mileage.js';

const MAX_DAILY_DISTANCE_KM = 300;
const TRACKER_URL = process.env.TRACCAR_URL?.replace(/\/$/, '');
const TRACKER_TOKEN = process.env.TRACCAR_API_TOKEN;
const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const TWILIO_FROM_NUMBER = process.env.TWILIO_FROM_NUMBER;

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character]);
}

async function callCustomer(phone, registration, distanceKm) {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM_NUMBER) return { status: 'not_configured' };
  const accountUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_ACCOUNT_SID)}/Calls.json`;
  const twiml = `<Response><Say>Your rental car ${xmlEscape(registration)} has travelled ${Number(distanceKm).toFixed(0)} kilometres in the last 24 hours, exceeding the 300 kilometre daily limit. Please contact the rental team.</Say></Response>`;
  const body = new URLSearchParams({ To: phone, From: TWILIO_FROM_NUMBER, Twiml: twiml });
  const credentials = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
  const response = await fetch(accountUrl, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return { status: 'failed', error: `Twilio request failed (${response.status})` };
  const result = await response.json();
  return { status: 'sent', callSid: result.sid };
}

async function createMileageAlert(carId, distanceKm) {
  const bookingResult = await query(
    `SELECT b.id AS booking_id, b.customer_id, c.id AS car_id,
       c.registration_number, u.phone, u.mileage_alert_consent
     FROM bookings b
     JOIN cars c ON c.id = b.car_id
     JOIN users u ON u.id = b.customer_id
     WHERE b.car_id = $1 AND b.status = 'picked_up'
     ORDER BY b.picked_up_at DESC LIMIT 1`,
    [carId],
  );
  const booking = bookingResult.rows[0];
  if (!booking) return;

  const alertResult = await query(
    `INSERT INTO mileage_alerts (booking_id, car_id, customer_id, distance_km)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (booking_id) DO NOTHING
     RETURNING id`,
    [booking.booking_id, booking.car_id, booking.customer_id, distanceKm],
  );
  if (!alertResult.rows[0]) return;

  if (!booking.mileage_alert_consent || !booking.phone) {
    await query("UPDATE mileage_alerts SET call_status = 'skipped' WHERE id = $1", [alertResult.rows[0].id]);
    return;
  }

  try {
    const result = await callCustomer(booking.phone, booking.registration_number, distanceKm);
    await query(
      'UPDATE mileage_alerts SET call_status = $1, twilio_call_sid = $2, call_error = $3 WHERE id = $4',
      [result.status, result.callSid ?? null, result.error ?? null, alertResult.rows[0].id],
    );
  } catch {
    await query(
      "UPDATE mileage_alerts SET call_status = 'failed', call_error = 'Call provider request failed' WHERE id = $1",
      [alertResult.rows[0].id],
    );
  }
}

async function persistPosition(position) {
  const deviceId = Number(position.deviceId);
  const trackerPositionId = Number(position.id);
  const latitude = Number(position.latitude);
  const longitude = Number(position.longitude);
  const fixTime = new Date(position.fixTime ?? position.deviceTime ?? position.serverTime);
  if (!Number.isSafeInteger(deviceId) || !Number.isSafeInteger(trackerPositionId)
    || !position.valid || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Number.isNaN(fixTime.getTime())) return;

  const carsResult = await query('SELECT id FROM cars WHERE traccar_device_id = $1', [deviceId]);
  const car = carsResult.rows[0];
  if (!car) return;

  const previousResult = await query(
    `SELECT tracker_position_id, total_distance_m, fix_time FROM car_positions
     WHERE car_id = $1 ORDER BY fix_time DESC, id DESC LIMIT 1`,
    [car.id],
  );
  const previous = previousResult.rows[0];
  if (previous && Number(previous.tracker_position_id) === trackerPositionId) return;
  if (previous && new Date(previous.fix_time) >= fixTime) return;

  const attributes = position.attributes ?? {};
  const totalDistanceMeters = attributes.totalDistance;
  const segmentDistanceMeters = attributes.distance;
  const distanceKm = distanceDeltaKm(
    totalDistanceMeters,
    previous?.total_distance_m,
    segmentDistanceMeters,
  );
  const speedKph = Number.isFinite(Number(position.speed)) ? Number(position.speed) * 1.852 : null;
  const inserted = await query(
    `INSERT INTO car_positions (
       car_id, tracker_position_id, fix_time, latitude, longitude,
       speed_kph, address, total_distance_m, distance_km
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (tracker_position_id) DO NOTHING
     RETURNING id`,
    [car.id, trackerPositionId, fixTime.toISOString(), latitude, longitude,
      speedKph, position.address ?? null,
      Number.isFinite(Number(totalDistanceMeters)) ? Number(totalDistanceMeters) : null,
      distanceKm],
  );
  if (!inserted.rows[0]) return;

  const usageResult = await query(
    `SELECT COALESCE(sum(distance_km), 0)::numeric(10, 2) AS distance_km
    FROM car_positions
    WHERE car_id = $1 AND fix_time >= now() - interval '24 hours' AND fix_time <= now()`,
    [car.id],
  );
  const distanceLast24Hours = Number(usageResult.rows[0].distance_km);
  if (distanceLast24Hours > MAX_DAILY_DISTANCE_KM) {
    await createMileageAlert(car.id, distanceLast24Hours);
  }
}

let pollInProgress = false;
let lastPositionPruneAt = 0;

export async function pollTrackerPositions() {
  if (!TRACKER_URL || !TRACKER_TOKEN || pollInProgress) return;
  pollInProgress = true;
  try {
    if (Date.now() - lastPositionPruneAt >= 24 * 60 * 60 * 1000) {
      await query("DELETE FROM car_positions WHERE fix_time < now() - interval '31 days'");
      lastPositionPruneAt = Date.now();
    }
    const response = await fetch(`${TRACKER_URL}/api/positions`, {
      headers: { Authorization: `Bearer ${TRACKER_TOKEN}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Traccar request failed (${response.status})`);
    const positions = await response.json();
    for (const position of positions) {
      try { await persistPosition(position); }
      catch (error) { console.error('Unable to persist a tracker position:', error.message); }
    }
  } catch (error) {
    console.error('Tracker polling failed:', error.message);
  } finally {
    pollInProgress = false;
  }
}

export function startTrackerPolling() {
  const intervalMs = Math.max(Number(process.env.TRACKING_POLL_INTERVAL_MS ?? 30000), 10000);
  const timer = setInterval(pollTrackerPositions, intervalMs);
  timer.unref();
  void pollTrackerPositions();
}
