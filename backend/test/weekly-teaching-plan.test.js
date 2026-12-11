const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const WeeklyTeachingPlan = require('../src/models/WeeklyTeachingPlan');
const TeachingSession = require('../src/models/TeachingSession');
const Class = require('../src/models/Class');
const Lesson = require('../src/models/Lesson');
const Exam = require('../src/models/Exam');
const Course = require('../src/models/Course');
const { validateWeekStart, validateEntries, getWeeklyTeachingPlan, saveWeeklyTeachingPlan } = require('../src/controllers/weeklyTeachingPlanController');
const { getTeachingSessions } = require('../src/controllers/teachingSessionController');
const { sessionDayRange } = require('../src/services/teachingSessionDates');
const { syncWeeklyTeachingSessions } = require('../src/services/syncWeeklyTeachingSessions');
const { findClassTeachingPlans } = require('../src/services/weeklyPlanLessons');
const { getPlannedTuitionHolidays } = require('../src/controllers/tuitionController');

beforeEach(t => {
  t.mock.method(Class, 'find', () => ({ select: async () => [] }));
  t.mock.method(Lesson, 'find', () => ({ select: async () => [] }));
  t.mock.method(TeachingSession, 'find', async () => []);
  t.mock.method(TeachingSession, 'updateOne', async () => ({}));
  t.mock.method(TeachingSession, 'deleteMany', async () => ({}));
});

const classId = '507f1f77bcf86cd799439011';
const entry = { class: classId, date: '2026-11-02', startTime: '17:00', endTime: '18:30', topic: '  Ôn tập  ', note: 'Chuẩn bị đề' };
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } });

test('weekly plan validates Monday, dates, times and duplicate sessions', () => {
  assert.equal(validateWeekStart('2026-11-02').getUTCDay(), 1);
  for (const date of ['2026-11-03', '2026-02-30', 'invalid']) assert.throws(() => validateWeekStart(date));
  assert.equal(validateEntries('2026-11-02', [entry])[0].topic, 'Ôn tập');
  for (const invalid of [{ date: '2026-11-09' }, { date: '2026-11-01' }, { endTime: '16:00' }, { startTime: '25:00' }, { class: 'bad' }, { note: 'a'.repeat(2001) }]) {
    assert.throws(() => validateEntries('2026-11-02', [{ ...entry, ...invalid }]));
  }
  assert.throws(() => validateEntries('2026-11-02', [entry, entry]));
  assert.equal(validateEntries('2026-11-02', [entry, { ...entry, startTime: '19:00', endTime: '20:00' }]).length, 2);
});

test('plans persist by week; new weeks start empty and do not overwrite old plans', async t => {
  const plans = new Map();
  t.mock.method(WeeklyTeachingPlan, 'findOne', async ({ weekStart }) => plans.get(weekStart));
  t.mock.method(WeeklyTeachingPlan, 'findOneAndUpdate', async ({ weekStart }, { $set }) => {
    const plan = { weekStart, ...$set };
    plans.set(weekStart, plan);
    return plan;
  });
  const saved = response();
  await saveWeeklyTeachingPlan({ body: { weekStart: '2026-11-02', entries: [entry] }, user: { _id: classId } }, saved);
  assert.equal(saved.code, 200);
  const next = response();
  await getWeeklyTeachingPlan({ query: { weekStart: '2026-11-09' } }, next);
  assert.deepEqual(next.data.entries, []);
  const original = response();
  await getWeeklyTeachingPlan({ query: { weekStart: '2026-11-02' } }, original);
  assert.equal(original.data.entries[0].topic, 'Ôn tập');
  assert.equal(plans.size, 1);
});

test('invalid plan is rejected without writing', async t => {
  const write = t.mock.method(WeeklyTeachingPlan, 'findOneAndUpdate', () => { throw new Error('Unexpected write'); });
  const res = response();
  await saveWeeklyTeachingPlan({ body: { weekStart: '2026-11-03', entries: [] }, user: { _id: classId } }, res);
  assert.equal(res.code, 400);
  assert.equal(write.mock.callCount(), 0);
});

test('journal returns all dates for the same lesson and orders by teaching date', async t => {
  const sessions = [{ _id: 'new', class: classId, plannedLesson: 'lesson', date: '2026-11-04' }, { _id: 'old', class: classId, plannedLesson: 'lesson', date: '2026-11-02' }];
  let sort;
  t.mock.method(TeachingSession, 'find', () => ({ populate() { return this; }, sort(value) { sort = value; return Promise.resolve(sessions); } }));
  const res = response();
  await getTeachingSessions({ query: { classId } }, res);
  assert.deepEqual(sort, { date: -1, createdAt: -1 });
  assert.deepEqual(res.data.map(item => item._id), ['new', 'old']);
});

test('session lookup uses separate date ranges for repeated lessons', () => {
  const first = sessionDayRange('2026-11-02');
  const next = sessionDayRange('2026-11-04');
  assert.equal(first.$gte.toISOString(), '2026-11-02T00:00:00.000Z');
  assert(first.$lt <= next.$gte);
  assert.throws(() => sessionDayRange('bad'));
});

