const Class = require('../models/Class');
const Homework = require('../models/Homework');
const Exam = require('../models/Exam');
const Lesson = require('../models/Lesson');
const TeachingSession = require('../models/TeachingSession');
const WeeklyTeachingPlan = require('../models/WeeklyTeachingPlan');
const { findWeeklyPlanEntry } = require('./weeklyPlanLessons');
const { lessonIdsOf } = require('./sessionLessons');
const { writeTeachingSummary, parentHomeworkLinks } = require('./teachingSummary');

const emptySummary = { $in: [null, ''] };
const lessonStatuses = ['planned', 'completed', 'partial'];

function endedSlots(now) {
  // Session dates are stored as UTC calendar dates. The slot times are UTC+7.
  const local = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString();
  const today = new Date(`${local.slice(0, 10)}T00:00:00Z`);
  return {
    weeklyPlanKey: { $exists: true },
    endTime: /^([01]\d|2[0-3]):[0-5]\d$/,
    $or: [
      { date: { $lt: today } },
      { date: { $gte: today, $lt: new Date(today.getTime() + 86400000) }, endTime: { $lte: local.slice(11, 16) } },
    ],
  };
}

async function completeEndedSessions(now = new Date()) {
  const due = await TeachingSession.find({ ...endedSlots(now), weeklyPlanKey: { $type: 'string' }, status: 'planned', holdCompletion: { $ne: true } })
    .select('weeklyPlanKey plannedLesson actualLesson plannedExam endTime updatedAt').lean();
  if (!due.length) return;
  const weeks = [...new Set(due.map(item => item.weeklyPlanKey.split(':')[0]))];
  const plans = await WeeklyTeachingPlan.find({ weekStart: { $in: weeks } }).lean();
  const slots = new Map();
  for (const plan of plans) {
    for (const entry of plan.entries) {
      slots.set(`${plan.weekStart}:${entry.class}:${entry.date}:${entry.startTime}`, entry);
    }
  }
  const updates = [];
  for (const session of due) {
    const slot = slots.get(session.weeklyPlanKey);
    if (!slot || slot.isHoliday || slot.endTime !== session.endTime || !(slot.lesson || slot.exam || slot.topic?.trim())) continue;
    if (String(slot.lesson || '') !== String(session.plannedLesson || '') ||
        String(slot.exam || '') !== String(session.plannedExam || '')) continue;
    updates.push({ updateOne: {
      filter: { _id: session._id, status: 'planned', updatedAt: session.updatedAt },
      update: { $set: { status: 'completed', ...(session.plannedLesson && !session.actualLesson
        ? { actualLesson: session.plannedLesson } : {}) } },
    } });
  }
  if (updates.length) await TeachingSession.bulkWrite(updates);
}

function dueSummaryFilter(now) {
  const { $or, endTime } = endedSlots(now);
  return {
    endTime,
    $or: [
      { weeklyPlanKey: { $exists: true } },
      { status: { $in: ['completed', 'partial'] }, plannedLesson: { $ne: null } },
      { status: { $in: ['completed', 'partial'] }, actualLesson: { $ne: null } },
    ],
    status: { $in: lessonStatuses },
    holdCompletion: { $ne: true },
    summary: emptySummary,
    $and: [
      { $or },
      { $or: [{ summaryRetryAt: null }, { summaryRetryAt: { $lte: now } }] },
    ],
  };
}

function matchingPlan(entry, session) {
  if (!entry) return !session.weeklyPlanKey && ['completed', 'partial'].includes(session.status);
  return !entry.isHoliday && Boolean(entry.lesson || entry.exam || entry.topic?.trim())
    && String(entry.lesson || '') === String(session.plannedLesson || '')
    && String(entry.exam || '') === String(session.plannedExam || '')
    && entry.endTime === session.endTime;
}

