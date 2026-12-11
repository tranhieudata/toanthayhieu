const { TelegramTask } = require('../models/Telegram');
const { localTime, addDateDays } = require('./telegramApi');
const { eventsForDate, syncEventTasks, pendingSubmissions } = require('./telegramData');
const { enqueueNotification } = require('./telegramGroups');

function eventText(event) {
  return `${event.startTime}–${event.endTime} · ${event.className}\n${event.topic}${event.note ? `\n${event.note}` : ''}`;
}

async function dailyText(date, evening = false) {
  const [events, pending, tasks] = await Promise.all([
    eventsForDate(date), pendingSubmissions(1),
    TelegramTask.countDocuments({ date: { $lte: date }, doneAt: null, archivedAt: null, dueAt: { $lte: new Date(`${date}T23:59:59+07:00`) } }),
  ]);
  const outstanding = events.filter(event => event.status === 'planned');
  return `${evening ? '🌙 Tổng kết cuối ngày' : '📚 Lịch dạy hôm nay'} ${date.split('-').reverse().join('/')}\n\n${events.length ? events.map(event => `${event.status === 'completed' ? '✅' : event.status === 'partial' ? '🟡' : '•'} ${eventText(event)}`).join('\n\n') : 'Hôm nay chưa có lịch dạy.'}\n\n${outstanding.length} buổi chưa hoàn tất nhật ký · ${pending.total} bài chưa chấm · ${tasks} việc chưa hoàn thành.`;
}

async function weeklyText(date) {
  const events = (await Promise.all(Array.from({ length: 7 }, (_, index) => eventsForDate(addDateDays(date, index))))).flat();
  const missing = events.filter(event => !event.lessonId);
  return `🗓 Kế hoạch tuần ${date.split('-').reverse().join('/')}\n${events.length} buổi · ${missing.length} buổi chưa chọn bài.\n\n${events.map(event => `${event.date.slice(8)}/${event.date.slice(5, 7)} · ${eventText(event)}`).join('\n\n') || 'Chưa có lịch học trong tuần.'}`;
}

async function scheduleNotifications(config, now = new Date()) {
  const { date } = localTime(now);
  const [today, tomorrow] = await Promise.all([eventsForDate(date), eventsForDate(addDateDays(date, 1))]);
  await syncEventTasks([...today, ...tomorrow]);
  for (const event of today) {
    if (!canNotifyTeachingSession(event, now)) continue;
    await enqueueNotification(config, `teaching-summary:${event.sessionId}`, {
      type: 'teachingSummary', date, sessionId: String(event.sessionId), text: teachingNotificationText(event),
    }, now);
  }
}

function canNotifyTeachingSession(event, now) {
  return Boolean(event?.sessionId && event.hasSummary && event.endAt <= now);
}

function teachingNotificationText(event) {
  return `✅ Đã lưu tóm tắt buổi dạy · ${event.date.split('-').reverse().join('/')}\n${event.startTime}–${event.endTime} · ${event.className}\n${event.topic}`;
}

module.exports = { scheduleNotifications, dailyText, weeklyText, canNotifyTeachingSession, teachingNotificationText };
