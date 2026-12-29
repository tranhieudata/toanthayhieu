const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { todayMaterials } = require('../src/services/todayMaterials');
const Class = require('../src/models/Class');
const ClassEnrollment = require('../src/models/ClassEnrollment');
const Lesson = require('../src/models/Lesson');
const WeeklyTeachingPlan = require('../src/models/WeeklyTeachingPlan');
const TeachingSession = require('../src/models/TeachingSession');
const Homework = require('../src/models/Homework');
const Exam = require('../src/models/Exam');

test('today shortcuts follow Vietnam date, actual lessons, selected homework and student access', async () => {
  const database = 'today_materials_test_' + Date.now() + '_' + process.pid;
  try {
    await mongoose.connect('mongodb://127.0.0.1:27017/' + database, { serverSelectionTimeoutMS: 4000 });
    const id = () => new mongoose.Types.ObjectId();
    const [student, cls, course, planned, actual, locked, exam] = Array.from({ length: 7 }, id);
    const date = '2026-12-29';
    const now = new Date('2026-12-28T17:02:00Z');
    await Class.collection.insertOne({ _id: cls, name: '8A', isActive: true, students: [student],
      courses: [course], lessonVisibility: [{ lesson: actual, isVisible: true }] });
    await ClassEnrollment.collection.insertOne({ student, class: cls, status: 'approved' });
    await Lesson.collection.insertMany([planned, actual, locked].map((_id, i) => ({
      _id, title: 'Lesson ' + i, course, isPublished: true, order: i,
    })));
    const slot = { class: cls, date, lesson: planned };
    await WeeklyTeachingPlan.collection.insertOne({ weekStart: '2026-12-28', entries: [
      { ...slot, startTime: '09:00', isHoliday: true },
      { ...slot, startTime: '10:00' },
      { ...slot, startTime: '11:00', homeworkExams: [exam], lesson: actual },
      { ...slot, startTime: '08:00', extraLessons: [locked] },
      { ...slot, startTime: '12:00', date: '2026-12-30' },
    ] });
    await TeachingSession.collection.insertMany([
      { class: cls, date: new Date(date), startTime: '08:00', actualLesson: actual, status: 'completed' },
      { class: cls, date: new Date(date), startTime: '10:00', status: 'skipped' },
    ]);
    await Homework.collection.insertMany([
      { title: 'Later deadline', class: cls, lesson: actual, isPublished: true, dueDate: new Date('2027-01-02') },
      { title: 'Draft', class: cls, lesson: actual, isPublished: false },
    ]);
    await Exam.collection.insertOne({ _id: exam, title: 'Worksheet', lesson: planned });
    const admin = await todayMaterials({ role: 'admin' }, now);
    assert.equal(admin.date, date);
    assert.deepEqual(admin.lessons.map(l => l.title), ['Lesson 1', 'Lesson 2']);
    assert.deepEqual(admin.homeworks.map(h => h.title), ['Later deadline', 'Worksheet']);
    assert.equal(admin.homeworks[1].startTime, '11:00');
    assert.equal(await Exam.countDocuments({ printShareToken: { $exists: true } }), 0);
    const pupil = await todayMaterials({ role: 'student', _id: student }, now);
    assert.deepEqual(pupil.lessons, admin.lessons.slice(0, 1));
    assert.deepEqual(pupil.homeworks, admin.homeworks.slice(0, 1));
    assert.deepEqual(await todayMaterials({ role: 'student', _id: id() }, now), { date, lessons: [], homeworks: [] });
    await WeeklyTeachingPlan.collection.updateOne({}, { $set: { 'entries.3.homeworkExams': [] } });
    assert.deepEqual((await todayMaterials({ role: 'student', _id: student }, now)).homeworks, []);
  } finally {
    if (mongoose.connection.name === database && mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