test('selected lesson is saved by ID with its actual title from a course in the class', async t => {
  const lessonId = '507f1f77bcf86cd799439012';
  const courseId = '507f1f77bcf86cd799439013';
  t.mock.method(Class, 'find', () => ({ select: async () => [{ _id: classId, courses: [courseId] }] }));
  t.mock.method(Lesson, 'find', () => ({ select: async () => [{ _id: lessonId, title: 'Bài học trong khóa', course: courseId }] }));
  t.mock.method(WeeklyTeachingPlan, 'findOneAndUpdate', async (_, { $set }) => $set);
  const res = response();
  await saveWeeklyTeachingPlan({ body: { weekStart: '2026-11-02', entries: [{ ...entry, lesson: lessonId, topic: 'Forged title' }] }, user: { _id: classId } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.data.entries[0].lesson, lessonId);
  assert.equal(res.data.entries[0].topic, 'Bài học trong khóa');
});

test('lesson from a course outside the class is rejected without saving', async t => {
  const lessonId = '507f1f77bcf86cd799439012';
  t.mock.method(Class, 'find', () => ({ select: async () => [{ _id: classId, courses: ['course-a'] }] }));
  t.mock.method(Lesson, 'find', () => ({ select: async () => [{ _id: lessonId, title: 'Other course lesson', course: 'course-b' }] }));
  const write = t.mock.method(WeeklyTeachingPlan, 'findOneAndUpdate', () => { throw new Error('Unexpected write'); });
  const res = response();
  await saveWeeklyTeachingPlan({ body: { weekStart: '2026-11-02', entries: [{ ...entry, lesson: lessonId }] }, user: { _id: classId } }, res);
  assert.equal(res.code, 400);
  assert.equal(write.mock.callCount(), 0);
});

function mockSessionStore(t, initial = []) {
  const sessions = initial.map(session => ({ ...session }));
  t.mock.method(TeachingSession, 'find', async () => sessions);
  t.mock.method(TeachingSession, 'updateOne', async (filter, update) => {
    const current = sessions.find(session => filter._id ? session._id === filter._id && session.status === filter.status : session.weeklyPlanKey === filter.weeklyPlanKey);
    if (current && update.$set) Object.assign(current, update.$set);
    if (!current && update.$setOnInsert) sessions.push({ _id: `session-${sessions.length}`, ...update.$setOnInsert });
  });
  t.mock.method(TeachingSession, 'deleteMany', async filter => {
    for (let i = sessions.length - 1; i >= 0; i--) {
      if (sessions[i].status === 'planned' && sessions[i].weeklyPlanKey?.startsWith('2026-11-02:') && !filter.weeklyPlanKey.$nin.includes(sessions[i].weeklyPlanKey)) sessions.splice(i, 1);
    }
  });
  return sessions;
}

test('saving a weekly plan creates sessions with date, lesson, class and note; repeated saves do not duplicate', async t => {
  const sessions = mockSessionStore(t);
  const planned = { ...entry, lesson: 'lesson-a' };
  await syncWeeklyTeachingSessions('2026-11-02', [planned], 'admin');
  await syncWeeklyTeachingSessions('2026-11-02', [planned], 'admin');
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].class, classId);
  assert.equal(sessions[0].date.toISOString().slice(0, 10), entry.date);
  assert.equal(sessions[0].plannedLesson, 'lesson-a');
  assert.equal(sessions[0].planningNote, entry.note);
  assert.equal(sessions[0].status, 'planned');
  await syncWeeklyTeachingSessions('2026-11-02', [{ ...planned, lesson: 'lesson-b' }], 'admin');
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].plannedLesson, 'lesson-b');
});

test('sync preserves completed sessions and clears only drafts owned by the plan', async t => {
  const key = `2026-11-02:${classId}:${entry.date}:${entry.startTime}`;
  const sessions = mockSessionStore(t, [
    { _id: 'completed', weeklyPlanKey: key, class: classId, date: new Date(entry.date), status: 'completed', actualLesson: 'actual', summary: 'Taught' },
    { _id: 'draft', weeklyPlanKey: `${key}-other`, status: 'planned', date: new Date(entry.date) },
    { _id: 'manual', status: 'planned', date: new Date(entry.date) },
  ]);
  await syncWeeklyTeachingSessions('2026-11-02', [{ ...entry, lesson: 'new' }], 'admin');
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].actualLesson, 'actual');
  assert.equal(sessions[0].summary, 'Taught');
  assert(sessions.some(session => session._id === 'manual'));
});

test('sync reuses an existing draft for the same date, lesson and class', async t => {
  const sessions = mockSessionStore(t, [{ _id: 'existing', class: classId, date: new Date(entry.date), plannedLesson: 'lesson-a', status: 'planned', teacherNote: 'Teacher note' }]);
  await syncWeeklyTeachingSessions('2026-11-02', [{ ...entry, lesson: 'lesson-a' }], 'admin');
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0]._id, 'existing');
  assert.equal(sessions[0].teacherNote, 'Teacher note');
  assert.equal(sessions[0].startTime, entry.startTime);
});

