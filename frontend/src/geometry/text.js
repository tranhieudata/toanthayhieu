// Text normalisation plus the small regular-expression vocabulary shared by the parser.
// Every regex works on accent-free lower case text; point names stay upper case.

export const MAX_TEXT = 4000;
const P = "[A-Z](?:'+|\\d(?!\\d))?";
const V = "(?:(?:\\d+(?:[.,]\\d+)?\\s?(?:[a-ln-zR](?![A-Za-z']))?|[a-ln-zR](?![A-Za-z']))(?:\\s?√\\s?\\d+)?|√\\s?\\d+)(?:\\s?/\\s?\\d+)?";
const PP = `(?<![A-Z'·])${P}(?:${P}|(?:[xyztv]|(?<=O)[a-z])'?(?![a-z]))(?![A-Z'·])`;
const PPP = `(?<![A-Z'·])(?:${P}){3}(?![A-Z'·])`;
const PT = `(?<![A-Z'·])${P}(?![A-Za-z'·])`;
const AND = '\\s*(?:,|;|va(?![a-z])|voi(?![a-z]))\\s*(?:va\\s+)?';
const SIDE = '(?:(?:cac|hai|ba|canh|doan|thang|duong|cheo|tia|day|ben|truc)\\s+)*';
const EQ = '\\s*(?:=|bang(?![a-z])|dai(?![a-z]))\\s*';
const NEVER = '(?!)';
export const T = {
  LNB: NEVER, LN: NEVER, NPL: NEVER, REF: `(?:${SIDE}${PP}|{LN})`,
  P, V, PP, PPP, PT, AND, SIDE, EQ,
  PL: `${PT}(?:${AND}${PT})*`,
  PPL: `${SIDE}${PP}(?:${AND}${SIDE}${PP})*`,
  CIRC: `(?:(?:nua\\s+)?duong tron\\s*)?(?:tam\\s*)?\\(\\s*${P}\\s*(?:(?:;|,(?=\\s*(?:ban kinh|\\d|R)))[^)]*)?\\)|(?:nua\\s+)?duong tron tam ${PT}`,
  PLANE: `(?:(?:(?:mat phang|mat ben|mat|mp)\\s*)?\\((?:${P}){3,6}\\)|{NPL})`,
};

/** rx`...${'PP'}` style helper: names in {braces} are replaced by the vocabulary above. */
const expand = source => source.replace(/\{([A-Z]+)\}/g, (_, k) => `(?:${expand(T[k])})`);
export const rx = (source, flags = 'g') => new RegExp(expand(source), flags);

