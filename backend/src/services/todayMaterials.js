const Class = require('../models/Class');
const ClassEnrollment = require('../models/ClassEnrollment');
const Lesson = require('../models/Lesson');
const WeeklyTeachingPlan = require('../models/WeeklyTeachingPlan');
const TeachingSession = require('../models/TeachingSession');
const { planDateKeys, resolveWeeklyPlanLessons } = require('./weeklyPlanLessons');
const { sessionDayRange } = require('./teachingSessionDates');
const { lessonIdsOf } = require('./sessionLessons');
const { sessionAssignments } = require('./sessionHomework');
const { getStudentLessonAccess } = require('./studentLessonAccess');

const slotKey = slot => String(slot.class) + ':' + (slot.startTime || '');

async function todayMaterials(user, now = new Date()) {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);
  const { weekStart } = planDateKeys(date);
  const admin = user.role === 'admin';
  const allowed = admin ? null : await ClassEnrollment.distinct('class', { student: user._id, status: 'approved' });
  const [plan, sessions] = await Promise.all([
    WeeklyTeachingPlan.findOne({ weekStart }).select('entries').lean(),
    TeachingSession.find({ date: sessionDayRange(date), ...(admin ? {} : { class: { $in: allowed } }) })
      .select('class startTime actualLesson plannedLesson extraLessons status plannedExam').lean(),
  ]);
  const entries = (plan?.entries || []).filter(item => item.date === date &&
    (admin || allowed.some(id => String(id) === String(item.class))));
  const slots = new Map(entries.map(entry => [slotKey(entry), entry]));
  for (const session of sessions) {
    const key = slotKey(session);
    const planned = slots.get(key);
    slots.set(key, {
      ...planned, ...session,
      lesson: session.actualLesson || session.plannedLesson || planned?.lesson,
      extraLessons: session.extraLessons?.length ? session.extraLessons : planned?.extraLessons,
      isHoliday: planned?.isHoliday || ['skipped', 'rescheduled'].includes(session.status),
    });
  }
  const active = [...slots.values()].filter(item => !item.isHoliday).sort((a,b) =>
    (a.startTime || '').localeCompare(b.startTime || ''));
  const result = { date, lessons: [], homeworks: [] };
  if (!active.length) return result;
  const resolved = await resolveWeeklyPlanLessons(active);
  const [classes, lessons] = await Promise.all([
    Class.find({ _id: { $in: active.map(item => item.class) }, isActive: true })
      .select(admin ? 'name courses' : 'name courses students').lean(),
    Lesson.find({ _id: { $in: resolved.flatMap(lessonIdsOf) }, ...(admin ? {} : { isPublished: true }) })
      .select('title course').lean(),
  ]);
  const access = new Map();
  if (!admin) {
    await Promise.all([...new Set(lessons.map(item => String(item.course)))].map(async course => {
      access.set(course, await getStudentLessonAccess(user._id, course));
    }));
  }
  const seen = new Set();
  function add(list, item) {
    const key = [item.classId, item.type, item.id].join(':');
    if (!seen.has(key)) list.push(item);
    seen.add(key);
  }
  for (const slot of resolved) {
    const classId = String(slot.class);
    const cls = classes.find(item => String(item._id) === classId);
    if (!cls) continue;
    const info = { classId, className: cls.name, startTime: slot.startTime || '' };
    const lessonIds = lessonIdsOf(slot);
    for (const id of lessonIds) {
      const lesson = lessons.find(item => String(item._id) === id);
      if (!lesson || !cls.courses.some(course => String(course) === String(lesson.course))) continue;
      const permission = access.get(String(lesson.course));
      if (!admin && (String(permission?.studentClass?._id) !== classId || !permission?.lessonAccessMap?.[id]?.accessible)) continue;
      add(result.lessons, { ...info, type: 'lesson', id, title: lesson.title });
    }
    if (!admin && !cls.students.some(student => String(student) === String(user._id))) continue;
    const assignments = await sessionAssignments({ classId, lessonIds, chosen: slot.homeworkExams });
    for (const { homework, exam } of assignments) {
      if (!admin && !homework?.isPublished) continue;
      const target = homework || exam;
      add(result.homeworks, { ...info, type: homework ? 'homework' : 'exam', id: String(target._id), title: target.title });
    }
  }
  return result;
}

module.exports = { todayMaterials };
