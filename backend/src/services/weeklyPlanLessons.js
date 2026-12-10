const Class = require('../models/Class');
const Lesson = require('../models/Lesson');
const WeeklyTeachingPlan = require('../models/WeeklyTeachingPlan');
const { sessionDayRange } = require('./teachingSessionDates');

async function findWeeklyPlanEntry(classId, date, startTime) {
  const day = sessionDayRange(date).$gte;
  const dateKey = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  const plan = await WeeklyTeachingPlan.findOne({ weekStart: day.toISOString().slice(0, 10) }).lean();
  return plan?.entries?.find(entry => String(entry.class) === String(classId)
    && entry.date === dateKey && (!startTime || entry.startTime === startTime));
}

// Old plans stored only a title. Resolve it only when one lesson in the
// class's courses matches exactly; never substitute the next lesson.
async function resolveWeeklyPlanLessons(entries) {
  const legacy = entries.filter(entry => !entry.isHoliday && !entry.lesson && entry.topic?.trim());
  if (!legacy.length) return entries;
  const classes = await Class.find({ _id: { $in: [...new Set(legacy.map(entry => String(entry.class)))] } }).select('courses');
  const classCourses = new Map(classes.map(cls => [String(cls._id), (cls.courses || []).map(course => String(course._id || course))]));
  const courseIds = [...new Set([...classCourses.values()].flat())];
  if (!courseIds.length) return entries;
  const lessons = await Lesson.find({ course: { $in: courseIds }, title: { $in: [...new Set(legacy.map(entry => entry.topic.trim()))] } }).select('title course');
  return entries.map(entry => {
    if (entry.isHoliday || entry.lesson || !entry.topic?.trim()) return entry;
    const courses = classCourses.get(String(entry.class)) || [];
    const matches = lessons.filter(lesson => lesson.title === entry.topic.trim() && courses.includes(String(lesson.course?._id || lesson.course)));
    return matches.length === 1 ? { ...entry, lesson: matches[0]._id } : entry;
  });
}

module.exports = { resolveWeeklyPlanLessons, findWeeklyPlanEntry };
