const { normalizeQuestion, figureKey, createFigure, QuestionFigure } = require('../services/questionFigure');
const { backwardMapKey, createBackwardMap, BackwardMap } = require('../services/backwardMap');

const WINDOW = 10 * 60 * 1000;

function createLimit() {
  const recent = new Map();
  return user => {
    const id = String(user._id), now = Date.now();
    for (const [key, times] of recent) if (times.at(-1) < now - WINDOW) recent.delete(key);
    const times = (recent.get(id) || []).filter(time => time > now - WINDOW);
    if (times.length >= (user.role === 'admin' ? 60 : 10)) return true;
    recent.set(id, [...times, now]);
    return false;
  };
}

// Gợi ý AI cho một câu hỏi. Gợi ý đã có thì ai cũng xem được,
// tạo mới tốn lượt AI nên cần đăng nhập.
const suggestionFor = ({ Model, field, keyOf, create, name, label }) => {
  const overLimit = createLimit();
  return async (req, res) => {
    try {
      const question = normalizeQuestion(typeof req.body.question === 'string' ? req.body.question : '');
      if (question.length < 8 || question.length > 3000) return res.status(400).json({ message: 'Chọn một câu hỏi (tối đa 3.000 ký tự)' });
      const key = keyOf(question);
      const redraw = req.body.redraw === true && req.user?.role === 'admin';
      const saved = redraw ? null : await Model.findOne({ key }).lean();
      if (saved) return res.json({ [field]: saved[field] });
      if (!req.user) return res.status(403).json({ message: `Câu này chưa có ${name}. Đăng nhập để tạo ${name} gợi ý.` });
      if (overLimit(req.user)) return res.status(429).json({ message: `Bạn đã tạo nhiều ${name} liên tiếp. Vui lòng thử lại sau ít phút.` });
      const result = await create(question);
      await Model.updateOne({ key }, { $set: { question, [field]: result } }, { upsert: true });
      res.json({ [field]: result });
    } catch (err) {
      console.error(`[${label}]`, err.message);
      res.status(err.status || 502).json({ message: err.status ? err.message : `Chưa tạo được ${name} lúc này. Vui lòng thử lại.` });
    }
  };
};

// POST /api/figures - hình gợi ý
const getQuestionFigure = suggestionFor({ Model: QuestionFigure, field: 'figure', keyOf: figureKey, create: createFigure, name: 'hình', label: 'Figure' });
// POST /api/figures/backward - sơ đồ tư duy ngược
const getBackwardMap = suggestionFor({ Model: BackwardMap, field: 'map', keyOf: backwardMapKey, create: createBackwardMap, name: 'sơ đồ', label: 'Backward' });

module.exports = { getQuestionFigure, getBackwardMap };
