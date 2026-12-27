const { test } = require('node:test');
const assert = require('node:assert/strict');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const Lesson = require('../src/models/Lesson');
const Class = require('../src/models/Class');
const Homework = require('../src/models/Homework');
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
const homeworkUrl = 'https://example.com/print/homework/token?class=6';
async function generate(t, output) {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'summary-test-only';
  t.after(() => { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; });
  t.mock.method(Lesson, 'findById', () => query({ title: 'Định lý Vi-et', content: '<p>Công thức: \\(x_1+x_2=-b/a\\).</p>' }));
  t.mock.method(Class, 'findById', () => query({ name: 'K2015' }));
  let prompt;
  t.mock.method(GoogleGenerativeAI.prototype, 'getGenerativeModel', () => ({ generateContent: async input => { prompt = input; return { response: { text: () => output } }; } }));
  const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await generateParentSummary({ body: {
    lessonId: 'lesson', classId: 'class', date: '2026-12-03',
    homeworkLinks: [homeworkUrl, homeworkUrl, 'https://example.com/other'],
  } }, res);
  assert.equal(res.code, 200);
  assert(prompt.includes('Không có công thức toán'));
  assert(!prompt.includes(homeworkUrl));
  return res.data;
}

test('Gemini lesson summaries add the class and session date and omit a closing thanks', async t => {
  const result = await generate(t, '**Hôm nay lớp ôn định lý Vi-et và luyện tập vận dụng.**\nThầy xin cảm ơn phụ huynh!');
  assert.equal(result.source, 'gemini');
  assert.equal(result.summary, `Kính gửi phụ huynh lớp K2015,\nThầy tóm tắt nội dung buổi học ngày 03/12/2026.\nHôm nay lớp ôn định lý Vi-et và luyện tập vận dụng.\nBTVN:\n${homeworkUrl}`);
  assert(!hasMathSyntax(result.summary.split('\n').slice(2).join('\n')));
});

test('formulas in Gemini output or lesson content cannot leak into the fallback summary', async t => {
  const result = await generate(t, 'Hôm nay học Vi-et: \\(x_1+x_2=-b/a\\).');
  assert.equal(result.source, 'fallback');
  assert(!hasMathSyntax(result.summary.split('\n').slice(2).join('\n')));
  assert.equal(result.summary, `Kính gửi phụ huynh lớp K2015,\nThầy tóm tắt nội dung buổi học ngày 03/12/2026.\nNội dung chính của buổi học là Định lý Vi-et.\nBTVN:\n${homeworkUrl}`);
});

test('automatic summaries use the local end time and save the plan-based Gemini result once', async t => {
  const previous = process.env.GEMINI_API_KEY;
  const previousClientUrl = process.env.CLIENT_URL;
  process.env.GEMINI_API_KEY = 'summary-test-only';
  process.env.CLIENT_URL = 'https://example.com';
  t.after(() => { if (previous === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previous; });
  t.after(() => { if (previousClientUrl === undefined) delete process.env.CLIENT_URL; else process.env.CLIENT_URL = previousClientUrl; });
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
  t.mock.method(Homework, 'find', filter => {
    assert.deepEqual(filter, { class: 'class', lesson: { $in: ['lesson'] } });
    return { ...lookup([{ printShareToken: 'weekly' }, { printShareToken: 'disabled', printShareEnabled: false }]), sort() { return this; } };
  });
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
    assert.deepEqual(update.$set, { summary: `Kính gửi phụ huynh lớp 9,\nThầy tóm tắt nội dung buổi học ngày 10/12/2026.\n${summary}\nBTVN:\nhttps://example.com/print/homework/weekly` });
  });

  const midnight = dueSummaryFilter(new Date('2026-12-10T17:00:00Z')).$and[0].$or[1];
  assert.equal(midnight.date.$gte.toISOString(), '2026-12-11T00:00:00.000Z');
  assert.equal(midnight.endTime.$lte, '00:00');
  await createDueTeachingSummaries(now);
  await createDueTeachingSummaries(now);
  assert.equal(generateContent.mock.callCount(), 1);
  assert.equal(save.mock.callCount(), 1);
});
