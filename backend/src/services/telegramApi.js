const crypto = require('crypto');
const { setTimeout: delay } = require('node:timers/promises');

function encryptionKey() {
  const secret = process.env.TELEGRAM_ENCRYPTION_KEY || process.env.JWT_SECRET || process.env.SESSION_SECRET;
  if (!secret) throw new Error('Cần cấu hình TELEGRAM_ENCRYPTION_KEY hoặc JWT_SECRET trên máy chủ');
  return crypto.createHash('sha256').update(`telegram:${secret}`).digest();
}

function encryptToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(buffer => buffer.toString('base64')).join('.');
}

function decryptToken(value) {
  const [iv, tag, body] = String(value || '').split('.').map(part => Buffer.from(part, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}

async function telegramApi(config, method, payload = {}) {
  const token = config.token || decryptToken(config.encryptedToken);
  let response, data;
  const body = JSON.stringify(payload);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body, signal: AbortSignal.timeout(15000),
      });
      data = await response.json();
      if (!attempt && method.startsWith('get') && response.status >= 500) {
        await delay(750);
        continue;
      }
      break;
    } catch (error) {
      const code = error.cause?.code;
      const dns = ['EAI_AGAIN', 'ENOTFOUND'].includes(code);
      const connectTimeout = code === 'UND_ERR_CONNECT_TIMEOUT';
      // Do not replay a send if Telegram may already have received it.
      if (!attempt && (method.startsWith('get') || dns || connectTimeout || code === 'ECONNREFUSED')) {
        await delay(750);
        continue;
      }
      if (dns) throw new Error('Máy chủ không phân giải được tên miền api.telegram.org. Kiểm tra DNS.');
      if (connectTimeout || error.name === 'TimeoutError') throw new Error('Kết nối Telegram đã hết thời gian chờ.');
      if (error instanceof SyntaxError) throw new Error('Máy chủ nhận được phản hồi không hợp lệ từ Telegram.');
      throw new Error('Không kết nối được Telegram. Kiểm tra kết nối mạng của máy chủ.');
    }
  }
  if (!response.ok || !data.ok) {
    // Do not echo remote request URLs or tokens into logs/UI.
    const error = new Error(`Telegram từ chối yêu cầu (${data.error_code || response.status}). Kiểm tra token, kết nối bot hoặc quyền gửi tin.`);
    error.retryAfter = Number(data.parameters?.retry_after) || 0;
    throw error;
  }
  return data.result;
}

function localTime(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(part => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
const minuteOf = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
function isQuiet(config, now = new Date()) {
  const time = localTime(now).minutes, start = minuteOf(config.quietStart), end = minuteOf(config.quietEnd);
  if (start === end) return false;
  return start < end ? time >= start && time < end : time >= start || time < end;
}
const addDateDays = (date, days) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86400000).toISOString().slice(0, 10);
function weekStart(date) {
  return addDateDays(date, -(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7);
}
function websiteLink(config, pathname, params) {
  const url = new URL(pathname, config.websiteUrl);
  if (params) for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, String(value));
  return url.href;
}

module.exports = { encryptToken, decryptToken, telegramApi, localTime, minuteOf, isQuiet, addDateDays, weekStart, websiteLink };
