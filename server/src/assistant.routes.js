import express, { Router } from 'express';
import { z } from 'zod';
import { query } from './db.js';
import { asyncRoute } from './http.js';
import { calculatePrice } from './pricing.js';
import { requireAuth, requireRoles } from './auth.js';

const router = Router();
router.use(requireAuth, requireRoles('customer'));

router.post('/transcribe', express.raw({ type: 'audio/*', limit: '25mb' }), asyncRoute(async (request, response) => {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return response.status(503).json({ error: 'Voice transcription is not configured. Add LLM_API_KEY to the server environment.' });
  if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
    return response.status(400).json({ error: 'No audio was received. Record a short request and try again.' });
  }

  const contentType = request.get('content-type')?.split(';')[0].toLowerCase();
  const extensions = {
    'audio/webm': 'webm',
    'audio/mp4': 'mp4',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/mpeg': 'mp3',
    'audio/x-m4a': 'm4a',
  };
  const extension = extensions[contentType];
  if (!extension) return response.status(415).json({ error: 'This recording format is not supported. Try Chrome or Edge.' });

  const endpoint = (process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  const form = new FormData();
  form.append('file', new Blob([request.body], { type: contentType }), `voice-request.${extension}`);
  form.append('model', process.env.TRANSCRIPTION_MODEL ?? 'gpt-4o-mini-transcribe');
  form.append('prompt', 'Transcribe a customer describing a car rental request, including dates, times, locations, passenger count, budget, vehicle type, and driver preference.');

  let transcriptionResponse;
  try {
    transcriptionResponse = await fetch(`${endpoint}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return response.status(502).json({ error: 'The transcription service could not be reached. Check the server connection and try again.' });
  }
  if (!transcriptionResponse.ok) {
    const providerError = await transcriptionResponse.json().catch(() => ({}));
    const message = typeof providerError.error?.message === 'string'
      ? providerError.error.message.replaceAll(apiKey, '[redacted]').slice(0, 240)
      : 'The provider did not return an error description.';
    console.error(`Transcription provider rejected the request (HTTP ${transcriptionResponse.status}, ${providerError.error?.code ?? 'no error code'}).`);
    return response.status(502).json({
      error: `Transcription provider returned HTTP ${transcriptionResponse.status}: ${message}`,
    });
  }
  const result = await transcriptionResponse.json();
  if (typeof result.text !== 'string' || !result.text.trim()) {
    return response.status(502).json({ error: 'The transcription service returned no speech. Try recording again.' });
  }
  return response.json({ text: result.text.trim() });
}));

const slotsSchema = z.object({
  purpose: z.string().trim().max(500).nullable().optional(),
  passenger_count: z.number().int().min(1).max(60).nullable().optional(),
  start_at: z.string().datetime({ offset: true }).nullable().optional(),
  end_at: z.string().datetime({ offset: true }).nullable().optional(),
  destination: z.string().trim().max(200).nullable().optional(),
  pickup_location: z.string().trim().max(200).nullable().optional(),
  budget_inr: z.number().min(0).nullable().optional(),
  driver_preference: z.enum(['with_driver', 'self_drive']).nullable().optional(),
  vehicle_type: z.string().trim().max(40).nullable().optional(),
});

const followups = {
  purpose: 'What is the trip for?',
  passenger_count: 'How many people will be travelling?',
  start_at: 'What date and time should the rental start?',
  end_at: 'When should the car be returned?',
  pickup_location: 'Where should we pick you up?',
  destination: 'Where are you travelling to?',
  driver_preference: 'Would you like a driver, or do you prefer self-drive?',
};

function parseModelJson(content) {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(cleaned);
}

async function extractSlots(message, currentSlots) {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) return null;
  const endpoint = (process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  const response = await fetch(`${endpoint}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.LLM_MODEL ?? 'gpt-4o-mini',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: `Extract car-rental trip details from the customer message. Current date is ${new Date().toISOString()}. Return only JSON with keys purpose, passenger_count, start_at, end_at, destination, pickup_location, budget_inr, driver_preference, vehicle_type. Use null for unknown values. Dates must be RFC3339 timestamps with timezone. Convert relative dates using the current date. Convert a stated trip duration to an end time. driver_preference must be with_driver or self_drive. A refusal or “no fixed budget” means budget_inr null. Do not invent missing details.`,
        },
        { role: 'assistant', content: JSON.stringify(currentSlots) },
        { role: 'user', content: message },
      ],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`LLM request failed (${response.status})`);
  const body = await response.json();
  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('LLM returned an empty response');
  return slotsSchema.parse(parseModelJson(content));
}

router.post('/turn', asyncRoute(async (request, response) => {
  const input = z.object({ message: z.string().trim().min(1).max(2000), slots: slotsSchema.optional() }).safeParse(request.body);
  if (!input.success) return response.status(400).json({ error: input.error.issues[0].message });
  const currentSlots = input.data.slots ?? {};
  const extracted = await extractSlots(input.data.message, currentSlots);
  if (!extracted) {
    return response.status(503).json({ error: 'The voice assistant needs an LLM API key. Add LLM_API_KEY to the server environment.' });
  }
  const slots = slotsSchema.parse({
    ...currentSlots,
    ...Object.fromEntries(Object.entries(extracted).filter(([, value]) => value !== null)),
  });
  slots.budget_inr ??= null;
  const missing = Object.keys(followups).filter((key) => slots[key] === undefined || slots[key] === null);
  if (missing.length > 0) {
    return response.json({ stage: 'follow_up', slots, question: followups[missing[0]], missing });
  }
  if (new Date(slots.end_at) <= new Date(slots.start_at)) {
    return response.status(400).json({ error: 'The return time must be after the pickup time', slots });
  }

  const result = await query(
    `SELECT c.* FROM cars c
     WHERE c.status NOT IN ('retired', 'maintenance', 'on_trip')
       AND c.seats >= $1
       AND NOT EXISTS (
         SELECT 1 FROM bookings b WHERE b.car_id = c.id
         AND b.status IN ('requested', 'confirmed', 'picked_up')
         AND b.rental_period && tstzrange($2::timestamptz, $3::timestamptz, '[)')
       )
       AND ($4::text IS NULL OR c.vehicle_type ILIKE $4)
       AND ($5::boolean = false OR EXISTS (
         SELECT 1 FROM employees e
         WHERE e.is_active AND e.is_available AND e.job_title ILIKE '%driver%'
           AND (e.licence_expiry IS NULL OR e.licence_expiry >= $3::date)
           AND NOT EXISTS (
             SELECT 1 FROM bookings b WHERE b.driver_employee_id = e.id
               AND b.status IN ('requested', 'confirmed', 'picked_up')
               AND b.rental_period && tstzrange($2::timestamptz, $3::timestamptz, '[)')
           )
       ))
     ORDER BY c.seats, c.daily_rate_without_driver LIMIT 100`,
    [slots.passenger_count, slots.start_at, slots.end_at,
      slots.vehicle_type ? `%${slots.vehicle_type}%` : null, slots.driver_preference === 'with_driver'],
  );
  const cars = result.rows.flatMap((car) => {
    const withDriver = slots.driver_preference === 'with_driver';
    const driverFeePerDay = withDriver
      ? Number(car.daily_rate_with_driver) - Number(car.daily_rate_without_driver)
      : 0;
    const price = calculatePrice({
      dailyRate: car.daily_rate_without_driver,
      driverFeePerDay,
      startAt: slots.start_at,
      endAt: slots.end_at,
    });
    if (slots.budget_inr !== null && price.totalDue > slots.budget_inr) return [];
    return [{
      id: car.id,
      brand: car.brand,
      model: car.model,
      year: car.year,
      vehicle_type: car.vehicle_type,
      seats: car.seats,
      fuel_type: car.fuel_type,
      photo_url: car.photo_url,
      driver_preference: slots.driver_preference,
      price,
      reason: `${car.seats} seats fit your ${slots.passenger_count}-person trip${slots.budget_inr === null ? '' : ` and the ₹${price.totalDue.toLocaleString('en-IN')} total is within budget`}.`,
    }];
  }).slice(0, 3);

  return response.json({
    stage: cars.length ? 'suggestions' : 'no_matches',
    slots,
    cars,
    message: cars.length ? 'Choose a car, review the details, then confirm to request the booking.' : 'No cars match those dates and requirements. Try different dates or a larger budget.',
  });
}));

export default router;