async function createDueTeachingSummaries(now = new Date()) {
  const retryAt = new Date(now.getTime() + 15 * 60000);
  for (let i = 0; i < 5; i++) {
    const session = await TeachingSession.findOneAndUpdate(
      dueSummaryFilter(now), { $set: { summaryRetryAt: retryAt } },
      { sort: { date: -1, endTime: 1 }, timestamps: false }
    ).lean();
    if (!session) break;

    try {
      const plan = await findWeeklyPlanEntry(session.class, session.date, session.startTime);
      if (!matchingPlan(plan, session)) continue;

      const lessonId = session.actualLesson || session.plannedLesson;
      const [lesson, cls, homeworks] = await Promise.all([
        lessonId ? Lesson.findById(lessonId).select('title content').lean()
          : session.plannedExam ? Exam.findById(session.plannedExam).select('title').lean()
            : { title: plan.topic },
        Class.findById(session.class).select('name').lean(),
        lessonId ? Homework.find({ class: session.class, lesson: { $in: lessonIdsOf(session) } }).select('printShareToken printShareEnabled').sort({ createdAt: -1 }).lean() : [],
      ]);
      const content = lesson || (plan?.topic?.trim() && { title: plan.topic });
      if (!content || !cls) continue;

      const { summary } = await writeTeachingSummary({
        lesson: content, cls, date: session.date, planningTopic: plan?.topic, planningNote: plan?.note,
        homeworkLinks: parentHomeworkLinks(homeworks, process.env.CLIENT_URL),
        allowFallback: true,
      });
      const latestPlan = await findWeeklyPlanEntry(session.class, session.date, session.startTime);
      if (!matchingPlan(latestPlan, session) || latestPlan?.topic !== plan?.topic || latestPlan?.note !== plan?.note) continue;

      await TeachingSession.updateOne({
        _id: session._id, updatedAt: session.updatedAt, summaryRetryAt: retryAt,
        status: { $in: lessonStatuses }, summary: emptySummary,
      }, { $set: { summary }, $unset: { summaryRetryAt: '' } });
    } catch (error) {
      console.warn(`[Teaching summary] Session ${session._id}: ${error.message}`);
    }
  }
}

// Older plans with only a topic did not create a journal. Never resync or
// delete existing journals while filling these gaps.
async function restoreTopicSessions() {
  const plans = await WeeklyTeachingPlan.find({
    updatedBy: { $ne: null },
    entries: { $elemMatch: { lesson: null, exam: null, topic: /\S/, isHoliday: { $ne: true } } },
  }).lean();
  for (const plan of plans) {
    for (const entry of plan.entries) {
      if (entry.isHoliday || entry.lesson || entry.exam || !entry.topic?.trim()) continue;
      const weeklyPlanKey = [plan.weekStart, entry.class, entry.date, entry.startTime].join(':');
      const slot = { class: entry.class, date: new Date(entry.date), startTime: entry.startTime };
      await TeachingSession.updateOne(
        { $or: [{ weeklyPlanKey }, slot] },
        { $setOnInsert: {
          ...slot, weeklyPlanKey, endTime: entry.endTime, planningNote: entry.note || '',
          createdBy: plan.updatedBy, status: 'planned', createdAt: new Date(), updatedAt: new Date(),
        } },
        { upsert: true, timestamps: false }
      );
    }
  }
}

function startTeachingSummaryWorker() {
  let restored = false;
  let completing = false;
  async function complete() {
    if (completing) return;
    completing = true;
    try {
      await completeEndedSessions();
      if (!restored) {
        await restoreTopicSessions();
        restored = true;
        await completeEndedSessions();
      }
    } catch (error) {
      console.error('[Teaching sessions] Completion failed:', error.message);
    } finally {
      completing = false;
    }
  }
  let running = false;
  let lastSummary = 0;
  async function tick() {
    await complete();
    if (running || Date.now() - lastSummary < 60000) return;
    lastSummary = Date.now();
    running = true;
    try {
      await createDueTeachingSummaries();
    } catch (error) {
      console.error('[Teaching summary] Worker failed:', error.message);
    } finally {
      running = false;
    }
  }
  const timer = setInterval(tick, 30000);
  timer.unref();
  void tick();
}

module.exports = { startTeachingSummaryWorker, createDueTeachingSummaries, dueSummaryFilter, completeEndedSessions, restoreTopicSessions };
