# Wayfare Car Rental Management System

Wayfare is a single-garage car rental management app with role-based access for owners, staff, and customers.

## Requirements

- Node.js 20 or newer
- PostgreSQL 14 or newer

## Setup

1. Make sure PostgreSQL is running. PostgreSQL 17 on Windows is supported.
2. Copy `.env.example` to `.env`. Set `DATABASE_URL` to the password selected for your local PostgreSQL user, URL-encoding special characters, and replace `JWT_SECRET` with a long random value.
3. Install dependencies with `npm.cmd install` on Windows (or `npm install` elsewhere).
4. Create `car_rental` with `npm.cmd run db:create-database` (or `npm run db:create-database`).
5. Apply the schema with `npm.cmd run db:migrate` (or `npm run db:migrate`).
6. Keep the local example owner credentials or change `OWNER_EMAIL` and `OWNER_PASSWORD` in `.env`, then run `npm.cmd run db:seed` (`npm run db:seed` elsewhere). This creates the owner plus 15 cars, 8 employees, 20 bookings, attendance, and three months of expenses/payroll.
7. Start the web app and API with `npm.cmd run dev`.
8. Open <http://localhost:5173>.

The API listens on port 4000. Set `CLIENT_ORIGIN` if the frontend is served from a different origin. The browser session is an HTTP-only JWT cookie; each authenticated request reloads the active account and current role from PostgreSQL. Role permissions are enforced by API middleware.

## Production Deployment

The production API service also serves the built React client from the same origin. Build with `npm ci --include=dev && npm run build --workspace client` so Vite is installed even when `NODE_ENV=production`, and start with `npm run start --workspace server`. Set `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, `OWNER_EMAIL`, and `OWNER_PASSWORD` in the host environment. Run `npm run db:migrate --workspace server` and `npm run db:create-owner --workspace server` once from the deployed service. The client uses same-origin API paths in production, so `VITE_API_URL` is not required.

## Android APK

The Capacitor Android wrapper loads the deployed Wayfare site and requires an internet connection. Push to `main` or manually run the **Build Android APK** GitHub Actions workflow. Download the `wayfare-debug-apk` artifact, extract `app-debug.apk`, and install it on the phone. For a local Android build, open `client/android` in Android Studio with JDK 21 installed.

## Local Accounts

The copied example environment creates this local owner account when seeded:

- Owner: `admin@wayfare.local` / `ChangeMeNow!2026`
- Staff: `staff@wayfare.local` / `WayfareDemo!2026`
- Customer: `customer1@wayfare.local` / `WayfareDemo!2026`

These are development-only credentials. Change all passwords before exposing the app to a network. The admin screen opens on owner sign-in; staff and customers use the same sign-in form with their assigned accounts.

To create only the first owner instead of demo data, run `npm.cmd run db:create-owner` after setting `OWNER_EMAIL` and `OWNER_PASSWORD`.

## Features

- Fleet search, filtering, rates, vehicle records, and owner-only add/edit/retire actions.
- Date-range booking availability, server pricing, non-overlap constraints for cars and drivers, licence verification, pickup/return records, late/damage fees, and deposit refunds.
- Owner-only employee records, attendance, advances, deductions, salary payments, expenses, and receipt uploads.
- Owner dashboard and date-range reports for income, expenses, profit, per-car earnings/costs/utilization, CSV download, and print-to-PDF.
- Customer voice/text trip assistant. Set `LLM_API_KEY` (and optionally `LLM_BASE_URL`, `LLM_MODEL`) in `.env`; browser speech recognition is used when supported. Suggestions come only from the fleet database and require an explicit confirmation before booking.

Money is stored as decimal INR amounts and displayed with `₹`. Refundable deposits are excluded from rental income; recorded salary payments are included once through the expense ledger.

## Live Tracking and Mileage Alerts

Install and configure GPS devices with a Traccar server, then set `TRACCAR_URL` and a Traccar API token in `.env`. Add each Traccar device ID to its vehicle from the owner or staff Fleet editor. The API polls Traccar for the latest positions; the Live tracking page refreshes its map and status list automatically.

The system totals GPS distance over the preceding rolling 24 hours. Crossing 300 km creates one alert for that active booking. Customers can provide an E.164 phone number and explicitly opt in to one automated call during account creation or booking. Calls are made only when consent is recorded and `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM_NUMBER` are configured. The Twilio account must be enabled to place calls to the customer region.

Apply the tracking tables and fields with `npm.cmd run db:migrate`. GPS tracking requires an installed, online tracker for each vehicle; without a recent Traccar position the map reports no signal and cannot calculate distance.

## API Overview

- `GET /api/health` reports database readiness (`200` when connected, `503` when PostgreSQL or the schema is unavailable).
- `GET /api/tracking/live` returns the owner/staff live vehicle positions, rolling 24-hour mileage, and alert status.
- `/api/auth`: customer login/registration, owner/staff login, session lookup, logout.
- `/api/cars`: public fleet search and owner-only vehicle management.
- `/api/bookings`: customer-owned booking list/create; staff/owner lifecycle and licence verification.
- `/api/employees`: owner-only employee, attendance, adjustment, and salary-payment endpoints.
- `/api/expenses`: owner-only expenses and receipt upload/download.
- `/api/reports`: owner-only summary, per-car report, and CSV export.
- `/api/assistant/turn`: customer-only LLM-assisted trip extraction and database-backed suggestions.
- `/api/accounts`: owner-only customer directory and account access controls.
- `/api/cars/management`: owner/staff fleet view including maintenance vehicles and condition details.

## Data model

`server/src/schema.sql` defines users and roles, cars, employees and driver details, booking lifecycle and licence verification, salary adjustments/payments, attendance, expenses, and booking status history. PostgreSQL GiST exclusion constraints prevent overlapping active bookings for a car or driver, including simultaneous requests.

## Checks

- `npm.cmd test` runs API role, booking overlap, pricing, and profit tests.
- `npm.cmd run build` builds the React frontend.

Database migration, seeding, and login require a reachable PostgreSQL instance. The assistant requires a valid LLM API key. Never commit `.env` or use the example credentials/secrets in production.