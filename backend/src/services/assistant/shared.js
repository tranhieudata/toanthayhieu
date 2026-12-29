const crypto = require('crypto');
const AssistantDraft = require('../../models/AssistantDraft');
const User = require('../../models/User');
const { studentAliases } = require('../studentAliases');

const STALE = 6 * 60 * 1000;
const idOf = value => String(value?._id || value || '');
const dayKey = date => new Date(date).toISOString().slice(0, 10);
const shortDay = key => `${key.slice(8, 10)}/${key.slice(5, 7)}`;
const fail = (status, message) => Object.assign(new Error(message), { status });
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const weekday = key => WEEKDAYS[new Date(`${key}T00:00:00Z`).getUTCDay()];

function plainText(html, limit = 12000) {
  return String(html || '').replace(/<(?:br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, limit);
}

const cleanLine = (value, limit = 600) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '').replace(/\*\*/g, '').trim().slice(0, limit);
const cleanList = (value, max = 8, limit = 600) => (Array.isArray(value) ? value : []).map(item => cleanLine(item, limit)).filter(Boolean).slice(0, max);

async function aliasesOf(studentIds) {
  return studentAliases(await User.find({ _id: { $in: studentIds } }).select('name').lean());
}

// A server restart in the middle of a run leaves it "running" forever.
function draftView(draft) {
  if (!draft) return null;
  const stale = draft.status === 'running' && Date.now() - new Date(draft.startedAt) > STALE;
  const { _id, kind, status, error, request, data, updatedAt } = draft;
  return { _id, kind, class: draft.class, student: draft.student, request, data, updatedAt,
    status: stale ? 'failed' : status, error: stale ? 'Lần tạo trước bị ngắt giữa chừng. Vui lòng tạo lại.' : error };
}

// Starts `work` in the background. The last finished text stays until the new one is ready.
async function startDraft(fields, work) {
  const run = crypto.randomUUID();
  const started = { status: 'running', run, startedAt: new Date(), error: '', request: fields.request || '' };
  let draft;
  try {
    draft = await AssistantDraft.findOneAndUpdate(
      { key: fields.key, $or: [{ status: { $ne: 'running' } }, { startedAt: { $lt: new Date(Date.now() - STALE) } }] },
      { $set: { ...fields, ...started } }, { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
  } catch (error) {
    // The key exists but is running: follow that run instead of starting a second one.
    if (error.code !== 11000) throw error;
    return { draft: await AssistantDraft.findOne({ key: fields.key }).lean(), done: Promise.resolve() };
  }
  const finish = update => AssistantDraft.updateOne({ key: fields.key, run }, { $set: update });
  const done = work().then(data => finish({ status: 'ready', data }), error => {
    console.error(`[Assistant] ${fields.key}: ${error.message}`);
    return finish({ status: 'failed', error: error.status ? error.message : 'AI chưa trả lời được lúc này. Vui lòng thử lại sau ít phút.' });
  }).catch(error => console.error('[Assistant] save:', error.message));
  return { draft, done };
}

module.exports = { idOf, dayKey, shortDay, weekday, fail, plainText, cleanLine, cleanList, aliasesOf, draftView, startDraft };
