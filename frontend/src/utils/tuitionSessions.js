export function billingMonthKey(month, year) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function scheduledTuitionDates(schedules = [], month, year) {
  const weekdays = new Set(schedules.map(schedule => schedule.dayOfWeek));
  const dates = [];
  for (const date = new Date(Date.UTC(year, month - 1, 1)); date.getUTCMonth() === month - 1; date.setUTCDate(date.getUTCDate() + 1)) {
    if (weekdays.has(date.getUTCDay())) dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
}

export function tuitionBaseSessions({ period, effectiveSessions, holidaySessions, scheduledDates, holidayDates }, joinedOn) {
  if (!joinedOn || joinedOn.slice(0, 7) < period) return effectiveSessions;
  if (joinedOn.slice(0, 7) > period) return 0;
  const scheduledFromJoin = scheduledDates.filter(date => date >= joinedOn).length;
  const datedHolidaysFromJoin = holidayDates.filter(date => date >= joinedOn).length;
  const undatedHolidays = Math.max(0, holidaySessions - holidayDates.length);
  return Math.min(effectiveSessions, Math.max(0, scheduledFromJoin - datedHolidaysFromJoin - undatedHolidays));
}
