const categories = ['SEO web', 'Bài toán & lời giải', 'Kiến thức', 'Chia sẻ', 'Khác'];
const fields = ['title', 'slug', 'category', 'content', 'excerpt', 'seoTitle', 'seoDescription', 'status'];

const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(text) {
  return escape(text).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]\n]{1,160})\]\((https:\/\/[^\s<>"'()]+|\/new\/[a-z0-9-]+)\)/g,
      (_, label, href) => '<a href="' + href + '">' + label + '</a>');
}

// A deliberately small Markdown subset. No raw HTML, scripts or embedded media.
function render(text) {
  const parts = [];
  let list = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^(#{2,3})\s+(.+)/.exec(line);
    const item = /^(-|\d+\.)\s+(.+)/.exec(line);
    const next = item ? (item[1] === '-' ? 'ul' : 'ol') : '';
    if (list !== next) {
      if (list) parts.push('</' + list + '>');
      if (next) parts.push('<' + next + '>');
      list = next;
    }
    if (!line) continue;
    if (/^#\s/.test(line)) throw new Error('Tiêu đề chính đã có trong title. Dùng ## và ### cho các mục.');
    const tag = heading ? 'h' + heading[1].length : item ? 'li' : 'p';
    parts.push('<' + tag + '>' + inline(heading?.[2] || item?.[2] || line) + '</' + tag + '>');
  }
  if (list) parts.push('</' + list + '>');
  return parts.join('\n');
}

function shorten(text, max) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const part = Array.from(clean.slice(0, max - 1)).join('').replace(/[\uD800-\uDBFF]$/, '');
  return (part.replace(/\s+\S*$/, '') || part) + '…';
}

function prepareArticle(body) {
  if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error('Cần gửi một đối tượng JSON.');
  for (const [key, value] of Object.entries(body)) {
    if (!fields.includes(key) || typeof value !== 'string') throw new Error('Trường không hợp lệ: ' + key);
  }
  if (!body.content?.trim() || body.content.length > 100000) throw new Error('Nội dung cần từ 1 đến 100.000 ký tự.');
  if (body.category && !categories.includes(body.category)) throw new Error('Chuyên mục hợp lệ: ' + categories.join(', '));
  const plain = body.content.replace(/^#{2,3}[ \t]+.*$/gm, '').replace(/\*\*/g, '')
    .replace(/\[([^\]\n]{1,160})\]\([^\n)]*\)/g, '$1').trim();
  if (!plain) throw new Error('Hãy bổ sung nội dung dưới tiêu đề.');
  const excerpt = body.excerpt?.trim() || shorten(plain, 200);
  return {
    ...body, excerpt, category: body.category || 'Kiến thức',
    content: render(body.content),
    seoTitle: body.seoTitle?.trim() || shorten(body.title || '', 60),
    seoDescription: body.seoDescription?.trim() || shorten(excerpt, 160),
  };
}

module.exports = { prepareArticle };
