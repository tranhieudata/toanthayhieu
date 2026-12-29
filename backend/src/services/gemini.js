const { GoogleGenerativeAI } = require('@google/generative-ai');

// flash writes better but may take over a minute; lite answers in a few seconds.
const MODELS = { quality: ['gemini-3.5-flash', 'gemini-3.5-flash-lite'], fast: ['gemini-3.5-flash-lite', 'gemini-3.5-flash'] };

async function askGemini(prompt, { json = false, temperature = 0.4, mode = 'quality', timeout = 45000, label = 'Gemini', retry = false } = {}) {
  if (!process.env.GEMINI_API_KEY) throw Object.assign(new Error('Chưa cấu hình GEMINI_API_KEY trên máy chủ.'), { status: 503 });
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const generationConfig = { temperature, ...(json ? { responseMimeType: 'application/json' } : {}) };
  const names = mode === 'fast' ? MODELS.fast : [process.env.GEMINI_MODEL, ...MODELS.quality];
  const models = [...new Set(names.filter(Boolean))];
  // Work done in the background can wait for a busy service and ask once more.
  if (retry) models.push('wait', 'gemini-3.5-flash-lite');
  let lastError;
  for (const model of models) {
    if (model === 'wait') {
      if (![429, 500, 503].includes(lastError?.status)) break;
      await new Promise(resolve => setTimeout(resolve, 8000));
      continue;
    }
    try {
      const text = (await genAI.getGenerativeModel({ model, generationConfig }, { timeout }).generateContent(prompt)).response.text();
      if (text.trim()) return text;
      throw new Error('empty answer');
    } catch (error) {
      lastError = error;
      console.warn(`[${label}] ${model} failed: ${error.message}`);
    }
  }
  throw lastError;
}

// Models often forget to double the backslash of LaTeX inside JSON: \Delta is then
// invalid, and \frac or \times silently become a form feed or a tab.
const N_COMMANDS = /^(?:neq?|notin|not|nmid|nabla|nparallel|nu)(?![a-zA-Z])/;
function escapeLatex(text) {
  return text.replace(/\\(\\|"|\/|u[0-9a-fA-F]{4}|[a-zA-Z]+|[\s\S])/g, (match, rest) => {
    if (/^(?:[\\"/]|u[0-9a-fA-F]{4})$/.test(rest)) return match;
    if (rest[0] === 'n' && !N_COMMANDS.test(rest)) return match;
    if (/^[bfrt]$/.test(rest)) return match;
    return `\\\\${rest}`;
  });
}

function parseModelJson(text) {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Câu trả lời của AI không phải JSON');
  return JSON.parse(escapeLatex(text.slice(start, end + 1)));
}

module.exports = { askGemini, parseModelJson };
