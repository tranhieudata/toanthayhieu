const Lesson = require('../models/Lesson');
const ClassEnrollment = require('../models/ClassEnrollment');
const Class = require('../models/Class');
const Exam = require('../models/Exam');
const ExamResult = require('../models/ExamResult');

function isLessonOpenForClass(lessonSetting, now = new Date()) {
  if (!lessonSetting) return false;
  if (lessonSetting.isVisible) return true;
  if (!lessonSetting.autoOpenAt) return false;
  return new Date(lessonSetting.autoOpenAt) <= now;
}

function isPassingExamResult(result) {
  if (!result || result.status !== 'graded') return false;
  if (result.maxScore > 0) {
    return (result.totalScore / result.maxScore) * 10 > 5;
  }
  return result.totalScore > 5;
}

async function getStudentLessonAccess(studentId, courseId) {
  const enrollments = await ClassEnrollment.find({ student: studentId, status: 'approved' }).select('class');
  const classIds = enrollments.map((enrollment) => enrollment.class);
  const studentClass = await Class.findOne({ _id: { $in: classIds }, courses: courseId })
    .select('lessonVisibility');

  if (!studentClass) {
    return { error: { status: 403, message: 'Bạn chưa được duyệt vào lớp học chứa khóa học này' } };
  }

  const lessons = await Lesson.find({ course: courseId, isPublished: true })
    .select('_id order')
    .sort({ order: 1, createdAt: 1 });

  const lessonIds = lessons.map((lesson) => lesson._id);
  const exams = await Exam.find({
    lesson: { $in: lessonIds },
    'classSchedules.class': studentClass._id,
  }).select('_id lesson');

  const examIds = exams.map((exam) => exam._id);
  const results = examIds.length > 0
    ? await ExamResult.find({
        exam: { $in: examIds },
        student: studentId,
      }).select('exam totalScore maxScore status')
    : [];

  const resultMap = new Map(results.map((result) => [result.exam.toString(), result]));
  const examMapByLesson = exams.reduce((map, exam) => {
    const lessonId = exam.lesson.toString();
    if (!map.has(lessonId)) map.set(lessonId, []);
    map.get(lessonId).push(exam._id.toString());
    return map;
  }, new Map());

  const settingsMap = new Map(
    (studentClass.lessonVisibility || []).map((setting) => [setting.lesson.toString(), setting])
  );

  const lessonAccessMap = {};
  const accessibleLessonIds = [];
  let progressionUnlocked = true;

  lessons.forEach((lesson) => {
    const lessonId = lesson._id.toString();
    const lessonSetting = settingsMap.get(lessonId);
    const openedForClass = isLessonOpenForClass(lessonSetting);
    const accessible = progressionUnlocked && openedForClass;

    lessonAccessMap[lessonId] = {
      accessible,
      reason: progressionUnlocked ? 'visibility' : 'exam',
    };

    if (accessible) accessibleLessonIds.push(lessonId);

    const lessonExamIds = examMapByLesson.get(lessonId) || [];
    if (lessonExamIds.length > 0) {
      progressionUnlocked = progressionUnlocked && lessonExamIds.some((examId) =>
        isPassingExamResult(resultMap.get(examId))
      );
    }
  });

  return { studentClass, lessonAccessMap, accessibleLessonIds };
}

module.exports = { getStudentLessonAccess };