/** Lower-case names mean lines only after the text has introduced them, so "cạnh a" stays a length. */
export function declareNames(src, given) {
  const N = "(?:xy|x'y'|zt|uv|mn|xx'|yy'|zz'|tt'|[a-z]\\d?'?)(?![A-Za-z'\\d])", lines = [], planes = [];
  const put = (name, index) => { const at = src.slice(index, index + name.length); if (/^[\x00-\x7f]+$/.test(at) && !lines.some(l => l.name === name)) lines.push({ name, index }); };
  const each = (m, text, offset) => { for (const x of text.matchAll(new RegExp(`(?<![A-Za-z'\\d])${N}`, 'g'))) put(x[0], offset + x.index); };
  for (const m of given.matchAll(new RegExp(`(?:duong thang|truc|giao tuyen|tiep tuyen|cat tuyen|trung truc)\\s+(?:(?:song song|phan biet|cheo nhau|cat nhau|la|co dinh|bat ky)\\s+)*(\\(?${N}\\)?(?:\\s*(?:,|va)\\s*(?:duong thang\\s*)?\\(?${N}\\)?)*)`, 'g'))) each(m, m[1], m.index + m[0].length - m[1].length);
  for (const m of given.matchAll(new RegExp(`(?<![A-Za-z'\\d√])(${N}\\s*(?://|⊥|∩|(?:song song|vuong goc|cat)(?:\\s*voi)?)\\s*(?:duong thang\\s*)?${N})`, 'g'))) each(m, m[1], m.index);
  for (const m of given.matchAll(new RegExp(`(?<![A-Za-z'\\d√])(${N})\\s*la\\s*(?:mot\\s*)?(?:duong\\s*)?(?:trung truc|tiep tuyen|thang)(?![a-z])`, 'g'))) put(m[1], m.index);
  for (const m of given.matchAll(/(?:(?:mat phang|mp)\s*(?:(?:song song|phan biet|cat nhau|vuong goc|voi nhau)\s*)*|(?:va|,|\/\/|⊥|∩|voi)\s*)\(\s*([PQRHEFαβγ])\s*\)/g)) if (!planes.includes(m[1])) planes.push(m[1]);
  if (!/(?:mat phang|mp)\s*(?:(?:song song|phan biet|cat nhau|vuong goc|voi nhau)\s*)*\(\s*[PQRHEFαβγ]\s*\)/.test(given)) planes.length = 0;
  T.LNB = lines.length ? `(?<![A-Za-z'\\d√/=]|canh |= )(?:${lines.map(l => l.name).sort((a, b) => b.length - a.length).join('|')})(?![A-Za-z'\\d])` : NEVER;
  T.LN = lines.length ? '(?:(?:hai|cac|ba|duong thang|truc|giao tuyen|tiep tuyen|tia)\\s+)*(?:\\(\\s*{LNB}\\s*\\)|{LNB})' : NEVER;
  T.NPL = planes.length ? `(?:(?:(?:hai|cac)\\s*)?(?:mat phang|mp)\\s*)?\\(\\s*(?:${planes.join('|')})\\s*\\)` : NEVER;
  return { lines, planes };
}
export const names = text => text.match(/[A-Z](?:'+|\d)?|(?<=[A-Z]'*)(?:[xyztv]|(?<=O)[a-z])'?(?![a-z])/g) || [];
export const pairs = text => (text.match(rx('{PP}')) || []).map(names);

const fold = ch => {
  if (ch === 'đ') return 'd';
  if (ch === 'Đ') return 'D';
  if (!/\p{L}/u.test(ch)) return ch; // "∉" would otherwise lose its stroke and become "∈"
  const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return base.length === 1 ? base : ch;
};

export function normalize(input) {
  let src = String(input || '').slice(0, MAX_TEXT).normalize('NFC').replace(/[\u200b-\u200d\u2060-\u2064\ufeff]/g, '')
    .replace(/\\[()[\]]/g, ' ').replace(/\\(?:text|textrm|textbf|mathrm|mathbf|mathit|mathbb|operatorname|overline|vec|overrightarrow|boldsymbol)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:over(?:arc|frown)|wideparen)\s*\{([^{}]*)\}/g, ' cung $1').replace(/\^\s*\{?\s*\\prime\s*\}?/g, "'").replace(/\\(?:quad|qquad|displaystyle|limits|,|;|:|!)/g, ' ').replace(/~/g, ' ')
    .replace(/\\(?:notin|not\s*\\in)(?![a-z])/g, '∉').replace(/\\bot(?![a-z])|⟂/g, '⊥').replace(/\\not\s*\\subset/g, '∉').replace(/\\subset(?:eq)?/g, '⊂')
    .replace(/\\alpha|∝/g, 'α').replace(/\\beta/g, 'β').replace(/\\gamma/g, 'γ').replace(/\\(?:cdot|times)/g, '.').replace(/\\(?:ge|geq|le|leq|ne|neq|Rightarrow|Leftrightarrow|sim|cong|dots|ldots|cdots)(?![a-z])/g, ' ')
    .replace(/(đường thẳng\s*\$?\s*\(?)(?:\\Delta|[Δ∆])(?!\s*[A-Z]{2})/gi, '$1w').replace(/(?:\\Delta(?![a-zA-Z])|[Δ∆])(?!\s*\{?\s*[A-Z])/g, ' w ')
    .replace(/\\[dt]?frac\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}\s*\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, '√$1').replace(/\\sqrt\s*/g, '√')
    .replace(/\\(?:widehat|hat|angle)\s*\{?\s*([A-Za-z'\d]+)\s*\}?/g, ' ∠$1')
    .replace(/(?:góc\s*)?∠([a-z]'?[A-Z]'?[a-z]'?)(?![A-Za-z])/g, 'góc $1')
    .replace(/\^\s*\{?\s*(?:\\circ|o|0)\s*\}?/g, '°').replace(/\\circ|º|˚/g, '°')
    .replace(/\\perp/g, '⊥').replace(/\\(?:parallel|mathbin\{\/\/\})/g, '//').replace(/\\cap/g, '∩').replace(/\\in(?![a-z])/g, '∈')
    .replace(/\\(?:left|right|triangle|Delta)/g, m => /tri|Del/.test(m) ? 'tam giác ' : '').replace(/[Δ∆△]/g, 'tam giác ')
    .replace(/\\[,;! ]|[${}\\]/g, ' ').replace(/∥|\/\/+|\|\|/g, '//').replace(/[’′‘`´]/g, "'").replace(/_\s*\{?\s*(\d)\}?/g, '$1')
    .replace(/[₀-₉]/g, d => String(d.charCodeAt(0) - 0x2080)).replace(/[ \t\r\u00a0]+/g, ' ')
    .replace(/(\d|\ba)\s*(?:căn|can)\s*(?:bậc hai\s*)?(?:của\s*)?(?=\d)/gi, '$1√').replace(/(^|[\s=])(?:căn|can)\s*(?=\d)/gi, '$1√');
  // Words are lower-cased, runs of capitals are point names; angles such as xOy stay untouched.
  src = src.replace(/\p{L}+/gu, w => {
    if (/^(?:[a-z][A-Z][a-z]|[A-Z][xyztv]|O[a-z])$/.test(w)) return w;
    const plain = [...w].map(fold).join('');
    return /\p{Ll}/u.test(w) || plain !== w ? w.toLowerCase() : w;
  });
  src = src.replace(/([A-Z]['\d]?)\.(?=[A-Z])/g, '$1·').replace(/((?:chóp|chop|trụ|tru|hộp|hop|phương|phuong|cụt|cut|đều|deu|giác|giac|đứng|dung)\s[A-Z'\d]+)\.(?=\s?[A-Z]{3})/g, '$1·').replace(/· /g, '·');
  const text = [...src].map(fold).join('');
  // Questions describe what to prove, not how to draw: hide them from the construction rules.
  const given = text.replace(/(^|[.,;:?!\n)]\s*|\shay\s)(?:[a-h1-9]\s*[).]\s*)?(?:hay\s)?(?:chung minh|chung to|cmr|cm(?=\s)|tinh|hoi|tim|xac dinh|so sanh|suy ra|co nhan xet)(?![a-z])[^.\n?]*/g,
    (m, lead) => lead + m.slice(lead.length).replace(/[^\n]/g, ' '));
  return { src, text, given };
}

export const VARS = { a: 4, b: 5, c: 6, h: 5, l: 6, r: 3, x: 3, R: 3, k: 2, d: 4 };
export function makeValue(given) {
  const env = { ...VARS };
  for (const m of given.matchAll(/(?<![A-Za-z'\d√])([a-lnp-zR])\s*=\s*(\d+(?:[.,]\d+)?)/g)) env[m[1]] = Number(m[2].replace(',', '.'));
  return raw => {
    const m = raw.trim().match(/^(\d+(?:[.,]\d+)?)?\s*([a-zR])?\s*(?:√\s*(\d+))?\s*(?:\/\s*(\d+))?$/);
    if (!m) return NaN;
    return (m[1] ? Number(m[1].replace(',', '.')) : 1) * (m[2] ? env[m[2]] ?? 4 : 1) * (m[3] ? Math.sqrt(m[3]) : 1) / (m[4] ? Number(m[4]) : 1);
  };
}
