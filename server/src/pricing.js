import { money } from './http.js';

export const RENTAL_TAX_RATE = 0.18;
export const DEPOSIT_RATE = 0.2;

export function calculatePrice({ dailyRate, driverFeePerDay = 0, startAt, endAt, taxRate = RENTAL_TAX_RATE, depositRate = DEPOSIT_RATE }) {
  const start = new Date(startAt).getTime();
  const end = new Date(endAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new RangeError('End date must be after start date');
  }
  if (!Number.isFinite(Number(dailyRate)) || Number(dailyRate) < 0) {
    throw new RangeError('Daily rate must be a non-negative number');
  }
  if (!Number.isFinite(Number(driverFeePerDay)) || Number(driverFeePerDay) < 0) {
    throw new RangeError('Driver fee must be a non-negative number');
  }

  const days = Math.max(1, Math.ceil((end - start) / 86_400_000));
  const rentalSubtotal = money(Number(dailyRate) * days);
  const driverFee = money(Number(driverFeePerDay) * days);
  const taxableAmount = rentalSubtotal + driverFee;
  const taxAmount = money(taxableAmount * taxRate);
  const depositAmount = money(taxableAmount * depositRate);

  return {
    days,
    dailyRate: money(dailyRate),
    rentalSubtotal,
    driverFee,
    taxAmount,
    depositAmount,
    totalDue: money(taxableAmount + taxAmount + depositAmount),
  };
}