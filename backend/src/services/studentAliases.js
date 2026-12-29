// Student names are not sent to the AI service: each one becomes a code such as [HS3]
// and is put back in the answer.
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = text => String(text || '').normalize('NFC');
const words = name => clean(name).trim().split(/\s+/).filter(Boolean);

function studentAliases(students) {
  const codes = new Map(), names = [], fullNames = new Map(), shortNames = new Map();
  const add = (map, name, code) => { if (name) map.set(name, [...new Set([...(map.get(name) || []), code])]); };
  for (const student of students) {
    const id = String(student._id);
    if (codes.has(id)) continue;
    const parts = words(student.name);
    names.push(parts.join(' ') || 'Học sinh');
    const code = `[HS${names.length}]`;
    codes.set(id, code);
    if (parts.length > 1) add(fullNames, parts.join(' ').toLowerCase(), code);
    add(shortNames, parts.at(-1), code);
    if (parts.length > 2) add(shortNames, parts.slice(-2).join(' '), code);
  }
  const pattern = list => [...list].filter(Boolean).sort((a, b) => b.length - a.length).map(name => escape(name).replace(/ /g, '\\s+')).join('|');
  const full = fullNames.size && new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern(fullNames.keys())})(?![\\p{L}\\p{N}])`, 'giu');
  // A given name alone can be an ordinary word (An, Bình), so it needs a word before it.
  const short = shortNames.size && new RegExp(`(?<![\\p{L}])((?:[Ee]m|[Cc]on|[Bb]ạn|[Cc]háu|[Tt]rò|[Hh]ọc sinh|HS)\\s+)(${pattern(shortNames.keys())})(?![\\p{L}\\p{N}])`, 'gu');
  const some = found => found.slice(0, 5).join(' hoặc ');

  const hide = text => {
    let result = clean(text)
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
      .replace(/(?<!\d)(?:\+?84|0)(?:[ .-]?\d){9}(?!\d)/g, '[số điện thoại]');
    if (full) result = result.replace(full, name => some(fullNames.get(words(name).join(' ').toLowerCase())));
    if (short) result = result.replace(short, (match, before, name) => before + some(shortNames.get(words(name).join(' '))));
    return result;
  };
  // The model sometimes drops the brackets of a code.
  const show = text => String(text || '').replace(/\[\s*HS\s*(\d+)\s*\]/g, (match, number) => names[number - 1] || 'học sinh')
    .replace(/(?<![\p{L}\p{N}])HS(\d+)(?![\p{L}\p{N}])/gu, (match, number) => names[number - 1] || match);
  return { codeOf: id => codes.get(String(id)) || '[HS]', hide, show };
}

module.exports = { studentAliases };
