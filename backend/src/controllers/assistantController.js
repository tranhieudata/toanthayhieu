const mongoose = require('mongoose');
const AssistantDraft = require('../models/AssistantDraft');
const { validateEntries } = require('./weeklyTeachingPlanController');
const { isCalendarDate } = require('../services/classJoinDates');
const { draftView, startDraft, fail } = require('../services/assistant/shared');
const { assistantOverview } = require('../services/assistant/overview');
const { suggestWeekPlan } = require('../services/assistant/weekPlan');
const { prepKey, findSlot, writePrep } = require('../services/assistant/lessonPrep');
const { classFacts, writeReport, assertReportable, reportKey } = require('../services/assistant/parentReport');
const { answerChat } = require('../services/assistant/chat');

const WINDOW = 10 * 60 * 1000, LIMIT = 80;
let recent = [];

const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

// Each call to the AI costs quota, so a stuck page cannot send them without end.
function countAi() {
  recent = recent.filter(time => time > Date.now() - WINDOW);
  if (recent.length >= LIMIT) throw fail(429, 'Thầy đã dùng AI nhiều lần liên tiếp. Vui lòng thử lại sau ít phút.');
  if (!process.env.GEMINI_API_KEY) throw fail(503, 'Máy chủ chưa cấu hình GEMINI_API_KEY nên chưa dùng được AI.');
  recent.push(Date.now());
}

const handle = action => async (req, res) => {
  try { res.json(await action(req)); } catch (error) {
    if (!error.status) console.error('[Assistant]', error.message);
    res.status(error.status || 502).json({ message: error.status ? error.message : 'AI chưa trả lời được lúc này. Vui lòng thử lại.' });
  }
};

function slotOf({ classId, date, startTime }) {
  if (!mongoose.isValidObjectId(classId) || !isCalendarDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime || '')) throw fail(400, 'Buổi dạy không hợp lệ');
  return { classId: String(classId), date, startTime };
}

function periodOf({ classId, from, to }) {
  if (!mongoose.isValidObjectId(classId) || !isCalendarDate(from) || !isCalendarDate(to) || from > to) throw fail(400, 'Lớp hoặc thời gian không hợp lệ');
  if (new Date(to) - new Date(from) > 366 * 86400000) throw fail(400, 'Chọn thời gian tối đa một năm');
  return { classId: String(classId), from, to };
}

const getOverview = handle(() => assistantOverview());

const suggestPlan = handle(async req => {
  let entries;
  try { entries = validateEntries(req.body.weekStart, req.body.entries); } catch (error) { throw fail(400, error.message); }
  countAi();
  return suggestWeekPlan({ weekStart: req.body.weekStart, entries, request: text(req.body.request, 1000) });
});

const getPrep = handle(async req => {
  const slot = slotOf(req.query);
  return { draft: draftView(await AssistantDraft.findOne({ key: prepKey(slot) }).lean()) };
});

const createPrep = handle(async req => {
  const slot = slotOf(req.body), request = text(req.body.request, 1000);
  const found = await findSlot(slot);
  if (!found.lessonIds.length && !found.examId && !found.topic && !request) throw fail(400, 'Buổi này chưa chọn bài. Chọn bài trong kế hoạch tuần hoặc ghi nội dung cần soạn.');
  countAi();
  const { draft } = await startDraft({ kind: 'prep', key: prepKey(slot), class: slot.classId, student: null, request }, () => writePrep(found, { ...slot, request }));
  return { draft: draftView(draft) };
});

const getReports = handle(async req => {
  const period = periodOf(req.query);
  const facts = await classFacts(period);
  const keys = [null, ...facts.students.map(student => student.id)].map(studentId => reportKey({ ...period, studentId }));
  const drafts = await AssistantDraft.find({ key: { $in: keys } }).lean();
  return { facts, drafts: drafts.map(draftView) };
});

const createReport = handle(async req => {
  const period = periodOf(req.body), request = text(req.body.request, 1500);
  const studentId = req.body.studentId ? String(req.body.studentId) : null;
  const facts = await classFacts(period);
  assertReportable(facts, studentId, request);
  countAi();
  const { draft } = await startDraft({ kind: 'report', key: reportKey({ ...period, studentId }), class: period.classId, student: studentId, request }, () => writeReport(facts, { studentId, request }));
  return { draft: draftView(draft) };
});

const getDraft = handle(async req => {
  const draft = mongoose.isValidObjectId(req.params.id) && await AssistantDraft.findById(req.params.id).lean();
  if (!draft) throw fail(404, 'Không tìm thấy bản nháp');
  return { draft: draftView(draft) };
});

const saveReport = handle(async req => {
  const content = text(req.body.text, 5000);
  if (!content) throw fail(400, 'Nội dung báo cáo đang trống');
  const draft = mongoose.isValidObjectId(req.params.id) && await AssistantDraft.findOneAndUpdate(
    { _id: req.params.id, kind: 'report', status: { $ne: 'running' }, data: { $ne: null } },
    { $set: { 'data.text': content, 'data.check': [] } }, { new: true },
  ).lean();
  if (!draft) throw fail(409, 'Báo cáo đang được viết lại hoặc không còn. Vui lòng tải lại trang.');
  return { draft: draftView(draft) };
});

const chat = handle(async req => {
  const messages = (Array.isArray(req.body.messages) ? req.body.messages : []).slice(-12)
    .map(message => ({ role: message?.role === 'user' ? 'user' : 'assistant', text: text(message?.text, 4000) })).filter(message => message.text);
  if (messages.at(-1)?.role !== 'user') throw fail(400, 'Nhập câu hỏi cho trợ lý');
  countAi();
  return { text: await answerChat(messages) };
});

module.exports = { getOverview, suggestPlan, getPrep, createPrep, getReports, createReport, getDraft, saveReport, chat };
