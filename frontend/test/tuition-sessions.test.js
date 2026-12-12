import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billingMonthKey, scheduledTuitionDates, tuitionBaseSessions } from '../src/utils/tuitionSessions.js';

test('a class can have multiple sessions on the same day, with only some marked as holidays', () => {
  const billing = {
    period: billingMonthKey(12, 2026),
    effectiveSessions: 2,
    holidaySessions: 3,
    scheduledDates: ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-21', '2026-12-21'],
    holidayDates: ['2026-12-07', '2026-12-21', '2026-12-21'],
  };
  assert.equal(tuitionBaseSessions(billing, '2026-12-14'), 2);
  assert.equal(tuitionBaseSessions(billing, '2026-12-21'), 1);
});

test('tuition counts the join date and only applies dated holidays in the eligible period', () => {
  const scheduledDates = scheduledTuitionDates([{ dayOfWeek: 1 }], 12, 2026);
  assert.deepEqual(scheduledDates, ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
  const billing = { period: billingMonthKey(12, 2026), effectiveSessions: 3, holidaySessions: 1, scheduledDates, holidayDates: ['2026-12-07'] };
  assert.equal(tuitionBaseSessions(billing, '2026-11-30'), 3);
  assert.equal(tuitionBaseSessions(billing, '2026-12-14'), 3);
  assert.equal(tuitionBaseSessions({ ...billing, holidayDates: ['2026-12-28'] }, '2026-12-14'), 2);
  assert.equal(tuitionBaseSessions({ ...billing, holidayDates: [] }, '2026-12-14'), 2);
  assert.equal(tuitionBaseSessions(billing, '2027-01-01'), 0);
  assert.equal(tuitionBaseSessions(billing, ''), 3);
});
