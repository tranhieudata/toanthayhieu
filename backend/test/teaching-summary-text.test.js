const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Class = require('../src/models/Class');
const Course = require('../src/models/Course');
const Exam = require('../src/models/Exam');
const Homework = require('../src/models/Homework');
const Lesson = require('../src/models/Lesson');
const TeachingSession = require('../src/models/TeachingSession');
const WeeklyTeachingPlan = require('../src/models/WeeklyTeachingPlan');
const { saveWeeklyTeachingPlan, validateEntries } = require('../src/controllers/weeklyTeachingPlanController');
const { generateParentSummary, getHomeworkOptions } = require('../src/controllers/teachingSessionController');
const { formatTeachingSummary } = require('../src/services/teachingSummary');
const { completeEndedSessions, createDueTeachingSummaries, dueSummaryFilter } = require('../src/services/teachingSummaryWorker');

const id = () => new mongoose.Types.ObjectId();
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } });

test('parent message follows the fixed template and leaves out empty lines', () => {
  const base = { className: 'Lớp 9A', date: '2026-12-14' };
  const greeting = 'Kính gửi phụ huynh lớp 9A,\nThầy gửi nội dung buổi học ngày 14/12/2026:\n';
  assert.equal(formatTeachingSummary({
    ...base, reviewHomework: true, homework: [{ title: 'Bài 1', url: 'https://x.vn/1' }],
    lessons: [{ title: 'Hàm số \\(y = ax^2\\)', continued: true }, { title: 'Đường tròn' }],
  }), `${greeting}- Chữa BTVN buổi trước\n- Học nội dung: Hàm số y = ax^2 (tiếp theo); Đường tròn\n- BTVN: https://x.vn/1`);
  assert.equal(formatTeachingSummary({ ...base, topic: 'Ôn tập' }), `${greeting}- Học nội dung: Ôn tập`);
  assert.equal(formatTeachingSummary({ ...base, exam: { title: 'Đề số 1' }, homework: [{ title: 'A', url: 'https://x.vn/1' }, { title: 'B', url: '' }] }),
    `${greeting}- Làm đề: Đề số 1\n- BTVN:\n  + A: https://x.vn/1\n  + B`);
});

test('summary schedule uses the local end time around midnight', () => {
  const midnight = dueSummaryFilter(new Date('2026-12-10T17:00:00Z')).$and[0].$or[1];
  assert.equal(midnight.date.$gte.toISOString(), '2026-12-11T00:00:00.000Z');
  assert.equal(midnight.endTime.$lte, '00:00');
});

test('homework chosen in a plan must be a list of ids; missing means automatic', () => {
  const slot = { class: String(id()), date: '2026-12-14', startTime: '17:00', endTime: '18:30' };
  const check = homeworkExams => validateEntries('2026-12-14', [{ ...slot, homeworkExams }])[0].homeworkExams;
  const exam = String(id());
  assert.equal(check(undefined), undefined);
  assert.equal(check(null), undefined);
  assert.deepEqual(check([]), []);
  assert.deepEqual(check([exam, exam]), [exam]);
  for (const bad of ['x', ['x'], [{ $ne: null }]]) assert.throws(() => check(bad));
});

