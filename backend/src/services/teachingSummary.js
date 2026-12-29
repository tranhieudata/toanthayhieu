const Class = require('../models/Class');
const Exam = require('../models/Exam');
const Lesson = require('../models/Lesson');
const TeachingSession = require('../models/TeachingSession');
const { sessionDayRange } = require('./teachingSessionDates');
const { findWeeklyPlanEntry } = require('./weeklyPlanLessons');
const { lessonIdsOf } = require('./sessionLessons');
const { sessionHomework } = require('./sessionHomework');

const summaryDateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
});

// Titles are sent as plain text, so LaTeX delimiters are removed.
const plainTitle = value => String(value || '').replace(/\\[()[\]]|\$/g, '').replace(/\s+/g, ' ').trim();

function homeworkLines(homework) {
  if (!homework.length) return [];
  if (homework.length === 1) return [`- BTVN: ${homework[0].url || plainTitle(homework[0].title)}`];
  return ['- BTVN:', ...homework.map(item => `  + ${plainTitle(item.title).replace(/^BTVN[\s:–-]+(?=\S)/i, '')}${item.url ? `: ${item.url}` : ''}`)];
}

function formatTeachingSummary({ className, date, reviewHomework, lessons = [], exam, topic, homework = [] }) {
  const name = plainTitle(className).replace(/^lớp(?:\s+|$)/i, '');
  const titles = lessons.map(lesson => `${plainTitle(lesson.title)}${lesson.continued ? ' (tiếp theo)' : ''}`).join('; ') || plainTitle(topic);
  return [
    `Kính gửi phụ huynh${name ? ` lớp ${name}` : ''},`,
    `Thầy gửi nội dung buổi học ngày ${summaryDateFormat.format(sessionDayRange(date).$gte)}:`,
    ...(reviewHomework ? ['- Chữa BTVN buổi trước'] : []),
    exam ? `- Làm đề: ${plainTitle(exam.title)}` : `- Học nội dung: ${titles}`,
    ...homeworkLines(homework),
  ].join('\n');
}

function findPreviousTaughtSession(classId, date, startTime) {
  const day = sessionDayRange(date);
  return TeachingSession.findOne({
    class: classId, status: { $in: ['planned', 'completed', 'partial'] },
    $or: [{ date: { $lt: day.$gte } }, ...(startTime ? [{ date: day, startTime: { $lt: startTime } }] : [])],
  }).sort({ date: -1, startTime: -1 }).lean();
}

// Returns null when the session has no lesson, exam or topic.
async function writeTeachingSummary({ classId, date, startTime, lessonIds = [], examId, plan, baseUrl = process.env.CLIENT_URL }) {
  const [cls, found, exam, previous] = await Promise.all([
    Class.findById(classId).select('name').lean(),
    lessonIds.length ? Lesson.find({ _id: { $in: lessonIds } }).select('title').lean() : [],
    examId ? Exam.findById(examId).select('title').lean() : null,
    findPreviousTaughtSession(classId, date, startTime),
  ]);
  const lessons = lessonIds.map(id => found.find(lesson => String(lesson._id) === String(id))).filter(Boolean);
  if (!cls || !(lessons.length || exam || plan?.topic?.trim())) return null;

  const previousPlan = previous?.startTime ? await findWeeklyPlanEntry(classId, previous.date, previous.startTime) : null;
  const previousLessonIds = previous && !previous.plannedExam ? lessonIdsOf(previous) : [];
  const [homework, reviewed] = await Promise.all([
    sessionHomework({ classId, lessonIds: exam ? [] : lessons.map(lesson => String(lesson._id)), chosen: plan?.homeworkExams }),
    previous ? sessionHomework({ classId, lessonIds: previousLessonIds, chosen: previousPlan?.homeworkExams }) : [],
  ]);
  return formatTeachingSummary({
    className: cls.name, date, exam, topic: plan?.topic, reviewHomework: reviewed.length > 0,
    lessons: lessons.map(lesson => ({
      title: lesson.title,
      continued: previous?.status === 'partial' && previousLessonIds.includes(String(lesson._id)),
    })),
    homework: homework.map(item => ({
      title: item.title, url: item.path && baseUrl ? new URL(item.path, baseUrl).href : item.path,
    })),
  });
}

module.exports = { writeTeachingSummary, formatTeachingSummary };
