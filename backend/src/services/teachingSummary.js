const { GoogleGenerativeAI } = require('@google/generative-ai');
const { plainSummaryText, hasMathSyntax, plainTopic } = require('./teachingSummaryText');
const { sessionDayRange } = require('./teachingSessionDates');

const GEMINI_MODELS = [
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
];

const summaryDateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
});

function shortLessonSummary(value) {
  return plainSummaryText(value)
    .split(/(?<=[.!?。])\s+|\n+/)
    .map(sentence => sentence.trim())
    .filter(sentence => sentence && !/^(?:kính gửi|thầy tóm tắt|trân trọng)|cảm ơn/i.test(sentence))
    .slice(0, 2)
    .join(' ');
}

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
      const body = shortLessonSummary(result.response.text());
      if (!body || body.length > 450 || hasMathSyntax(body)) throw new Error('Gemini chưa trả về tóm tắt hợp lệ');
      return body;
    } catch (error) {
      lastError = error;
      console.warn(`[Teaching summary Gemini] ${modelName} failed: ${error.message}`);
    }
  }
  throw lastError || new Error('Không gọi được Gemini');
}

function lessonSummaryFallback(lessonText, lessonTitle) {
  const cleanText = stripHtml(lessonText || '');
  const firstSentence = cleanText
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((item) => item.trim())
    .find((item) => item.length >= 18 && item.length <= 300 && !/^câu\s+\d+/i.test(item) && !hasMathSyntax(item));
  return shortLessonSummary(firstSentence) || `Nội dung chính của buổi học là ${lessonTitle}.`;
}

function parentHomeworkLinks(homeworks, baseUrl) {
  return homeworks.filter(homework => homework.printShareEnabled !== false && (homework.parentPrintUrl || homework.printShareToken))
    .map(homework => {
      const path = homework.parentPrintUrl || `/print/homework/${homework.printShareToken}`;
      return baseUrl ? new URL(path, baseUrl).href : path;
    });
}

async function writeTeachingSummary({ lesson, cls, date, planningTopic, planningNote, homeworkLinks, allowFallback = false }) {
  const lessonText = stripHtml(lesson.content || '').slice(0, 2500);
  const className = plainSummaryText(cls?.name).replace(/\s+/g, ' ').replace(/^lớp(?:\s+|$)/i, '');
  const dateLabel = summaryDateFormat.format(date ? sessionDayRange(date).$gte : new Date());
  const header = `Kính gửi phụ huynh${className ? ` lớp ${className}` : ''},\nThầy tóm tắt nội dung buổi học ngày ${dateLabel}.`;
  const links = [...new Set((Array.isArray(homeworkLinks) ? homeworkLinks : [])
    .map(link => typeof link === 'string' ? link : link?.url)
    .filter(link => typeof link === 'string' && /^(?:https?:\/\/[^/\s]+)?\/print\/homework\/[^\s]+$/i.test(link)))];
  const formatSummary = body => [header, body, ...(links.length ? ['BTVN:', ...links] : [])].join('\n');

  const prompt = `Viết phần nội dung tóm tắt buổi học Toán để gửi phụ huynh.

Thông tin:
- Chủ đề/bài học: ${lesson.title}
- Nội dung bài học: ${lessonText || lesson.title}
- Chủ đề trong kế hoạch tuần: ${stripHtml(planningTopic).slice(0, 500) || lesson.title}
- Nội dung và ghi chú trong kế hoạch tuần: ${stripHtml(planningNote).slice(0, 2000) || 'Không có ghi chú'}

Yêu cầu:
- Viết 1–2 câu ngắn bằng tiếng Việt, chỉ nêu nội dung đã học. Ưu tiên nội dung dạy học trong kế hoạch tuần.
- Không thêm lời chào, ngày học, lời cảm ơn, lời chúc, chữ ký, đường dẫn hoặc nội dung ngoài dữ liệu đã cho.
- Chỉ dùng văn bản thường. Không có công thức toán, phép tính, ký hiệu toán học, LaTeX hoặc mã HTML/Markdown.`;

  if (process.env.GEMINI_API_KEY || !allowFallback) {
    try {
      const body = await generateGeminiContent(prompt);
      return { summary: formatSummary(body), source: 'gemini' };
    } catch (error) {
      if (!allowFallback) throw error;
      console.warn(`[Teaching summary Gemini] fallback used: ${error.message}`);
    }
  }
  const topic = plainTopic(planningTopic, '');
  const body = topic
    ? `Lớp đã học theo kế hoạch: ${topic.replace(/[.!?]+$/, '')}.`
    : lessonSummaryFallback(lesson.content, plainTopic(lesson.title));
  return { summary: formatSummary(body), source: 'fallback' };
}

module.exports = { writeTeachingSummary, parentHomeworkLinks };
