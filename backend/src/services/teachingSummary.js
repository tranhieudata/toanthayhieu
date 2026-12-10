const { GoogleGenerativeAI } = require('@google/generative-ai');
const { plainSummaryText, hasMathSyntax, plainTopic } = require('./teachingSummaryText');

const GEMINI_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
];

function stripHtml(html = '') {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function generateGeminiContent(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY chưa được cấu hình');

  const genAI = new GoogleGenerativeAI(apiKey);
  let lastError;
  for (const modelName of new Set([process.env.GEMINI_MODEL, ...GEMINI_MODELS].filter(Boolean))) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName }, { timeout: 20000 });
      const result = await model.generateContent(prompt);
      return result.response.text().trim();
    } catch (error) {
      lastError = error;
      console.warn(`[Teaching summary Gemini] ${modelName} failed: ${error.message}`);
    }
  }
  throw lastError || new Error('Không gọi được Gemini');
}

function lessonSummaryFallback(lessonText, lessonTitle) {
  const cleanText = stripHtml(lessonText || '');
  if (!cleanText) return `Hôm nay lớp học chủ đề ${lessonTitle}.`;

  const sentences = cleanText
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 18 && !/^câu\s+\d+/i.test(item) && !hasMathSyntax(item))
    .slice(0, 3);

  if (sentences.length) return sentences.join(' ');
  return `Ôn lại kiến thức trọng tâm và luyện tập các dạng bài thuộc chủ đề ${lessonTitle}.`;
}

function buildParentSummaryFallback({ lesson, cls, homeworkLinks }) {
  const links = (homeworkLinks || []).filter((item) => item?.url);
  const className = cls?.name || 'lớp';
  const lessonTitle = plainTopic(lesson?.title);
  const lessonLine = lessonSummaryFallback(lesson?.content, lessonTitle);
  const homeworkLines = links.length
    ? [
        'Bài tập để phụ huynh cho con làm/in:',
        ...links.map((item, index) => `${index + 1}. ${plainTopic(item.title, 'Bài tập')}: ${item.url}`),
      ].join('\n')
    : 'Hiện chưa có link bài tập để gửi phụ huynh.';

  return [
    `Kính gửi phụ huynh ${className}, hôm nay các con học chủ đề: ${lessonTitle}.`,
    `Nội dung chính: ${lessonLine}`,
    'Phụ huynh nhắc con xem lại kiến thức trọng tâm và hoàn thành phần luyện tập được giao.',
    homeworkLines,
  ].join('\n');
}

async function writeTeachingSummary({ lesson, cls, homeworkLinks = [], planningTopic, planningNote, allowFallback = false }) {
  const lessonText = stripHtml(lesson.content || '').slice(0, 2500);
  const links = (homeworkLinks || [])
    .filter((item) => item?.url)
    .map((item, index) => `${index + 1}. ${item.title || 'Bài tập'}: ${item.url}`)
    .join('\n');

  const prompt = `Bạn là thầy giáo Toán đang gửi tin nhắn ngắn cho phụ huynh sau buổi học.

Thông tin:
- Lớp: ${cls?.name || 'lớp học'}
- Chủ đề/bài học: ${lesson.title}
- Nội dung bài học: ${lessonText || lesson.title}
- Chủ đề trong kế hoạch tuần: ${stripHtml(planningTopic).slice(0, 500) || lesson.title}
- Nội dung và ghi chú trong kế hoạch tuần: ${stripHtml(planningNote).slice(0, 2000) || 'Không có ghi chú'}
- Link bài tập cần chèn:
${links || 'Chưa có link bài tập'}

Yêu cầu:
- Viết bằng tiếng Việt, thân thiện, rõ ràng cho phụ huynh.
- Tóm tắt 2-4 dòng ý chính và những điểm cần nhớ. Ưu tiên nội dung dạy học nêu trong kế hoạch tuần, bỏ qua ghi chú chuẩn bị hoặc tổ chức lớp.
- Chỉ dùng văn bản thường. Không có công thức toán, biểu thức, phép tính, ký hiệu toán học, LaTeX, dấu đô-la hoặc mã HTML/Markdown.
- Diễn đạt kiến thức hoàn toàn bằng lời dễ hiểu cho phụ huynh, ví dụ "ôn định lý Vi-et và vận dụng để giải bài tập"; không chép công thức, không đưa ví dụ bằng phép tính.
- Nếu có link bài tập, chèn nguyên văn link vào cuối với nhãn "Thầy đã in đầy đủ bài cho các con. Nội dung BTVN :".
- Không viết dài, không dùng markdown bảng, không bịa nội dung ngoài dữ liệu đã cho.
- Không nhắc đến AI/Gemini.`;

  try {
    const summary = plainSummaryText(await generateGeminiContent(prompt));
    if (!summary || hasMathSyntax(summary)) throw new Error('Gemini chưa trả về tóm tắt hợp lệ');
    return { summary, source: 'gemini' };
  } catch (error) {
    if (!allowFallback) throw error;
    console.warn(`[Teaching summary Gemini] fallback used: ${error.message}`);
    return { summary: plainSummaryText(buildParentSummaryFallback({ lesson, cls, homeworkLinks })), source: 'fallback' };
  }
}

module.exports = { writeTeachingSummary };