test('homework links come from the lesson or the plan, and the next session reviews them', async () => {
  const database = `summary_text_test_${Date.now()}_${process.pid}`;
  const clientUrl = process.env.CLIENT_URL;
  process.env.CLIENT_URL = 'https://example.com';
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const [classId, otherClass, courseId, user] = [id(), id(), id(), { _id: id() }];
    const [a, b, c] = await Lesson.create(['A', 'B', 'C'].map((title, order) => ({ title, order, course: courseId })));
    const [forA, forB, , , extra, foreign] = await Exam.create([
      { title: 'BTVN A', lesson: a._id },
      { title: 'BTVN B', lesson: b._id, classSchedules: [{ class: classId }] },
      { title: 'BTVN lớp khác', lesson: a._id, classSchedules: [{ class: otherClass }] },
      { title: 'Kiểm tra 15 phút', lesson: a._id },
      { title: 'Đề ôn thêm' },
      { title: 'Ngoài khóa' },
    ]);
    await Course.collection.insertOne({ _id: courseId, title: 'Toán 9', exams: [extra._id] });
    await Class.collection.insertOne({ _id: classId, name: '9A', courses: [courseId] });
    const givenB = await Homework.create({ title: 'BTVN B', class: classId, lesson: b._id, sourceExam: forB._id, createdBy: user._id });

    const slot = (date, fields) => ({ class: String(classId), date, startTime: '17:00', endTime: '18:30', ...fields });
    const save = async entries => { const res = response(); await saveWeeklyTeachingPlan({ body: { weekStart: '2026-12-14', entries }, user }, res); return res; };
    const plan = [
      slot('2026-12-14', { lesson: String(a._id), extraLessons: [String(b._id)] }),
      slot('2026-12-16', { lesson: String(c._id), homeworkExams: [String(extra._id)] }),
      slot('2026-12-18', { lesson: String(a._id), homeworkExams: [] }),
      slot('2026-12-20', { lesson: String(c._id) }),
    ];
    assert.equal((await save([slot('2026-12-14', { lesson: String(a._id), homeworkExams: [String(foreign._id)] })])).code, 400);
    const deleted = String(id());
    const saved = await save([plan[0], { ...plan[1], homeworkExams: [deleted, String(extra._id)] }, ...plan.slice(2)]);
    assert.equal(saved.code, 200, saved.data.message);
    assert.deepEqual(saved.data.entries.map(entry => entry.homeworkExams?.map(String) ?? null), [null, [String(extra._id)], [], null]);
    // An untouched slot stays automatic after it is stored.
    assert.equal((await WeeklyTeachingPlan.findOne().lean()).entries[0].homeworkExams ?? null, null);

    const write = async (date, lessonIds, fields) => {
      const res = response();
      await generateParentSummary({ body: { classId: String(classId), date, startTime: '17:00', lessonIds: lessonIds.map(String), ...fields } }, res);
      assert.equal(res.code, 200, res.data.message);
      return res.data.summary.split('\n').slice(2);
    };
    const first = await write('2026-12-14', [a._id, b._id]);
    const token = async exam => (await Exam.findById(exam._id)).printShareToken;
    assert.match(await token(forA), /^[a-f0-9]{36}$/);
    assert.deepEqual(first, [
      '- Học nội dung: A; B', '- BTVN:',
      `  + A: https://example.com/print/exam/${await token(forA)}`,
      `  + B: https://example.com/print/homework/${givenB.printShareToken}`,
    ]);
    assert.deepEqual(await write('2026-12-14', [a._id, b._id]), first);
    assert.deepEqual(await write('2026-12-16', [c._id], { baseUrl: 'https://hoc.vn' }), [
      '- Chữa BTVN buổi trước', '- Học nội dung: C', `- BTVN: https://hoc.vn/print/exam/${await token(extra)}`,
    ]);
    assert.deepEqual(await write('2026-12-18', [a._id]), ['- Chữa BTVN buổi trước', '- Học nội dung: A']);
    // The slot before this one gave no homework, so there is nothing to review.
    assert.deepEqual(await write('2026-12-20', [c._id]), ['- Học nội dung: C']);

    // After class the same message is stored once, without replacing edits.
    const now = new Date('2026-12-14T11:30:00Z');
    await completeEndedSessions(now);
    await createDueTeachingSummaries(now);
    const session = await TeachingSession.findOne({ date: new Date('2026-12-14') });
    assert.deepEqual(session.summary.split('\n').slice(2), first);
    await TeachingSession.updateOne({ _id: session._id }, { status: 'partial', summary: 'Đã sửa' });
    await createDueTeachingSummaries(now);
    assert.equal((await TeachingSession.findById(session._id)).summary, 'Đã sửa');
    assert.deepEqual((await write('2026-12-16', [b._id, c._id])).slice(0, 2), ['- Chữa BTVN buổi trước', '- Học nội dung: B (tiếp theo); C']);

    const res = response();
    await getHomeworkOptions({ query: { courses: String(courseId) } }, res);
    assert.deepEqual(res.data.exams.map(exam => [exam.title, exam.classes, exam.isTest]), [
      ['BTVN A', [], false], ['BTVN B', [String(classId)], false], ['BTVN lớp khác', [String(otherClass)], false], ['Kiểm tra 15 phút', [], true],
    ].sort((x, y) => res.data.exams.findIndex(exam => exam.title === x[0]) - res.data.exams.findIndex(exam => exam.title === y[0])));
  } finally {
    if (clientUrl === undefined) delete process.env.CLIENT_URL; else process.env.CLIENT_URL = clientUrl;
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
