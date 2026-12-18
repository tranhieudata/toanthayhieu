const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const TeachingSession = require('../src/models/TeachingSession');
const WeeklyTeachingPlan = require('../src/models/WeeklyTeachingPlan');
const { completeEndedSessions, createDueTeachingSummaries, restoreTopicSessions } = require('../src/services/teachingSummaryWorker');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { syncWeeklyTeachingSessions } = require('../src/services/syncWeeklyTeachingSessions');
const { generateParentSummary, createTeachingSession, updateTeachingSession } = require('../src/controllers/teachingSessionController');

test('summaries appear after class for topics, exams and completed manual lessons without replacing edits', async () => {
  const database = `summary_test_${Date.now()}_${process.pid}`;
  const key = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const date = '2026-12-14';
    const id = new mongoose.Types.ObjectId();
    await mongoose.model('Class').collection.insertOne({ _id: id, name: '9A' });
    await mongoose.model('Exam').collection.insertOne({ _id: id, title: 'Kiểm tra cuối kỳ' });
    await mongoose.model('Lesson').collection.insertOne({ _id: id, title: 'Tam giác' });
    const slot = { class: id, date, endTime: '19:30' };
    const entries = [
      { ...slot, startTime: '16:00', topic: 'Đường tròn' },
      { ...slot, startTime: '17:00', exam: id },
      { ...slot, startTime: '18:00', isHoliday: true },
    ];
    await WeeklyTeachingPlan.create({ weekStart: date, entries });
    await syncWeeklyTeachingSessions(date, entries, id);
    await TeachingSession.create({ ...slot, startTime: '19:00', createdBy: id, actualLesson: id, status: 'completed' });
    const read = async () => (await TeachingSession.find().sort({ startTime: 1 })).map(s => s.summary);
    await createDueTeachingSummaries(new Date('2026-12-14T12:29:59Z'));
    assert.deepEqual(await read(), ['', '', '']);
    const end = new Date('2026-12-14T12:30:00Z');
    await completeEndedSessions(end);
    await createDueTeachingSummaries(end);
    const summaries = await read();
    assert.match(summaries[0], /Đường tròn/);
    assert.match(summaries[1], /Kiểm tra cuối kỳ/);
    assert.match(summaries[2], /Tam giác/);
    await TeachingSession.updateOne({ startTime: '16:00' }, { summary: 'Đã chỉnh sửa' });
    await createDueTeachingSummaries(end);
    assert.equal((await read())[0], 'Đã chỉnh sửa');

    // Older weekly plans can contain a topic without a journal or lesson ID.
    const legacy = { ...slot, startTime: '14:00', topic: 'Phân số' };
    await WeeklyTeachingPlan.updateOne({ weekStart: date }, { $push: { entries: legacy } });
    const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
    await generateParentSummary({ body: { classId: id, date, startTime: legacy.startTime } }, res);
    assert.match(res.data.summary, /Phân số/);
    const body = { ...slot, startTime: legacy.startTime, summary: res.data.summary, status: 'completed' };
    await createTeachingSession({ body, user: { _id: id } }, res);
    assert.equal(res.code, 201, res.data.message);
    assert.equal(res.data.summary, body.summary);
    assert.equal(res.data.weeklyPlanKey, [date, id, date, legacy.startTime].join(':'));
    const params = { id: res.data._id };
    await TeachingSession.updateOne({ _id: params.id }, { teacherNote: 'Giữ lại' });
    for (const status of ['planned', 'partial', 'rescheduled', 'skipped', 'completed']) {
      await updateTeachingSession({ params, body: { status }, user: { _id: id } }, res);
      await completeEndedSessions(end);
      const saved = await TeachingSession.findById(params.id);
      assert.equal(saved.status, status);
      assert.equal(saved.holdCompletion, status === 'planned');
      assert.equal(saved.summary, body.summary);
      assert.equal(saved.teacherNote, 'Giữ lại');
    }
  } finally {
    if (key !== undefined) process.env.GEMINI_API_KEY = key;
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test('failed Gemini attempts preserve completed lessons and restore missing topic journals once', async t => {
  const database = `fallback_test_${Date.now()}_${process.pid}`;
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-only';
  const generateContent = t.mock.fn(async () => { throw new Error('simulated outage'); });
  t.mock.method(GoogleGenerativeAI.prototype, 'getGenerativeModel', () => ({ generateContent }));
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const id = new mongoose.Types.ObjectId();
    await mongoose.model('Class').collection.insertOne({ _id: id, name: '9A' });
    await mongoose.model('Lesson').collection.insertOne({ _id: id, title: 'Bài chung', content: 'Giới thiệu kiến thức tổng quát.' });
    const slot = { class: id, date: '2026-12-14', endTime: '19:30', note: 'Ghi chú riêng' };
    const lesson = { ...slot, startTime: '16:00', lesson: id, topic: 'Ôn tập hình học' };
    const topic = { ...slot, startTime: '18:00', topic: 'Phân số' };
    await WeeklyTeachingPlan.create({ weekStart: slot.date, updatedBy: id, entries: [lesson, topic, { ...topic, startTime: '17:00', isHoliday: true }] });
    await syncWeeklyTeachingSessions(slot.date, [lesson], id);
    await restoreTopicSessions();
    const now = new Date('2026-12-14T12:30:00Z');
    await completeEndedSessions(now);
    assert.equal(await TeachingSession.countDocuments({ status: 'completed' }), 2);
    await createDueTeachingSummaries(now);
    await restoreTopicSessions();
    const records = await TeachingSession.find().sort({ startTime: 1 });
    assert.equal(records.length, 2);
    assert.ok(records[0].actualLesson.equals(id));
    assert.match(records[0].summary, /Ôn tập hình học/);
    assert.doesNotMatch(records[0].summary, /Ghi chú riêng|tổng quát/);
    assert.match(records[1].summary, /Phân số/);
    assert.ok(generateContent.mock.callCount() >= 4);
  } finally {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test('weekly lessons and exams finish at the local end time, excluding holidays and manual statuses', async () => {
  const database = `completion_test_${Date.now()}_${process.pid}`;
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const weekStart = '2026-12-14';
    const classId = new mongoose.Types.ObjectId();
    const contentId = new mongoose.Types.ObjectId();
    const statuses = ['planned', 'planned', 'planned', 'partial', 'skipped', 'rescheduled', 'planned'];
    const entries = statuses.map((status, i) => ({
      class: classId, date: weekStart, startTime: `${12 + i}:00`, endTime: '19:30',
      isHoliday: i === 2, lesson: i === 1 || i === 2 ? null : contentId, exam: i === 1 ? contentId : null,
    }));
    await WeeklyTeachingPlan.create({ weekStart, entries });
    await TeachingSession.create(entries.map((slot, i) => ({
      weeklyPlanKey: `${weekStart}:${classId}:${slot.date}:${slot.startTime}`,
      class: classId, createdBy: classId, date: slot.date, startTime: slot.startTime, endTime: i === 6 ? '19:00' : slot.endTime,
      plannedLesson: slot.lesson, plannedExam: slot.exam, status: statuses[i], summary: 'Đã ghi',
    })));
    const read = async () => (await TeachingSession.find().sort({ startTime: 1 })).map(item => item.status);
    await completeEndedSessions(new Date('2026-12-14T12:29:59Z'));
    assert.deepEqual(await read(), statuses);
    await completeEndedSessions(new Date('2026-12-14T12:30:00Z'));
    assert.deepEqual(await read(), ['completed', 'completed', ...statuses.slice(2)]);
    await completeEndedSessions(new Date('2026-12-15T00:00:00Z'));
    assert.deepEqual(await read(), ['completed', 'completed', ...statuses.slice(2)]);
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
