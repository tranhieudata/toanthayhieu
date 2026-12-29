const AssistantDraft = require('../../models/AssistantDraft');
const TeachingSession = require('../../models/TeachingSession');
const { eventsForDate, pendingSubmissions } = require('../telegramData');
const { localTime, addDateDays } = require('../telegramApi');
const { idOf, dayKey } = require('./shared');
const { prepKey } = require('./lessonPrep');

// What needs the teacher's attention, read from saved data without the AI.
async function assistantOverview() {
  const now = localTime(), today = now.date;
  const [days, pending, unconfirmed] = await Promise.all([
    Promise.all(Array.from({ length: 7 }, (_, index) => eventsForDate(addDateDays(today, index)))),
    pendingSubmissions(1),
    TeachingSession.find({ status: 'planned', date: { $gte: new Date(`${addDateDays(today, -14)}T00:00:00Z`), $lt: new Date(`${today}T00:00:00Z`) } })
      .select('class date startTime').populate('class', 'name').sort({ date: -1 }).lean(),
  ]);
  const events = days.flat().filter(event => event.date > today || (event.endTime || event.startTime) > now.time);
  const keyOf = event => prepKey({ classId: event.classId, date: event.date, startTime: event.startTime });
  const prepared = new Set((await AssistantDraft.find({ key: { $in: events.map(keyOf) }, data: { $ne: null } }).select('key').lean()).map(draft => draft.key));
  return {
    today, pending: pending.total,
    events: events.map(({ classId, className, date, startTime, endTime, topic, lessonId, status }) => ({
      classId, className, date, startTime, endTime, topic, status, planned: Boolean(lessonId) || topic !== 'Chưa chọn bài dự kiến',
      prepared: prepared.has(keyOf({ classId, date, startTime })),
    })),
    unconfirmed: unconfirmed.filter(session => session.class).map(session => ({ classId: idOf(session.class), className: session.class.name, date: dayKey(session.date), startTime: session.startTime })),
  };
}

module.exports = { assistantOverview };
