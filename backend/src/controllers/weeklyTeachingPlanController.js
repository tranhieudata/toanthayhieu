const mongoose = require('mongoose');
const WeeklyTeachingPlan = require('../models/WeeklyTeachingPlan');
const Class = require('../models/Class');
const Lesson = require('../models/Lesson');
const Exam = require('../models/Exam');
const Course = require('../models/Course');
const { syncWeeklyTeachingSessions } = require('../services/syncWeeklyTeachingSessions');
const { resolveWeeklyPlanLessons } = require('../services/weeklyPlanLessons');
const { checkPlannedHomework } = require('../services/sessionHomework');
const { lessonIdsOf, lessonTitles } = require('../services/sessionLessons');

function validateWeekStart(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || date.getUTCDay() !== 1) {
    throw new Error('Ngày bắt đầu tuần phải là thứ Hai hợp lệ');
  }
  return date;
}

function validateEntries(weekStart, entries) {
  const start = validateWeekStart(weekStart).getTime();
  if (!Array.isArray(entries) || entries.length > 500) throw new Error('Danh sách buổi dạy không hợp lệ');
  const keys = new Set();
  return entries.map(entry => {
    const date = new Date(`${entry.date}T00:00:00Z`);
    if (!mongoose.isValidObjectId(entry.class) || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date || '') || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== entry.date || date.getTime() < start || date.getTime() >= start + 7 * 86400000) throw new Error('Buổi dạy phải thuộc tuần đang chọn và có lớp hợp lệ');
    if (![entry.startTime, entry.endTime].every(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) || entry.endTime <= entry.startTime) throw new Error('Giờ kết thúc phải sau giờ bắt đầu');
    const key = `${entry.class}:${entry.date}:${entry.startTime}`;
    if (keys.has(key)) throw new Error('Kế hoạch bị trùng buổi dạy');
    keys.add(key);
    if (typeof (entry.topic ?? '') !== 'string' || typeof (entry.note ?? '') !== 'string') throw new Error('Nội dung kế hoạch không hợp lệ');
    if ((entry.topic || '').length > 500 || (entry.note || '').length > 2000) throw new Error('Bài dự kiến tối đa 500 ký tự, ghi chú tối đa 2000 ký tự');
    if (entry.lesson && !mongoose.isValidObjectId(entry.lesson)) throw new Error('Bài dự kiến không hợp lệ');
    if (entry.exam && !mongoose.isValidObjectId(entry.exam)) throw new Error('Đề dự kiến không hợp lệ');
    if (entry.lesson && entry.exam) throw new Error('Mỗi buổi chỉ được chọn một bài học hoặc một đề');
    if (entry.isHoliday != null && typeof entry.isHoliday !== 'boolean') throw new Error('Trạng thái nghỉ không hợp lệ');
    if (entry.isHoliday && (entry.lesson || entry.exam)) throw new Error('Buổi nghỉ không được chọn bài học hoặc đề');
    const extras = entry.extraLessons ?? [];
    if (!Array.isArray(extras) || extras.length > 19 || !extras.every(id => typeof id === 'string' && mongoose.isValidObjectId(id))) throw new Error('Danh sách bài dự kiến không hợp lệ (tối đa 20 bài mỗi buổi)');
    if (extras.length && !entry.lesson) throw new Error('Bài học thêm phải đi kèm bài học chính');
    const extraLessons = [...new Set(extras)].filter(id => id !== String(entry.lesson));
    const homework = entry.isHoliday ? null : entry.homeworkExams ?? null;
    if (homework && (!Array.isArray(homework) || homework.length > 20 || !homework.every(id => typeof id === 'string' && mongoose.isValidObjectId(id)))) throw new Error('Bài tập về nhà không hợp lệ (tối đa 20 bài mỗi buổi)');
    return { class: entry.class, date: entry.date, startTime: entry.startTime, endTime: entry.endTime, lesson: entry.lesson || null, extraLessons, exam: entry.exam || null, ...(homework ? { homeworkExams: [...new Set(homework)] } : {}), isHoliday: entry.isHoliday === true, topic: entry.isHoliday ? '' : (entry.topic || '').trim(), note: (entry.note || '').trim() };
  });
}