test('a course exam persists and replaces the lesson in the same draft session', async t => {
  const examId = '507f1f77bcf86cd799439014';
  const courseId = '507f1f77bcf86cd799439013';
  const weekStart = '2026-11-02';
  const sessions = mockSessionStore(t);
  await syncWeeklyTeachingSessions(weekStart, [{ ...entry, lesson: 'previous-lesson' }], 'admin');
  const sessionId = sessions[0]._id;
  t.mock.method(Class, 'find', () => ({ select: async () => [{ _id: classId, courses: [courseId] }] }));
  t.mock.method(Exam, 'find', () => ({ select: async () => [{ _id: examId, title: 'Đề trong khóa học' }] }));
  t.mock.method(Course, 'find', () => ({ select: async () => [{ _id: courseId, exams: [examId] }] }));
  const write = t.mock.method(WeeklyTeachingPlan, 'findOneAndUpdate', async (_, { $set }) => $set);
  const save = (fields, res) => saveWeeklyTeachingPlan({
    body: { weekStart, entries: [{ ...entry, ...fields }] }, user: { _id: classId },
  }, res);
  const res = response();
  await save({ exam: examId, topic: 'Tiêu đề tự nhập' }, res);
  assert.equal(res.code, 200);
  assert.equal(res.data.entries[0].exam, examId);
  assert.equal(res.data.entries[0].topic, 'Đề trong khóa học');
  await save({ exam: examId }, response());
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0]._id, sessionId);
  assert.equal(sessions[0].plannedExam, examId);
  assert.equal(sessions[0].plannedLesson, null);

  t.mock.method(Course, 'find', () => ({ select: async () => [{ _id: 'outside-course', exams: [examId] }] }));
  for (const fields of [{ exam: examId }, { exam: examId, lesson: classId }, { exam: examId, isHoliday: true }]) {
    const rejected = response();
    await save(fields, rejected);
    assert.equal(rejected.code, 400);
  }
  assert.equal(write.mock.callCount(), 2);
});

test('a holiday removes the matching draft and appears only in its class and billing month', async t => {
  const planned = { ...entry, lesson: 'lesson-a' };
  const sessions = mockSessionStore(t);
  await syncWeeklyTeachingSessions('2026-11-02', [planned], 'admin');
  const [holiday] = validateEntries('2026-11-02', [{ ...entry, isHoliday: true }]);
  assert.equal(holiday.lesson, null);
  assert.equal(holiday.topic, '');
  assert.throws(() => validateEntries('2026-11-02', [{ ...holiday, lesson: classId }]));
  await syncWeeklyTeachingSessions('2026-11-02', [holiday], 'admin');
  assert.equal(sessions.length, 0);

  t.mock.method(WeeklyTeachingPlan, 'find', () => ({
    select() { return this; },
    lean: async () => [{ entries: [holiday, entry, { ...holiday, date: '2026-10-31' }, { ...holiday, class: 'other' }] }],
  }));
  const res = response();
  await getPlannedTuitionHolidays({ query: { classId, month: '11', year: '2026' } }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(res.data, [{ date: entry.date, startTime: entry.startTime, endTime: entry.endTime, note: entry.note }]);
});

test('class and date select the saved plan and the previous teaching slot across week boundaries', async t => {
  const lesson = '507f1f77bcf86cd799439012';
  const morning = { ...entry, lesson, topic: 'Bài buổi sáng', date: '2026-11-09', startTime: '08:00', endTime: '09:00' };
  const afternoon = { ...entry, lesson, topic: 'Bài buổi chiều', date: morning.date };
  const previous = { ...entry, lesson, note: 'Kế hoạch tuần trước' };
  const lookup = t.mock.method(WeeklyTeachingPlan, 'findOne', filter => {
    if (typeof filter.weekStart === 'string') {
      return { lean: async () => ({ entries: [afternoon, morning, { ...morning, class: lesson }] }) };
    }
    assert.deepEqual(filter.weekStart, { $lt: '2026-11-09' });
    assert.equal(filter.entries.$elemMatch.class, classId);
    return {
      sort(order) { assert.deepEqual(order, { weekStart: -1 }); return this; },
      lean: async () => ({ entries: [previous, { ...previous, date: '2026-11-08', isHoliday: true }] }),
    };
  });

  const first = await findClassTeachingPlans(classId, morning.date);
  assert.deepEqual(first.slots, [morning, afternoon]);
  assert.equal(first.calendarEntry, morning);
  assert.equal(first.previousPlan, previous);
  const second = await findClassTeachingPlans(classId, morning.date, afternoon.startTime);
  assert.equal(second.calendarEntry, afternoon);
  assert.equal(second.previousPlan, morning);
  assert.equal(lookup.mock.callCount(), 3);
});
