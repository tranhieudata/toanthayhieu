const Class = require('../models/Class');
const Lesson = require('../models/Lesson');
const WeeklyTeachingPlan = require('../models/WeeklyTeachingPlan');
const { sessionDayRange } = require('./teachingSessionDates');

function planDateKeys(date) {
  const day = sessionDayRange(date).$gte;
  const dateKey = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return { dateKey, weekStart: day.toISOString().slice(0, 10) };
}

function sortedClassEntries(plan, classId) {
  return (plan?.entries || []).filter(entry => String(entry.class) === String(classId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

async function findWeeklyPlanEntry(classId, date, startTime) {
  const { dateKey, weekStart } = planDateKeys(date);
  const plan = await WeeklyTeachingPlan.findOne({ weekStart }).lean();
  return sortedClassEntries(plan, classId).find(entry => entry.date === dateKey && (!startTime || entry.startTime === startTime));
}

async function findClassTeachingPlans(classId, date, startTime) {
  const { dateKey, weekStart } = planDateKeys(date);
  const plan = await WeeklyTeachingPlan.findOne({ weekStart }).lean();
  const entries = sortedClassEntries(plan, classId);
  const slots = entries.filter(entry => entry.date === dateKey);
  const selected = slots.find(entry => !startTime || entry.startTime === startTime);
  const isTeachingPlan = entry => !entry.isHoliday && Boolean(entry.lesson || entry.exam || entry.topic?.trim() || entry.note?.trim());
  let previousPlan = entries.findLast(entry => isTeachingPlan(entry) && (
    entry.date < dateKey || (entry.date === dateKey && entry.startTime < (startTime || selected?.startTime || ''))
  ));
  if (!previousPlan) {
    const olderPlan = await WeeklyTeachingPlan.findOne({
      weekStart: { $lt: weekStart },
      entries: { $elemMatch: {
        class: classId, isHoliday: { $ne: true },
        $or: [{ lesson: { $ne: null } }, { exam: { $ne: null } }, { topic: /\S/ }, { note: /\S/ }],
      } },
    }).sort({ weekStart: -1 }).lean();
    previousPlan = sortedClassEntries(olderPlan, classId).findLast(isTeachingPlan);
  }
  const [calendarEntry] = selected ? await resolveWeeklyPlanLessons([selected]) : [];
  return { slots, calendarEntry: calendarEntry || null, previousPlan: previousPlan || null };
}

// Old plans stored only a title. Resolve it only when one lesson in the
// class's courses matches exactly; never substitute the next lesson.
async function resolveWeeklyPlanLessons(entries) {
  const legacy = entries.filter(entry => !entry.isHoliday && !entry.lesson && !entry.exam && entry.topic?.trim());
  if (!legacy.length) return entries;
  const classes = await Class.find({ _id: { $in: [...new Set(legacy.map(entry => String(entry.class)))] } }).select('courses');
  const classCourses = new Map(classes.map(cls => [String(cls._id), (cls.courses || []).map(course => String(course._id || course))]));
  const courseIds = [...new Set([...classCourses.values()].flat())];
  if (!courseIds.length) return entries;
  const lessons = await Lesson.find({ course: { $in: courseIds }, title: { $in: [...new Set(legacy.map(entry => entry.topic.trim()))] } }).select('title course');
  return entries.map(entry => {
    if (entry.isHoliday || entry.lesson || entry.exam || !entry.topic?.trim()) return entry;
    const courses = classCourses.get(String(entry.class)) || [];
    const matches = lessons.filter(lesson => lesson.title === entry.topic.trim() && courses.includes(String(lesson.course?._id || lesson.course)));
    return matches.length === 1 ? { ...entry, lesson: matches[0]._id } : entry;
  });
}

module.exports = { planDateKeys, resolveWeeklyPlanLessons, findWeeklyPlanEntry, findClassTeachingPlans };
