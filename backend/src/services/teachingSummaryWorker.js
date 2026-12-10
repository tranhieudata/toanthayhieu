const Class = require('../models/Class');
const Homework = require('../models/Homework');
const Lesson = require('../models/Lesson');
const TeachingSession = require('../models/TeachingSession');
const { findWeeklyPlanEntry } = require('./weeklyPlanLessons');
const { writeTeachingSummary, parentHomeworkLinks } = require('./teachingSummary');

const emptySummary = { $in: [null, ''] };
const lessonStatuses = ['planned', 'completed', 'partial'];

function dueSummaryFilter(now) {
  // Session dates are stored as UTC calendar dates. The slot times are UTC+7.
  const local = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString();
  const today = new Date(`${local.slice(0, 10)}T00:00:00Z`);
  return {
    weeklyPlanKey: { $exists: true },
    plannedLesson: { $ne: null },
    status: { $in: lessonStatuses },
    summary: emptySummary,
    endTime: /^([01]\d|2[0-3]):[0-5]\d$/,
    $and: [
      { $or: [
        { date: { $lt: today } },
        { date: { $gte: today, $lt: new Date(today.getTime() + 86400000) }, endTime: { $lte: local.slice(11, 16) } },
      ] },
      { $or: [{ summaryRetryAt: null }, { summaryRetryAt: { $lte: now } }] },
    ],
  };
}

function matchingPlan(entry, session) {
  return entry && !entry.isHoliday && String(entry.lesson) === String(session.plannedLesson)
    && entry.endTime === session.endTime;
}

async function createDueTeachingSummaries(now = new Date()) {
  if (!process.env.GEMINI_API_KEY) return;
  const retryAt = new Date(now.getTime() + 15 * 60000);
  for (let i = 0; i < 5; i++) {
    const session = await TeachingSession.findOneAndUpdate(
      dueSummaryFilter(now), { $set: { summaryRetryAt: retryAt } },
      { sort: { date: 1, endTime: 1 }, timestamps: false }
    ).lean();
    if (!session) break;

    try {
      const plan = await findWeeklyPlanEntry(session.class, session.date, session.startTime);
      if (!matchingPlan(plan, session)) continue;

      const lessonId = session.actualLesson || session.plannedLesson;
      const [lesson, cls, homeworks] = await Promise.all([
        Lesson.findById(lessonId).select('title content').lean(),
        Class.findById(session.class).select('name').lean(),
        Homework.find({ class: session.class, lesson: lessonId }).select('printShareToken printShareEnabled').sort({ createdAt: -1 }).lean(),
      ]);
      if (!lesson || !cls) continue;

      const { summary } = await writeTeachingSummary({
        lesson, cls, date: session.date, planningTopic: plan.topic, planningNote: plan.note,
        homeworkLinks: parentHomeworkLinks(homeworks, process.env.CLIENT_URL),
      });
      const latestPlan = await findWeeklyPlanEntry(session.class, session.date, session.startTime);
      if (!matchingPlan(latestPlan, session) || latestPlan.topic !== plan.topic || latestPlan.note !== plan.note) continue;

      await TeachingSession.updateOne({
        _id: session._id, updatedAt: session.updatedAt, summaryRetryAt: retryAt,
        status: { $in: lessonStatuses }, summary: emptySummary,
      }, { $set: { summary }, $unset: { summaryRetryAt: '' } });
    } catch (error) {
      console.warn(`[Teaching summary] Session ${session._id}: ${error.message}`);
    }
  }
}

function startTeachingSummaryWorker() {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      await createDueTeachingSummaries();
    } catch (error) {
      console.error('[Teaching summary] Worker failed:', error.message);
    } finally {
      running = false;
    }
  }
  const timer = setInterval(tick, 60000);
  timer.unref();
  void tick();
}

module.exports = { startTeachingSummaryWorker, createDueTeachingSummaries, dueSummaryFilter };
