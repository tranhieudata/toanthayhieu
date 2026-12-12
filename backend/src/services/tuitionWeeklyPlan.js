const WeeklyTeachingPlan = require('../models/WeeklyTeachingPlan');

async function loadTuitionPlanEntries(classId, period) {
  const plans = await WeeklyTeachingPlan.find({
    entries: { $elemMatch: { class: classId, date: { $gte: `${period}-01`, $lte: `${period}-31` } } },
  }).select('entries').lean();
  return plans.flatMap(plan => plan.entries.filter(entry =>
    String(entry.class) === String(classId) && entry.date.startsWith(`${period}-`)));
}

async function loadTuitionWeeklyPlan(classroom, period) {
  const entries = await loadTuitionPlanEntries(classroom._id, period);
  const slots = new Map();
  const start = classroom.startDate?.toISOString().slice(0, 10);
  const end = classroom.endDate?.toISOString().slice(0, 10);
  const schedules = (classroom.schedules || []).filter(({ startTime, endTime }) => startTime && endTime > startTime);
  for (const day = new Date(`${period}-01T00:00:00Z`); day.toISOString().startsWith(period); day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    if (classroom.isActive === false || (start && date < start) || (end && date > end)) continue;
    for (const schedule of schedules) {
      if (schedule.dayOfWeek === day.getUTCDay()) {
        slots.set(`${date}:${schedule.startTime}`, { date, startTime: schedule.startTime });
      }
    }
  }
  // Match the weekly calendar: saved entries replace recurring slots at the same time.
  for (const entry of entries) slots.set(`${entry.date}:${entry.startTime}`, entry);
  const sessions = [...slots.values()].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  const plannedHolidays = sessions.filter(entry => entry.isHoliday)
    .map(({ date, startTime, endTime, note }) => ({ date, startTime, endTime, note }));
  return {
    scheduledDates: sessions.map(entry => entry.date),
    holidayDates: plannedHolidays.map(entry => entry.date),
    totalSessions: sessions.length,
    holidaySessions: plannedHolidays.length,
    plannedHolidays,
  };
}

module.exports = { loadTuitionPlanEntries, loadTuitionWeeklyPlan };
