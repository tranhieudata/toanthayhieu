function billingMonthKey(month, year) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

function scheduledTuitionDates(schedules, month, year) {
  const weekdays = new Set(schedules.map(schedule => schedule.dayOfWeek));
  const dates = [];
  for (const date = new Date(Date.UTC(year, month - 1, 1)); date.getUTCMonth() === month - 1; date.setUTCDate(date.getUTCDate() + 1)) {
    if (weekdays.has(date.getUTCDay())) dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
}

function tuitionBaseSessions({ month, year, totalSessions, holidaySessions = 0, scheduledDates, holidayDates = [] }, joinedOn) {
  const period = billingMonthKey(month, year);
  if (!joinedOn || joinedOn.slice(0, 7) < period) return null;
  if (joinedOn.slice(0, 7) > period) return 0;

  const scheduledFromJoin = scheduledDates.filter(date => date >= joinedOn).length;
  const datedHolidaysFromJoin = holidayDates.filter(date => date >= joinedOn).length;
  const undatedHolidays = Math.max(0, holidaySessions - holidayDates.length);
  const effectiveSessions = Math.max(0, totalSessions - holidaySessions);
  return Math.min(effectiveSessions, Math.max(0, scheduledFromJoin - datedHolidaysFromJoin - undatedHolidays));
}

function calculateTuition(record, adjustment) {
  const effectiveSessions = Math.max(0, record.totalSessions - (record.holidaySessions || 0));
  const baseSessions = adjustment.baseSessions ?? effectiveSessions;
  const sessions = Math.max(0, baseSessions - (adjustment.absentSessions || 0) + (adjustment.extraSessions || 0));
  const value = adjustment.discountValue || 0;
  const discount = adjustment.discountType === 'percent'
    ? Math.round(record.feePerSession * value / 100)
    : value;
  const fullDiscount = adjustment.discountType === 'percent' && value === 100;
  const netFeePerSession = fullDiscount ? 0 : Math.max(0, record.feePerSession - discount);

  return { sessions, netFeePerSession, amount: sessions * netFeePerSession };
}

const invalidDiscountMessage = 'Mức giảm mỗi buổi phải từ 0 đến 100% hoặc là số nguyên không âm tính bằng đồng.';

function isValidTuitionDiscount(discount) {
  const { discountType, discountValue } = discount || {};
  if (!Number.isFinite(discountValue) || discountValue < 0) return false;
  return (
    (discountType === 'percent' && discountValue <= 100)
    || (discountType === 'fixed' && Number.isSafeInteger(discountValue))
  );
}

module.exports = { billingMonthKey, calculateTuition, isValidTuitionDiscount, invalidDiscountMessage, scheduledTuitionDates, tuitionBaseSessions };

