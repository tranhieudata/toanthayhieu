const crypto = require('crypto');
const Course = require('../models/Course');
const Exam = require('../models/Exam');
const Homework = require('../models/Homework');
const Lesson = require('../models/Lesson');

const idOf = value => String(value?._id || value || '');

// Exercises attached to a lesson are its homework. A test that no class has been
// given yet is left out, so its questions are not sent to parents early.
const isUnassignedTest = exam => /kiểm tra/i.test((exam.title || '').normalize('NFC'));

function isAutomaticHomework(exam, classId) {
  if (exam.isTemplate) return false;
  const classes = (exam.classSchedules || []).map(item => idOf(item.class));
  return classes.length ? classes.includes(idOf(classId)) : !isUnassignedTest(exam);
}

async function shareToken(Model, doc) {
  if (doc.printShareToken) return doc.printShareToken;
  await Model.updateOne(
    { _id: doc._id, printShareToken: { $in: [null, ''] } },
    { $set: { printShareToken: crypto.randomBytes(18).toString('hex') } },
    { timestamps: false }
  );
  return (await Model.findById(doc._id).select('printShareToken').lean()).printShareToken;
}

// `chosen` holds the exam ids picked in the weekly plan: an empty list means no
// homework, null or undefined means the exercises of the lessons in the session.
async function sessionAssignments({ classId, lessonIds = [], chosen }) {
  const manual = Array.isArray(chosen);
  if (manual ? !chosen.length : !lessonIds.length) return [];
  const exams = await Exam.find(manual ? { _id: { $in: chosen } } : { lesson: { $in: lessonIds } })
    .select('title lesson isTemplate classSchedules printShareToken').sort({ createdAt: 1 }).lean();
  const homeworks = await Homework.find({ class: classId, $or: [
    { sourceExam: { $in: exams.map(exam => exam._id) } },
    ...(manual ? [] : [{ lesson: { $in: lessonIds } }]),
  ] }).select('title lesson sourceExam isPublished printShareToken printShareEnabled').sort({ createdAt: 1 }).lean();

  const order = manual ? chosen.map(idOf) : lessonIds.map(idOf);
  const items = [];
  for (const exam of exams) {
    const given = homeworks.find(homework => idOf(homework.sourceExam) === idOf(exam));
    if (!manual && (given ? given.isPublished === false : !isAutomaticHomework(exam, classId))) continue;
    items.push({ title: exam.title, exam, homework: given, rank: order.indexOf(idOf(manual ? exam : exam.lesson)) });
  }
  const examIds = new Set(exams.map(idOf));
  for (const homework of homeworks) {
    if (examIds.has(idOf(homework.sourceExam)) || homework.isPublished === false) continue;
    items.push({
      title: homework.title,
      homework,
      rank: order.indexOf(idOf(homework.lesson)),
    });
  }
  return items.sort((a, b) => a.rank - b.rank);
}

// Only create public print links when an explicit sharing workflow needs them.
async function sessionHomework(options) {
  const items = await sessionAssignments(options);
  const links = [];
  for (const { title, homework, exam } of items) {
    const path = !homework ? `/print/exam/${await shareToken(Exam, exam)}`
      : homework.printShareEnabled === false ? '' : `/print/homework/${await shareToken(Homework, homework)}`;
    links.push({ title, path });
  }
  return links;
}

// Exercises of every lesson in these courses, for the weekly plan picker and the lesson list.
async function homeworkOptions(courseIds) {
  const lessons = await Lesson.find({ course: { $in: courseIds } }).select('course').lean();
  const courseOf = new Map(lessons.map(lesson => [idOf(lesson), idOf(lesson.course)]));
  const lessonIds = lessons.map(lesson => lesson._id);
  const [exams, homeworks] = await Promise.all([
    Exam.find({ lesson: { $in: lessonIds }, isTemplate: { $ne: true } }).select('title lesson classSchedules.class').sort({ createdAt: 1 }).lean(),
    Homework.find({ lesson: { $in: lessonIds }, isPublished: { $ne: false } }).select('title lesson class sourceExam printShareToken printShareEnabled').sort({ createdAt: 1 }).lean(),
  ]);
  const examIds = new Set(exams.map(idOf));
  return {
    exams: exams.map(exam => ({
      _id: exam._id, title: exam.title, lesson: exam.lesson, course: courseOf.get(idOf(exam.lesson)),
      classes: [...new Set([
        ...(exam.classSchedules || []).map(item => idOf(item.class)),
        ...homeworks.filter(homework => idOf(homework.sourceExam) === idOf(exam)).map(homework => idOf(homework.class)),
      ])],
      isTest: isUnassignedTest(exam),
    })),
    // Homework written for one class, without an exercise behind it.
    homeworks: homeworks.filter(homework => !examIds.has(idOf(homework.sourceExam)))
      .map(({ _id, title, lesson, class: classId, printShareToken, printShareEnabled }) => ({
        _id, title, lesson, class: classId,
        path: printShareToken && printShareEnabled !== false ? `/print/homework/${printShareToken}` : '',
      })),
  };
}

// Checks the exercises chosen in a plan and drops those deleted since.
async function checkPlannedHomework(entries, classCoursesOf) {
  const chosen = entries.filter(entry => entry.homeworkExams?.length);
  if (!chosen.length) return;
  const ids = [...new Set(chosen.flatMap(entry => entry.homeworkExams))];
  const [exams, courses] = await Promise.all([
    Exam.find({ _id: { $in: ids } }).select('lesson').populate('lesson', 'course').lean(),
    Course.find({ exams: { $in: ids } }).select('exams').lean(),
  ]);
  const coursesOf = new Map(exams.map(exam => [idOf(exam), [
    idOf(exam.lesson?.course), ...courses.filter(course => course.exams.some(id => idOf(id) === idOf(exam))).map(idOf),
  ]]));
  const classCourses = await classCoursesOf(chosen.map(entry => entry.class));
  for (const entry of chosen) {
    entry.homeworkExams = entry.homeworkExams.filter(id => coursesOf.has(id));
    const allowed = classCourses.get(idOf(entry.class)) || [];
    if (!entry.homeworkExams.every(id => coursesOf.get(id).some(course => allowed.includes(course)))) {
      throw new Error('Bài tập về nhà phải thuộc khóa học có trong lớp đó');
    }
  }
}

module.exports = { sessionAssignments, sessionHomework, homeworkOptions, checkPlannedHomework };