// `topic` joins every title, so slots with several lessons also need each one.
async function withLessonTitles(entries) {
  const multiple = entries.filter(entry => entry.extraLessons?.length);
  if (!multiple.length) return entries;
  const lessons = await Lesson.find({ _id: { $in: multiple.flatMap(lessonIdsOf) } }).select('title');
  const titles = new Map(lessons.map(lesson => [String(lesson._id), lesson.title]));
  return entries.map(entry => entry.extraLessons?.length
    ? { ...entry, lessonTitles: Object.fromEntries(lessonIdsOf(entry).map(id => [id, titles.get(id) || ''])) } : entry);
}

const getWeeklyTeachingPlan = async (req, res) => {
  try {
    validateWeekStart(req.query.weekStart);
    const plan = await WeeklyTeachingPlan.findOne({ weekStart: req.query.weekStart });
    if (!plan) return res.json({ weekStart: req.query.weekStart, entries: [] });
    const obj = plan.toObject ? plan.toObject() : plan;
    const entries = await resolveWeeklyPlanLessons(obj.entries || []);
    res.json({ ...obj, entries: await withLessonTitles(entries) });
  } catch (err) { res.status(400).json({ message: err.message }); }
};

const saveWeeklyTeachingPlan = async (req, res) => {
  try {
    const { weekStart, entries } = req.body;
    const normalized = await resolveWeeklyPlanLessons(validateEntries(weekStart, entries));
    const selected = normalized.filter(entry => entry.lesson || entry.exam);
    if (selected.length) {
      const lessonIds = selected.flatMap(entry => lessonIdsOf(entry));
      const examIds = selected.flatMap(entry => entry.exam ? [entry.exam] : []);
      const [classes, lessons, exams, courses] = await Promise.all([
        Class.find({ _id: { $in: [...new Set(selected.map(entry => entry.class))] } }).select('courses'),
        lessonIds.length ? Lesson.find({ _id: { $in: lessonIds } }).select('title course') : [],
        examIds.length ? Exam.find({ _id: { $in: examIds } }).select('title') : [],
        examIds.length ? Course.find({ exams: { $in: examIds } }).select('exams') : [],
      ]);
      const classMap = new Map(classes.map(cls => [String(cls._id), cls]));
      const lessonMap = new Map(lessons.map(lesson => [String(lesson._id), lesson]));
      const examMap = new Map(exams.map(exam => [String(exam._id), exam]));
      const courseExams = new Map(courses.map(course => [String(course._id), new Set((course.exams || []).map(String))]));
      for (const entry of selected) {
        const classCourses = (classMap.get(String(entry.class))?.courses || []).map(course => String(course._id || course));
        if (entry.exam) {
          const examId = String(entry.exam);
          const exam = examMap.get(examId);
          if (!exam || !classCourses.some(courseId => courseExams.get(courseId)?.has(examId))) {
            throw new Error('Đề dự kiến phải thuộc khóa học có trong lớp đó');
          }
          entry.topic = exam.title.slice(0, 500);
          continue;
        }
        const planned = lessonIdsOf(entry).map(id => lessonMap.get(id));
        if (!planned.every(lesson => lesson && classCourses.includes(String(lesson.course?._id || lesson.course)))) {
          throw new Error('Bài dự kiến phải thuộc khóa học có trong lớp đó');
        }
        entry.topic = lessonTitles(planned).slice(0, 500);
      }
    }
    await checkPlannedHomework(normalized, async classIds => new Map((await Class.find({ _id: { $in: classIds } }).select('courses'))
      .map(cls => [String(cls._id), (cls.courses || []).map(String)])));
    const plan = await WeeklyTeachingPlan.findOneAndUpdate({ weekStart }, { $set: { entries: normalized, updatedBy: req.user._id } }, { upsert: true, new: true, runValidators: true });
    try {
      await syncWeeklyTeachingSessions(weekStart, normalized, req.user._id);
    } catch (err) {
      return res.status(500).json({ message: 'Kế hoạch đã lưu nhưng chưa đồng bộ được Buổi dạy. Vui lòng bấm lưu lại.', detail: err.message });
    }
    const saved = plan.toObject ? plan.toObject() : plan;
    res.json({ ...saved, entries: await withLessonTitles(saved.entries) });
  } catch (err) { res.status(400).json({ message: err.message }); }
};

module.exports = { getWeeklyTeachingPlan, saveWeeklyTeachingPlan, validateWeekStart, validateEntries };
