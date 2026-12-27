const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Class = require('../src/models/Class');
const Course = require('../src/models/Course');
const Lesson = require('../src/models/Lesson');
const TeachingSession = require('../src/models/TeachingSession');
const { validateEntries, saveWeeklyTeachingPlan, getWeeklyTeachingPlan } = require('../src/controllers/weeklyTeachingPlanController');
const { getLessonProgress, getTeachingPlanner, updateTeachingSession } = require('../src/controllers/teachingSessionController');
const { setLessonSection, updateLesson } = require('../src/controllers/lessonController');
const { completeEndedSessions } = require('../src/services/teachingSummaryWorker');

const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } });
const id = () => new mongoose.Types.ObjectId();

test('extra lessons need a main lesson, valid ids and no duplicates', () => {
  const [a, b] = [String(id()), String(id())];
  const slot = { class: String(id()), date: '2026-12-14', startTime: '17:00', endTime: '18:30' };
  const check = fields => validateEntries('2026-12-14', [{ ...slot, ...fields }])[0];
  assert.deepEqual(check({ lesson: a, extraLessons: [b, a, b] }).extraLessons, [b]);
  assert.deepEqual(check({ lesson: a }).extraLessons, []);
  for (const bad of [{ extraLessons: [b] }, { exam: a, extraLessons: [b] }, { isHoliday: true, extraLessons: [b] }, { lesson: a, extraLessons: ['x'] }, { lesson: a, extraLessons: b }]) {
    assert.throws(() => check(bad));
  }
});

test('several lessons in one slot are saved, taught, opened and reported as learned', async () => {
  const database = `session_lessons_test_${Date.now()}_${process.pid}`;
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const [classId, courseId, user] = [id(), id(), { _id: id() }];
    await Course.collection.insertOne({ _id: courseId, title: 'Toán 9' });
    await Class.collection.insertOne({ _id: classId, name: '9A', courses: [courseId], lessonVisibility: [] });
    const [a, b, c] = await Lesson.create(['A', 'B', 'C'].map((title, order) => ({ title, order, course: courseId })));
    assert.equal(a.section, 'algebra');
    const entry = { class: String(classId), date: '2026-12-14', startTime: '17:00', endTime: '18:30', lesson: String(a._id), extraLessons: [String(b._id)] };
    let res = response();
    await saveWeeklyTeachingPlan({ body: { weekStart: '2026-12-14', entries: [entry] }, user }, res);
    assert.equal(res.code, 200, res.data.message);
    assert.equal(res.data.entries[0].topic, 'A + B');
    res = response();
    await getWeeklyTeachingPlan({ query: { weekStart: '2026-12-14' } }, res);
    assert.deepEqual(res.data.entries[0].lessonTitles, { [a._id]: 'A', [b._id]: 'B' });

    const progress = async () => { const r = response(); await getLessonProgress({}, r); return r.data; };
    assert.deepEqual(await progress(), {});
    await completeEndedSessions(new Date('2026-12-14T12:00:00Z'));
    assert.deepEqual(await progress(), { [classId]: { [a._id]: 'completed', [b._id]: 'completed' } });

    res = response();
    await getTeachingPlanner({ query: { classId: String(classId), date: entry.date, startTime: entry.startTime }, user }, res);
    assert.equal(res.data.lesson.title, 'A');
    assert.deepEqual(res.data.extraLessons.map(lesson => lesson.title), ['B']);

    const session = await TeachingSession.findOne();
    res = response();
    await updateTeachingSession({ params: { id: session._id }, body: { status: 'partial' }, user }, res);
    assert.deepEqual(await progress(), { [classId]: { [a._id]: 'partial', [b._id]: 'partial' } });
    const opened = (await Class.findById(classId)).lessonVisibility.filter(item => item.isVisible).map(item => String(item.lesson));
    assert.deepEqual(opened.sort(), [String(a._id), String(b._id)].sort());

    const outside = await Lesson.create({ title: 'Khác', course: id() });
    res = response();
    await saveWeeklyTeachingPlan({ body: { weekStart: '2026-12-14', entries: [{ ...entry, extraLessons: [String(outside._id)] }] }, user }, res);
    assert.equal(res.code, 400);

    res = response();
    await setLessonSection({ body: { course: String(courseId), lessonIds: [String(b._id), String(outside._id)], section: 'geometry' } }, res);
    assert.equal(res.code, 200);
    assert.equal((await Lesson.findById(b._id)).section, 'geometry');
    assert.equal((await Lesson.findById(outside._id)).section, 'algebra');
    // A save that omits the section keeps it.
    await updateLesson({ params: { id: b._id }, body: { course: courseId, title: 'B2' } }, response());
    assert.equal((await Lesson.findById(b._id)).section, 'geometry');
    res = response();
    await setLessonSection({ body: { course: String(courseId), lessonIds: [String(c._id)], section: 'other' } }, res);
    assert.equal(res.code, 400);
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
