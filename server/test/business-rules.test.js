import test from 'node:test';
import assert from 'node:assert/strict';
import { intervalsOverlap } from '../src/http.js';
import { distanceDeltaKm } from '../src/mileage.js';
import { calculatePrice } from '../src/pricing.js';
import { calculateProfit } from '../src/profit.js';

test('price includes day count, driver charge, tax, refundable deposit, and total', () => {
  const price = calculatePrice({
    dailyRate: 600,
    driverFeePerDay: 200,
    startAt: '2030-01-01T10:00:00Z',
    endAt: '2030-01-03T10:00:00Z',
  });

  assert.deepEqual(price, {
    days: 2,
    dailyRate: 600,
    rentalSubtotal: 1200,
    driverFee: 400,
    taxAmount: 288,
    depositAmount: 320,
    totalDue: 2208,
  });
});

test('price rounds partial rental days up and rejects invalid date ranges', () => {
  const price = calculatePrice({
    dailyRate: 500,
    startAt: '2030-01-01T10:00:00Z',
    endAt: '2030-01-02T09:00:00Z',
  });
  assert.equal(price.days, 1);
  assert.throws(() => calculatePrice({
    dailyRate: 500,
    startAt: '2030-01-02T10:00:00Z',
    endAt: '2030-01-01T10:00:00Z',
  }), RangeError);
});

test('adjacent booking intervals do not overlap; intersecting intervals do', () => {
  assert.equal(intervalsOverlap('2030-01-01T10:00:00Z', '2030-01-02T10:00:00Z', '2030-01-02T10:00:00Z', '2030-01-03T10:00:00Z'), false);
  assert.equal(intervalsOverlap('2030-01-01T10:00:00Z', '2030-01-02T10:00:00Z', '2030-01-01T11:00:00Z', '2030-01-02T11:00:00Z'), true);
});

test('tracker odometer deltas accumulate in kilometres and safely handle counter resets', () => {
  assert.equal(distanceDeltaKm(105000, 100000, 0), 5);
  assert.equal(distanceDeltaKm(2500, 100000, 7800), 7.8);
  assert.equal(distanceDeltaKm(80000, null, 1200), 1.2);
  assert.equal(distanceDeltaKm(null, null, null), 0);
});

test('profit includes rental, driver, and fees, less expenses but not refundable deposits', () => {
  assert.deepEqual(calculateProfit({
    rentalIncome: 1200,
    driverIncome: 400,
    lateFees: 50,
    damageFees: 0,
    expenses: 900,
  }), { income: 1650, expenses: 900, netProfit: 750 });
});
