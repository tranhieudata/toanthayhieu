const { normalizeQuestion, figureKey, createFigure, QuestionFigure } = require('../services/questionFigure');

const WINDOW = 10 * 60 * 1000;
const recent = new Map();

function overLimit(user) {
  const id = String(user._id), now = Date.now();
  for (const [key, times] of recent) if (times.at(-1) < now - WINDOW) recent.delete(key);
  const times = (recent.get(id) || []).filter(time => time > now - WINDOW);
  if (times.length >= (user.role === 'admin' ? 60 : 10)) return true;
  recent.set(id, [...times, now]);
  return false;
}

// POST /api/figures - hình gợi ý cho một câu hỏi. Hình đã có thì ai cũng xem được,
// tạo hình mới tốn lượt AI nên cần đăng nhập.
const getQuestionFigure = async (req, res) => {
  try {
    const question = normalizeQuestion(typeof req.body.question === 'string' ? req.body.question : '');
    if (question.length < 8 || question.length > 3000) return res.status(400).json({ message: 'Chọn một câu hỏi (tối đa 3.000 ký tự)' });
    const key = figureKey(question);
    const redraw = req.body.redraw === true && req.user?.role === 'admin';
    const saved = redraw ? null : await QuestionFigure.findOne({ key }).lean();
    if (saved) return res.json({ figure: saved.figure });
    if (!req.user) return res.status(403).json({ message: 'Câu này chưa có hình. Đăng nhập để tạo hình gợi ý.' });
    if (overLimit(req.user)) return res.status(429).json({ message: 'Bạn đã tạo nhiều hình liên tiếp. Vui lòng thử lại sau ít phút.' });
    const figure = await createFigure(question);
    await QuestionFigure.updateOne({ key }, { $set: { question, figure } }, { upsert: true });
    res.json({ figure });
  } catch (err) {
    console.error('[Figure]', err.message);
    res.status(err.status || 502).json({ message: err.status ? err.message : 'Chưa tạo được hình lúc này. Vui lòng thử lại.' });
  }
};

module.exports = { getQuestionFigure };
