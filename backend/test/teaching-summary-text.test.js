const { test } = require('node:test');
const assert = require('node:assert/strict');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const Lesson = require('../src/models/Lesson');
const Class = require('../src/models/Class');
const TeachingSession = require('../src/models/TeachingSession');
const WeeklyTeachingPlan = require('../src/models/WeeklyTeachingPlan');
const { generateParentSummary } = require('../src/controllers/teachingSessionController');
const { plainSummaryText, hasMathSyntax, plainTopic } = require('../src/services/teachingSummaryText');
const { createDueTeachingSummaries, dueSummaryFilter } = require('../src/services/teachingSummaryWorker');

test('plain summaries detect math syntax while preserving homework URLs', () => {
  for (const text of ['Vi-et: \\(x_1+x_2=-b/a\\)', '$a^2+b^2$', 'x + y = 2', '2 + 3', '√9', '\\frac{a}{b}']) assert(hasMathSyntax(text), text);
  assert(!hasMathSyntax('Ôn định lý Vi-et và luyện tập giải bài tập.'));
  const url = 'https://example.com/print/homework/token?class=6&value=$x';
  assert(!hasMathSyntax(`Bài tập: ${url}`));
  assert.equal(plainSummaryText(`**Ôn tập**\n[Bài tập](${url})`), `Ôn tập\nBài tập: ${url}`);
  assert.equal(plainTopic('Định lý Vi-et $x_1+x_2$'), 'Định lý Vi-et');
});

function query(value) { return { populate() { return this; }, select() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } }; }
async function generate(t, output) {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'summary-test-only';
  t.after(() => { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; });
  t.mock.method(Lesson, 'findById', () => query({ title: 'Định lý Vi-et', content: '<p>Công thức: \\(x_1+x_2=-b/a\\).</p>' }));
  t.mock.method(Class, 'findById', () => query({ name: 'K2015' }));
  let prompt;
  t.mock.method(GoogleGenerativeAI.prototype, 'getGenerativeModel', () => ({ generateContent: async input => { prompt = input; return { response: { text: () => output } }; } }));
  const url = 'https://example.com/print/homework/token?class=6';
  const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await generateParentSummary({ body: { lessonId: 'lesson', classId: 'class', homeworkLinks: [{ title: 'Bài tập', url }] } }, res);
  assert.equal(res.code, 200);
  assert(prompt.includes('Không có công thức toán'));
  return { ...res.data, url };
}

test('Gemini lesson summary uses plain language without adding formatting', async t => {
  const result = await generate(t, '**Hôm nay lớp ôn định lý Vi-et và luyện tập vận dụng.**');
  assert.equal(result.source, 'gemini');
  assert.equal(result.summary, 'Hôm nay lớp ôn định lý Vi-et và luyện tập vận dụng.');
  assert(!hasMathSyntax(result.summary));
});

test('formulas in Gemini output or lesson content cannot leak into the fallback summary', async t => {
  const result = await generate(t, 'Hôm nay học Vi-et: \\(x_1+x_2=-b/a\\).');
  assert.equal(result.source, 'fallback');
  assert(!hasMathSyntax(result.summary));
  assert(result.summary.includes('Định lý Vi-et'));
  assert(result.summary.includes(result.url));
});

test('automatic summaries use the local end time and save the plan-based Gemini result once', async t => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'summary-test-only';
  t.after(() => { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; });
  const day = new Date('2026-12-10T00:00:00Z');
  const now = new Date('2026-12-10T11:30:00Z');
  const slot = { class: 'class', date: '2026-12-10', startTime: '17:00', endTime: '18:30' };
  const holiday = { ...slot, startTime: '16:00', isHoliday: true };
  const planned = { ...slot, lesson: 'lesson', topic: 'Định lý Vi-et', note: 'Luyện tìm hai số khi biết tổng và tích' };
  const sessions = [
    { ...holiday, _id: 'holiday', date: day, plannedLesson: 'lesson' },
    { ...slot, _id: 'session', date: day, plannedLesson: 'lesson', updatedAt: day },
  ];
  t.mock.method(TeachingSession, 'findOneAndUpdate', filter => {
    assert.equal(filter.$and[0].$or[1].endTime.$lte, '18:30');
    assert.deepEqual(filter.summary.$in, [null, '']);
    return { lean: async () => sessions.shift() };
  });
  t.mock.method(WeeklyTeachingPlan, 'findOne', filter => {
    assert.equal(filter.weekStart, '2026-12-07');
    return { lean: async () => ({ entries: [holiday, planned] }) };
  });
  const lookup = value => ({ select() { return this; }, lean: async () => value });
  t.mock.method(Lesson, 'findById', () => lookup({ title: planned.topic, content: 'Hệ thức giữa nghiệm và hệ số' }));
  t.mock.method(Class, 'findById', () => lookup({ name: 'Lớp 9' }));
  const summary = 'Lớp ôn định lý Vi-et và luyện tìm hai số khi biết tổng và tích.';
  const generateContent = t.mock.fn(async prompt => {
    assert(prompt.includes(planned.note));
    assert(prompt.includes('Hệ thức giữa nghiệm và hệ số'));
    return { response: { text: () => summary } };
  });
  t.mock.method(GoogleGenerativeAI.prototype, 'getGenerativeModel', () => ({ generateContent }));
  const save = t.mock.method(TeachingSession, 'updateOne', async (filter, update) => {
    assert.equal(filter._id, 'session');
    assert.deepEqual(filter.summary.$in, [null, '']);
    assert.deepEqual(update.$set, { summary });
  });

  const midnight = dueSummaryFilter(new Date('2026-12-10T17:00:00Z')).$and[0].$or[1];
  assert.equal(midnight.date.$gte.toISOString(), '2026-12-11T00:00:00.000Z');
  assert.equal(midnight.endTime.$lte, '00:00');
  await createDueTeachingSummaries(now);
  await createDueTeachingSummaries(now);
  assert.equal(generateContent.mock.callCount(), 1);
  assert.equal(save.mock.callCount(), 1);
});
