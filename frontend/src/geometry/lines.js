// Rules for named lines (d, a, xy...), loose points, pairs of circles and named planes (P).
import { rx, names, pairs } from './text.js';
import { add, sub, mul, dot, cross, dist, unit, lerp, mean, rad, foot, footT, meet, incenter } from './vec.js';

const Z = [0, 0, 1];
const { abs, min, max, sqrt, cos, sin } = Math;
const PARALLEL = '(?:song song|//)\\s*(?:voi\\s*)?', PERP = '(?:⊥|vuong goc)\\s*(?:voi\\s*|xuong\\s*|den\\s*|toi\\s*)*';
const TAKE = '(?:ta\\s*)?(?:(?:lan luot|theo thu tu)\\s*)*(?:lay|chon|cho|ve|danh dau)\\s*(?:(?:lan luot|theo thu tu|them|mot|hai|ba|bon|cac|diem|phan biet)\\s*)*';
const rotate = (v, a) => [v[0] * cos(a) - v[1] * sin(a), v[0] * sin(a) + v[1] * cos(a), 0];

export const lineNames = text => text.match(rx('{LNB}')) || [];
const span = f => { const p = [...f.points.values()].map(q => q.p); return p.length > 1 ? max(...p.map(q => dist(q, p[0])), 1) : 6; };
const taken = (f, x) => [...f.points.values()].some(q => dist(q.p, x) < 0.35);

export function defineLine(f, n, p, d, text) {
  if (f.lines.has(n)) return true;
  f.step(`Vẽ đường thẳng ${show(n)}${text ? ` ${text}` : ''}`);
  f.lines.set(n, { p, d: unit(d), ln: n, step: f.now });
  return true;
}
export const show = n => n === 'w' ? 'Δ' : n;

/** "Vẽ đường trung trực của đoạn AB" may be the whole problem: then AB has to be drawn first. */
export function ensureSegment(f, a, b) {
  if (f.points.size || /tam giac|tu giac|hinh|duong tron/.test(f.given)) return;
  f.step(`Vẽ đoạn thẳng ${a}${b}`); f.point(a, [0, 0, 0]); f.point(b, [f.len(a, b) ?? 6, 0, 0]); f.seg(a, b);
}

/** Perpendicular bisector of ab, drawn once with its right angle and equal halves. */
export function drawBisector(f, a, b) {
  const p = mean([f.p(a), f.p(b)]), side = sub(f.p(b), f.p(a)), d = unit(rotate(side, Math.PI / 2)), id = [a, b].sort().join();
  if (f.bisectors.has(id)) return f.bisectors.get(id);
  const line = { p, d, step: 0, reach: dist(f.p(a), f.p(b)) * 0.45 };
  if ([...f.lines.values()].some(l => dist(p, foot(p, l.p, l.d)) < 1e-6 && abs(dot(l.d, d)) > 1 - 1e-9)) return line;
  f.step(`Vẽ đường trung trực của ${a}${b}`); f.seg(a, b); line.step = f.now;
  const n = f.bisectors.size % 3 + 1;
  f.bisectors.set(id, line);
  f.marks.push({ type: 'right', o: p, a, b: a, wayA: side, way: d, step: f.now }, { type: 'tick', a, b: a, n, q: p, step: f.now }, { type: 'tick', a: b, b, n, q: p, step: f.now });
  return line;
}

/** The segment line or named line a phrase ends with. */
export function refOf(f, text) {
  const pp = pairs(text).at(-1);
  if (pp) return f.has(...pp) ? { p: f.p(pp[0]), d: sub(f.p(pp[1]), f.p(pp[0])), a: pp[0], b: pp[1] } : null;
  const n = lineNames(text).at(-1);
  return n ? f.lines.get(n) || null : null;
}

/** A believable position for a line the text leaves free: through a point and/or across the given targets. */
export function freeLine(f, through, targets, circle, chord) {
  if (circle) {
    if (through) return { p: through, d: rotate(unit(sub(circle.c, through)), dist(circle.c, through) > circle.r ? 0.25 : 0.6) };
    return { p: add(circle.c, [0, -(chord && chord < 2 * circle.r ? sqrt(circle.r ** 2 - chord * chord / 4) : circle.r * 0.45), 0]), d: [1, 0, 0] };
  }
  const known = targets.filter(Boolean);
  if (!through && known.length > 1) {
    const at = (l, t) => l.a ? lerp(l.p, add(l.p, l.d), t) : add(l.p, mul(l.d, t));
    const p = at(known[0], known[0].a ? 0.58 : 0.7), q = at(known[1], known[1].a ? 0.4 : -0.7);
    if (dist(p, q) > 1e-6) return { p, d: sub(q, p) };
  }
  if (!through && known.length === 1 && !known[0].a) return { p: known[0].p, d: rotate(known[0].d, rad(58)) };
  const base = through || (known[0] ? add(known[0].p, mul(known[0].d, 0.5)) : [0, 0, 0]);
  let best = null;
  for (let i = 1; i < 36; i++) {
    const d = [cos(i * Math.PI / 36), sin(i * Math.PI / 36), 0];
    const score = known.reduce((s, l) => {
      const x = meet(base, d, l.p, l.d);
      if (!x) return s - 5;
      const t = l.a ? footT(x, l.p, l.d) : 0.5;
      return s - max(0, 0.2 - t, t - 0.8) * 4 - abs(dot(unit(l.d), d)) * 0.4 - (abs(dot(unit(l.d), d)) < 0.17 ? 0.6 : 0) /* a free line must not pass for an altitude */ - abs(t - 0.38) * 0.3;
    }, 0);
    if (!best || score > best.score) best = { p: base, d, score };
  }
  return best;
}

/** Through a vertex without cutting the opposite side, or simply clear of everything drawn so far. */
function quietLine(f, through) {
  if (through) {
    const tri = f.polygons.find(q => q.names.includes(through));
    const others = tri?.names.filter(n => n !== through);
    return { p: f.p(through), d: others?.length === 2 ? rotate(sub(f.p(others[1]), f.p(others[0])), 0.24) : rotate([1, 0, 0], 0.35) };
  }
  const all = [...f.points.values()].map(q => q.p), circle = f.circles[0];
  if (circle) return { p: add(circle.c, [0, -circle.r * 1.55, 0]), d: [1, 0, 0] };
  if (f.lines.size) return { p: [0, 0, 0], d: rotate([1, 0, 0], 0.9 * f.lines.size) };
  return { p: all.length ? [mean(all)[0], min(...all.map(q => q[1])) - span(f) * 0.25, 0] : [0, 0, 0], d: [1, 0, 0] };
}

/** "Lấy A, B trên d sao cho HA = HB": the point H both are equally far from. */
function twinOf(f, list) {
  if (list.length !== 2 || f.has(list[0]) || f.has(list[1])) return null;
  for (const r of f.relations) if (r.k === 1) { const h = r.a.find(n => r.b.includes(n)), ends = [...r.a, ...r.b].filter(n => n !== h); if (h && list.every(n => ends.includes(n))) return h; }
  return null;
}

/** Spreads points along a line, honouring stated lengths and "X nằm giữa A và B". */
export function placeAlong(f, line, list) {
  const u = unit(line.d), t = p => dot(sub(p, line.p), u);
  let order = [...list];
  for (const m of f.given.matchAll(rx('({PT})\\s*(?:nam\\s*|o\\s*)*giua\\s*(?:hai\\s*)?(?:diem\\s*)?({PT})\\s*(?:va|,)\\s*({PT})'))) {
    if (![m[1], m[2], m[3]].every(n => list.includes(n))) continue;
    const slots = [m[2], m[1], m[3]], idx = slots.map(n => order.indexOf(n)).sort((a, b) => a - b);
    idx.forEach((i, j) => { order[i] = slots[j]; });
  }
  const s = f.points.size > 1 ? max(1, span(f) * 0.42) : 2.4;
  const twin = twinOf(f, list);
  if (twin && f.has(twin)) { const w = f.len(twin, list[0]) ?? s; list.forEach((n, i) => f.point(n, add(f.p(twin), mul(u, i ? w : -w)))); return; }
  const on = [...f.points].filter(([, q]) => dist(q.p, foot(q.p, line.p, u)) < 1e-6);
  let previous = null;
  order.filter(n => !f.has(n)).forEach((n, i, all) => {
    const anchor = previous || on.find(([q]) => f.len(q, n) !== undefined)?.[0];
    let x = anchor ? t(f.p(anchor)) + (f.len(anchor, n) ?? s) : (i - (all.length - 1) / 2) * s + (all.length % 2 ? s * 0.6 : 0);
    if (!anchor && on.length) x = max(...on.map(([, q]) => t(q.p))) + s;
    for (let guard = 0; guard < 8 && taken(f, add(line.p, mul(u, x))); guard++) x += s * 0.5;
    f.point(n, add(line.p, mul(u, x))); previous = n;
  });
}

function placeOff(f, line, list, sides) {
  const u = unit(line.d); let n = cross(Z, u);
  if (n[1] < -1e-9 || (abs(n[1]) < 1e-9 && n[0] < 0)) n = mul(n, -1);
  const size = f.points.size > 1 ? max(2, span(f) * 0.6) : 3, center = f.points.size && line.a ? add(line.p, mul(line.d, 0.4)) : line.p;
  // A loose point must not look as if it belonged to a segment already drawn.
  const crowded = x => taken(f, x) || f.segments.some(s => dist(x, foot(x, f.p(s.a), sub(f.p(s.b), f.p(s.a)))) < 0.3);
  list.forEach((q, i) => {
    if (f.has(q)) return;
    const x = (i - (list.length - 1) / 2) * size * 1.25, y = size * (i % 2 ? 0.72 : 1) * (sides?.[i] ?? 1);
    let p = add(add(center, mul(u, x)), mul(n, y));
    for (let g = 0; g < 6 && crowded(p); g++) p = add(p, mul(u, size * 0.4));
    f.point(q, p);
  });
}

export function dropToLine(f, x, y, line) {
  const p = f.p(x), h = foot(p, line.p, line.d);
  f.step(`Kẻ ${x}${y} ⊥ ${line.a ? line.a + line.b : show(line.ln)} tại ${y}`);
  f.point(y, h); f.seg(x, y);
  if (dist(p, h) > 1e-6) f.marks.push({ type: 'right', at: y, a: x, b: y, way: line.d, step: f.now });
}

const split = text => text.match(rx('{PT}')) || [];

export function collectLines(f, on, h) {
  const g = f.given;
  const explicit = f.explicit = new Set();
  const flat = !f.is3D || f.abstract;
  const def = (n, run) => { explicit.add(n); return () => f.lines.has(n) || run(); };
  const relative = (n, q, ref, kind) => () => {
    const r = refOf(f, ref);
    if (!r || (q && !f.has(q))) return false;
    if (/⊥|vuong/.test(kind)) {
      const p = q ? f.p(q) : add(r.p, mul(r.a ? r.d : [0, 0, 0], 0.5)), x = foot(p, r.p, r.d);
      const d = dist(x, p) > 1e-7 ? sub(p, x) : rotate(r.d, Math.PI / 2);
      return defineLine(f, n, p, d, `${q ? `qua ${q} ` : ''}vuông góc với ${r.a ? r.a + r.b : show(r.ln)}`);
    }
    return defineLine(f, n, q ? f.p(q) : add(r.p, mul(cross(Z, unit(r.d)), -max(2.6, r.a ? span(f) * 0.3 : 0))), r.d, `${q ? `qua ${q} ` : ''}song song với ${r.a ? r.a + r.b : show(r.ln)}`);
  };

  if (f.lineList.length && flat) {
    on(`({LNB})\\)?\\s*(?:la\\s*duong thang\\s*)?(?:di\\s*)?(?:qua|ke tu|tu)\\s*(?:diem\\s*)?({PT})\\s*(?:va\\s*|,\\s*)?(${PARALLEL}|${PERP})(?:duong thang\\s*)?({REF})`, m => def(m[1], relative(m[1], m[2], m[4], m[3])));
    on(`(?:qua|tu|tai)\\s*(?:diem\\s*)?({PT})\\s*,?\\s*(?:ta\\s*)?(?:ke|ve|dung)\\s*(?:mot\\s*)?(?:duong thang|tia|duong)?\\s*\\(?({LNB})\\)?\\s*(${PARALLEL}|${PERP})({REF})`, m => def(m[2], relative(m[2], m[1], m[4], m[3])));
    on(`({LNB})\\)?\\s*(${PARALLEL}|${PERP})({REF})\\s*(?:tai|qua|o)\\s*(?:diem\\s*)?({PT})`, m => def(m[1], () => {
      const r = refOf(f, m[3]);
      if (!r) return false;
      // "Qua A vẽ d' vuông góc với d tại B": the line starts at A and B is where it lands.
      const from = g.slice(0, m.index).match(rx('(?:qua|tu)\\s*(?:diem\\s*)?({PT})[^.;\\n]*$', ''))?.[1];
      if (from && from !== m[4] && /⊥|vuong/.test(m[2])) {
        if (!f.has(from) || !relative(m[1], from, m[3], m[2])()) return false;
        const x = foot(f.p(from), r.p, r.d); f.point(m[4], x);
        f.marks.push({ type: 'right', at: m[4], a: m[4], b: m[4], wayA: f.lines.get(m[1]).d, way: r.d, step: f.now }); return true;
      }
      if (!f.has(m[4])) { if (r.a) { f.step(`Lấy ${m[4]} trên ${r.a}${r.b}`); f.point(m[4], lerp(f.p(r.a), f.p(r.b), 0.4)); } else placeAlong(f, r, [m[4]]); }
      const ok = relative(m[1], m[4], m[3], m[2])();
      if (ok && /⊥|vuong/.test(m[2])) f.marks.push({ type: 'right', at: m[4], a: m[4], b: m[4], wayA: f.lines.get(m[1]).d, way: r.d, step: f.now });
      return ok;
    }));
    on(`({LNB})\\)?\\s*(${PARALLEL}|${PERP})({REF})(?!\\s*(?:tai|qua|o)\\s*{PT})`, m => {
      const n = m[1], other = pairs(m[3]).length ? null : lineNames(m[3]).at(-1);
      explicit.add(n); if (other) explicit.add(other);
      return () => {
        if (f.lines.has(n)) return !other || f.lines.has(other) || relative(other, null, n, m[2])();
        // "a ⊥ BC" beside a fuller sentence ("a đi qua A và a ⊥ BC"): keep the stated point.
        const q = g.match(rx(`(?<![A-Za-z'])${n}\\)?\\s*(?:di\\s*)?qua\\s*(?:diem\\s*)?({PT})`, ''))?.[1];
        return relative(n, q, m[3], m[2])();
      };
    });
    on('({LNB})\\s*(?:va|,)\\s*({LNB})\\s*(?:(?:cung|la hai duong thang|phan biet)\\s*)*(song song|vuong goc)(?:\\s*(?:voi nhau)?\\s*(?:tai|o)\\s*({PT}))?(?!\\s*voi(?!\\s*nhau))', m => {
      explicit.add(m[2]);
      return () => {
        if (f.lines.has(m[1]) === f.lines.has(m[2])) return f.lines.has(m[1]);
        const [a, b] = f.lines.has(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
        const ok = relative(b, null, a, m[3])();
        if (ok && m[4] && !f.has(m[4])) { f.point(m[4], meet(f.lines.get(a).p, f.lines.get(a).d, f.lines.get(b).p, f.lines.get(b).d)); f.marks.push({ type: 'right', at: m[4], a: m[4], b: m[4], wayA: f.lines.get(a).d, way: f.lines.get(b).d, step: f.now }); }
        return ok;
      };
    });
    on('duong thang\\s*(song song|vuong goc)\\s*(?:voi nhau\\s*)?({LNB})\\s*(?:va|,)\\s*({LNB})', m => { explicit.add(m[3]); return () => f.lines.has(m[3]) || (f.lines.has(m[2]) ? relative(m[3], null, m[2], m[1])() : false); });
    // Lines through one common point.
    on('({LN}(?:{AND}{LN})+)\\s*(?:(?:cung|deu)\\s*)*(?:cat nhau|giao nhau|dong quy)\\s*(?:tai|o)\\s*(?:(?:mot\\s*)?diem\\s*)?({PT})', m => {
      const list = [...new Set(lineNames(m[1]))];
      list.forEach(n => explicit.add(n));
      return () => {
        const free = list.filter(n => !f.lines.has(n));
        if (!f.has(m[2])) {
          const ready = list.filter(n => f.lines.has(n)).map(n => f.lines.get(n));
          if (ready.length > 1) { const x = meet(ready[0].p, ready[0].d, ready[1].p, ready[1].d); if (!x) return 'song song'; f.step(`${m[2]} là giao điểm của ${list.slice(0, 2).map(show).join(' và ')}`); f.point(m[2], x); }
          else { if (f.points.size && !ready.length) return false; f.step(`Lấy điểm ${m[2]}`); f.point(m[2], ready[0]?.p ?? [0, 0, 0]); }
        }
        const a = Number(g.match(/goc[^.]{0,40}?(?:bang|la|=)\s*(\d+)\s*(?:°|do)/)?.[1]) || (list.length === 2 ? 55 : 180 / list.length);
        free.forEach(n => defineLine(f, n, f.p(m[2]), rotate([1, 0, 0], rad(a) * list.indexOf(n)), `qua ${m[2]}`));
        return true;
      };
    });
    on('trung truc\\s*\\(?({LNB})\\)?\\s*(?:cua\\s*)?{SIDE}({PP})|({LNB})\\)?\\s*la\\s*(?:duong\\s*)?trung truc\\s*(?:cua\\s*)?{SIDE}({PP})', m => {
      const n = m[1] || m[3], [a, b] = names(m[2] || m[4]);
      return def(n, () => {
        ensureSegment(f, a, b);
        if (!f.has(a, b)) return false;
        const p = mean([f.p(a), f.p(b)]), d = sub(f.p(b), f.p(a));
        defineLine(f, n, p, rotate(d, Math.PI / 2), `là trung trực của ${a}${b}`); f.seg(a, b);
        f.marks.push({ type: 'right', o: p, a, b: a, wayA: d, way: rotate(d, Math.PI / 2), step: f.now }, { type: 'tick', a, b: a, n: 1, q: p, step: f.now }, { type: 'tick', a: b, b, n: 1, q: p, step: f.now });
        return true;
      });
    });
    on('({LNB})\\)?\\s*la\\s*(?:mot\\s*)?tiep tuyen[^.;\\n]{0,40}?(?:tai|voi)\\s*({PT})|tiep tuyen\\s*\\(?({LNB})\\)?[^.;,\\n]{0,40}?tai\\s*({PT})|(?:tai|qua|tu)\\s*(?:diem\\s*)?({PT})\\s*,?\\s*(?:ta\\s*)?(?:ke|ve)\\s*tiep tuyen\\s*({LNB})|({LNB})\\)?\\s*tiep xuc\\s*(?:voi\\s*)?[^.;,\\n]{0,24}?tai\\s*({PT})', m => {
      const n = m[1] || m[3] || m[6] || m[7], q = m[2] || m[4] || m[5] || m[8];
      return def(n, () => {
        let c = f.circles.find(k => f.has(q) && abs(dist(k.c, f.p(q)) - k.r) < 1e-6);
        if (!c) { if (f.has(q) || !f.circles[0]) return false; c = f.circles[0]; f.point(q, add(c.c, [0, -c.r, 0])); }
        return defineLine(f, n, f.p(q), cross(Z, sub(f.p(q), c.c)), `là tiếp tuyến tại ${q}`);
      });
    });
    on('({LNB})\\)?\\s*la\\s*(?:(?:duong|tia)\\s*)?(phan giac\\s*(?:cua\\s*)?(?:goc|∠)\\s*(?:{PPP}|{PT}))', m => def(m[1], () => { const l = h.lineOf(f, m[2]); return l ? defineLine(f, m[1], l.p, l.d, `là ${m[2].replace(/phan giac/, 'phân giác').replace(/cua/, 'của').replace('goc', 'góc')}`) : false; }));
    on('({LNB})\\)?\\s*(?:di\\s*)?qua\\s*(?:hai\\s*)?(?:diem\\s*)?({PT})\\s*(?:va|,)\\s*({PT})', m => def(m[1], () => {
      if (!f.points.size && !f.lines.size && !/tam giac|hinh|duong tron|doan/.test(g)) { defineLine(f, m[1], [0, 0, 0], [1, 0, 0], `qua ${m[2]} và ${m[3]}`); placeAlong(f, f.lines.get(m[1]), [m[2], m[3]]); return true; }
      return f.has(m[2], m[3]) ? defineLine(f, m[1], f.p(m[2]), sub(f.p(m[3]), f.p(m[2])), `qua ${m[2]} và ${m[3]}`) : false; }));
    on('({LNB})\\)?\\s*(?:bat ky\\s*)?(?:di\\s*)?qua\\s*(?:diem\\s*)?({PT})', m => () => {
      if (f.lines.has(m[1])) return true;
      if (!f.has(m[2])) { if (f.points.size || f.lines.size) return false; f.point(m[2], [0, 0, 0]); }
      const l = quietLine(f, m[2]); return defineLine(f, m[1], l.p, l.d, `qua ${m[2]}`);
    }, 1);
    f.lineList.forEach(({ name, index }) => f.statements.push({ index, end: index + 1, prio: rx(`(?<![A-Za-z'])${name}\\)?\\s*(?:cat|khong cat|tiep xuc|khong giao)`, '').test(g) ? 2 : 1, text: '', run: () => {
      if (f.lines.has(name)) return true;
      const l = quietLine(f); return defineLine(f, name, l.p, l.d);
    } }));
  }

  // "Qua A vẽ đường thẳng song song với BC" with no name and no intersection still asks for a line.
  if (flat) on(`(?:qua|tu|tai)\\s*(?:diem\\s*)?({PT})\\s*(?:(?:(?:nam|o)\\s*)?(?:ngoai|tren|thuoc|∈|∉)\\s*{REF}\\s*(?:cua\\s*goc\\s*[a-z]'?{P}[a-z]'?\\s*)?)?,?\\s*(?:ta\\s*)?(?:(?:hay\\s*)?(?:ke|ve|dung)\\s*)?(?:mot\\s*)?(?:duong thang\\s*|duong\\s*)?(${PARALLEL}|${PERP})({REF})(?!\\s*[^.;\\n]{0,12}(?:cat|giao|tai))`, m => () => {
    const q = m[1], r = refOf(f, m[3]);
    // "Từ A kẻ đường vuông góc AH": AH is the perpendicular, not what it is perpendicular to.
    if (names(m[3]).includes(q)) return true;
    if (!f.has(q) || !r) return false;
    const p = f.p(q), c = foot(p, r.p, r.d), up = /⊥|vuong/.test(m[2]), d = up ? (dist(c, p) > 1e-7 ? sub(p, c) : rotate(r.d, Math.PI / 2)) : r.d;
    if ([...f.lines.values()].some(l => dist(p, foot(p, l.p, l.d)) < 1e-6 && abs(abs(dot(unit(d), l.d)) - 1) < 1e-6)) return true;
    f.step(`Vẽ đường thẳng qua ${q} ${up ? 'vuông góc' : 'song song'} với ${r.a ? r.a + r.b : show(r.ln)}`);
    f.lines.set(`_${f.now}`, { p, d: unit(d), ln: '', step: f.now });
    if (up) f.marks.push({ type: 'right', o: c, a: q, b: q, wayA: d, way: r.d, step: f.now });
    return true;
  }, 2);

  /* Points off, along and between */
  const soleLine = () => f.lines.size === 1 ? [...f.lines.values()][0] : null;
  if (flat) {
    on('({PL})\\s*(?:(?:la|nam|o|mot|diem|cung|deu)\\s*)*(?:ben\\s*)?(?:(?:phia\\s*)?(?:ngoai|tren|duoi)(?=\\s*(?:duong thang|doan|d|canh)|\\s*(?:[.,;\\n]|$))|ngoai|khong\\s*(?:thuoc|nam tren|nam trong)|∉)\\s*(?!\\s*(?:duong tron|tam giac|tu giac|hinh|goc|cung|nua|\\())({REF})?', m => {
      if (/(?:^|\s)(?:tren|duoi)/.test(m[0]) && !/phia/.test(m[0])) return null;
      if (!m[2] && (/duong tron/.test(g) || !f.lineList.length)) return null;
      return () => {
        const list = split(m[1]).filter(q => !f.has(q));
        if (!list.length) return true;
        let r = m[2] ? refOf(f, m[2]) : soleLine();
        if (!r) return false;
        f.step(`Lấy ${list.join(', ')} nằm ngoài ${r.a ? r.a + r.b : show(r.ln)}`);
        placeOff(f, r, list, /duoi/.test(m[0]) ? list.map(() => -1) : null); return true;
      };
    });
    on(`(?:ngoai|khong thuoc)\\s*({REF})\\s*,?\\s*${TAKE}({PL})`, m => () => { const r = refOf(f, m[1]), list = split(m[2]); if (!r) return false; if (!f.has(...list)) { f.step(`Lấy ${list.join(', ')} nằm ngoài ${r.a ? r.a + r.b : show(r.ln)}`); placeOff(f, r, list); } return true; });
    on('({PL})\\s*(?:(?:nam|o|thuoc|ve|tren|cung thuoc)\\s*)*(cung (?:mot )?(?:phia|nua mat phang)|(?:khac|hai) (?:phia|nua mat phang)|mot nua mat phang)[^.;\\n]{0,40}?({REF})', m => () => {
      const list = split(m[1]), r = refOf(f, m[3]);
      if (!r) return false;
      if (list.every(q => f.has(q))) return true;
      f.step(`Lấy ${list.join(', ')} nằm ${/khac|hai/.test(m[2]) ? 'khác' : 'cùng'} phía đối với ${r.a ? r.a + r.b : show(r.ln)}`);
      placeOff(f, r, list, /khac|hai/.test(m[2]) ? list.map((_, i) => i % 2 ? -1 : 1) : null); return true;
    });
    if (f.lineList.length) {
      on('({PL})\\s*(?:(?:bat ky|bat ki|tuy y|nam|di dong|di chuyen|thay doi|cung|deu|la|mot|diem)\\s*)*(?:thuoc|∈|tren)\\s*({LN})', m => () => { const l = f.lines.get(lineNames(m[2]).at(-1)), list = split(m[1]).filter(q => !f.has(q)); if (!l || (f.level < 2 && twinOf(f, list) && !f.has(twinOf(f, list)))) return false; if (list.length) { f.step(`Lấy ${list.join(', ')} trên ${show(l.ln)}`); placeAlong(f, l, list); } return true; }, 1);
      on(`(?:tren|thuoc)\\s*({LN})\\s*,?\\s*${TAKE}({PL})`, m => () => { const l = f.lines.get(lineNames(m[1]).at(-1)), list = split(m[2]).filter(q => !f.has(q)); if (!l || (f.level < 2 && twinOf(f, list) && !f.has(twinOf(f, list)))) return false; if (list.length) { f.step(`Lấy ${list.join(', ')} trên ${show(l.ln)}`); placeAlong(f, l, list); } return true; });
      on(`({PP})\\s*${PERP}({LN})(?:\\s*(?:tai|o)\\s*({PT}))?`, m => () => {
        const l = f.lines.get(lineNames(m[2]).at(-1)), [a, b] = names(m[1]);
        if (!l) return false;
        if (f.has(a, b)) { f.seg(a, b); if (m[3] && !f.has(m[3])) return h.intersect(f, m[1], m[2], [m[3]]); return true; }
        const [x, y] = f.has(a) ? [a, b] : [b, a];
        if (!f.has(x)) return false;
        if (m[3] && m[3] !== y) return false;
        if (dist(f.p(x), foot(f.p(x), l.p, l.d)) < 1e-7) { f.step(`Dựng ${x}${y} ⊥ ${show(l.ln)}`); f.point(y, add(f.p(x), mul(cross(Z, l.d), f.len(x, y) ?? 3))); f.seg(x, y); f.marks.push({ type: 'right', at: x, a: y, b: y, way: l.d, step: f.now }); return true; }
        dropToLine(f, x, y, l); return true;
      });
      on('({PT})\\s*(?:la\\s*)?(?:diem\\s*)?doi xung\\s*(?:cua\\s*|voi\\s*)?({PT})\\s*qua\\s*({LN})', m => () => {
        const l = f.lines.get(lineNames(m[3]).at(-1));
        if (f.has(m[1])) return true;
        if (!l || !f.has(m[2])) return false;
        const c = foot(f.p(m[2]), l.p, l.d);
        f.step(`${m[1]} đối xứng với ${m[2]} qua ${show(l.ln)}`); f.point(m[1], sub(mul(c, 2), f.p(m[2]))); f.seg(m[1], m[2], 'aux'); return true;
      });
    }
    on('duong vuong goc\\s*({PP})(?:\\s*(?:ke\\s*|ha\\s*|ve\\s*)?tu\\s*{PT})?(?:\\s*(?:xuong|den|toi|voi)\\s*({REF}))?', m => () => {
      const [a, b] = names(m[1]);
      if (f.has(a, b)) { f.seg(a, b); return true; }
      const [x, y] = f.has(a) ? [a, b] : [b, a], r = m[2] ? refOf(f, m[2]) : refOf(f, g.slice(m.index).match(rx('(?:den|xuong|toi)\\s*({REF})', ''))?.[1] || '') || soleLine();
      if (!r || !f.has(x)) return false;
      dropToLine(f, x, y, r); return true;
    });
    on('duong xien\\s*({PPL})', m => () => {
      const r = soleLine() || refOf(f, g.slice(m.index + m[0].length).match(rx('(?:den|xuong|toi)\\s*({REF})', ''))?.[1] || ''), list = pairs(m[1]);
      if (!r || !list.every(q => f.has(q[0]) || f.has(q[1]))) return false;
      list.forEach(([a, b], i) => { const [x, y] = f.has(a) ? [a, b] : [b, a]; if (!f.has(y)) { const o = foot(f.p(x), r.p, r.d), w = dist(o, f.p(x)); f.step(`Kẻ đường xiên ${x}${y}`); f.point(y, add(o, mul(unit(r.d), w * (i % 2 ? 1.25 : -0.8)))); } f.seg(x, y); });
      return true;
    });
    const collinear = list => () => {
      if (list.every(q => f.has(q))) return true;
      if (f.points.size && list.some(q => f.has(q))) {
        const known = list.filter(q => f.has(q));
        if (known.length < 2) return false;
        const p = f.p(known[0]), l = { p, d: sub(f.p(known[1]), p) };
        list.filter(q => !f.has(q)).forEach(q => {
          const mid = rx(`${q}\\s*(?:nam\\s*|o\\s*)*giua`, '').test(g); f.step(`Lấy ${q} trên đường thẳng ${known.join('')}`);
          const w = dist(p, f.p(known[1])), a = f.len(known[0], q), b = f.len(known[1], q);
          f.point(q, add(p, mul(l.d, mid ? (a ? a / w : b ? 1 - b / w : 0.4) : 1 + (b ? b / w : 0.45)))); f.seg(known[mid ? 0 : 1], q);
        });
        return true;
      }
      f.step(`Lấy ${list.join(', ')} thẳng hàng`); placeAlong(f, { p: [0, 0, 0], d: [1, 0, 0] }, list);
      const sorted = [...list].sort((a, b) => f.p(a)[0] - f.p(b)[0]); f.seg(sorted[0], sorted.at(-1)); return true;
    };
    on('({PL})\\s*(?:(?:cung|phan biet|deu)\\s*)*(?<!khong )thang hang', m => collinear(split(m[1])));
    on('({PT})\\s*(?:nam\\s*|o\\s*)*giua\\s*(?:hai\\s*)?(?:diem\\s*)?({PT})\\s*(?:va|,)\\s*({PT})', m => collinear([m[2], m[1], m[3]]), 1);

    /* Inside or outside a figure */
    const zone = (list, where, n) => () => {
      const q = n || f.polygons[0]?.names;
      if (list.every(x => f.has(x))) return true;
      if (!q || !f.has(...q)) return false;
      const pts = q.map(x => f.p(x)), c = mean(pts);
      f.step(`Lấy ${list.join(', ')} nằm ${where} ${q.join('')}`);
      list.filter(x => !f.has(x)).forEach((x, i) => {
        const edge = mean([pts[(i + 1) % pts.length], pts[(i + 2) % pts.length]]);
        f.point(x, where === 'trong' ? add(lerp(c, pts[(i + 1) % pts.length], 0.4 - 0.15 * i), [0, 0, 0]) : add(edge, mul(sub(edge, c), 1.3)));
      });
      return true;
    };
    const FIGURE = '(?:(?:mien\\s*)?(?:tam giac|tu giac|hinh (?:vuong|chu nhat|thoi|binh hanh|thang)))';
    on(`({PL})\\s*(?:(?:la|mot|diem|bat ky|bat ki|tuy y|nam|o)\\s*)*(?:ben\\s*|phia\\s*)?(trong|ngoai)\\s*(?:cua\\s*)?${FIGURE}(?:\\s*(do|nay)|\\s*((?<![A-Z'·]){P}{3,4}(?![A-Z'·])))?`, m => zone(split(m[1]), m[2] === 'trong' ? 'trong' : 'ngoài', m[4] && names(m[4])));
    on(`(?:ben\\s*|phia\\s*)?(trong|ngoai)\\s*${FIGURE}\\s*({P}{3,4})?\\s*,?\\s*${TAKE}({PL})(?![A-Z'])`, m => zone(split(m[3]), m[1] === 'trong' ? 'trong' : 'ngoài', m[2] && names(m[2])));
    on("({PT})\\s*(?:(?:la|mot|diem|bat ky|tuy y|nam|o)\\s*)*(?:ben\\s*)?trong\\s*goc\\s*([a-z]'?)?({P})?([a-z]'?)?|(?:ben\\s*)?trong\\s*goc\\s*[a-zA-Z']*\\s*,?\\s*(?:lay|cho|ve)\\s*(?:diem\\s*)?({PT})", m => () => {
      const q = m[1] || m[5];
      if (f.has(q)) return true;
      const rays = [...f.points].filter(([, v]) => v.ray).map(([n]) => n), o = m[3] || f.angleVertex, [x, y] = m[3] && m[2] ? [m[2], m[4]] : rays;
      if (!o || !f.has(o, x, y)) return false;
      const O = f.p(o), a = unit(sub(f.p(x), O)), b = unit(sub(f.p(y), O));
      f.step(`Lấy ${q} nằm trong góc ${x}${o}${y}`); f.point(q, add(O, mul(unit(add(mul(a, 1.25), b)), 5))); return true;
    });
    on('(?:cho|lay|ve|va)\\s*(?:(?:mot|hai|ba|bon|cac|diem|phan biet)\\s*)*diem\\s*(?:(?:phan biet|khong thang hang|bat ky|tuy y)\\s*)*({PL})', m => () => {
      const list = split(m[1]);
      if (list.every(q => f.has(q))) return true;
      if (f.lines.size && !f.circles.length) { f.step(`Lấy ${list.join(', ')}`); placeOff(f, [...f.lines.values()][0], list); return true; }
      if (f.points.size || f.lines.size || f.circles.length || f.lineList.length) return false;
      f.step(`Lấy ${list.join(', ')}`);
      const spots = list.length === 2 ? [[0, 0, 0], [f.len(...list) ?? 5, 0, 0]] : [[1.8, 3.6, 0], [0, 0, 0], [5.2, 0.3, 0], [5.8, 3.4, 0], [3, -1.8, 0]];
      list.forEach((q, i) => f.point(q, spots[i % 5])); return true;
    }, 2);
  }

  /* Rays and angles */
  on("(?:goc\\s*)?([a-z]'?)({P})([a-z]'?)\\s*(?:va|,)\\s*(?:goc\\s*)?([a-z]'?)({P})([a-z]'?)\\s*(?:la\\s*)?(?:(?:hai|goc)\\s*)*ke bu|ke bu\\s*(?:la\\s*)?([a-z]'?)({P})([a-z]'?)\\s*(?:va|,)\\s*(?:goc\\s*)?([a-z]'?)({P})([a-z]'?)", m => () => {
    const [x, o, y, y2, , z] = m[1] ? m.slice(1, 7) : m.slice(7, 13);
    const shared = [x, y].find(r => r === y2 || r === z), one = shared === x ? y : x, two = shared === y2 ? z : y2;
    if (!shared || f.has(o)) return Boolean(shared);
    f.step(`Vẽ hai góc kề bù ${x}${o}${y} và ${y2}${o}${z}`); f.point(o, [0, 0, 0]);
    const v = f.angle(one, o, shared) ?? (f.angle(two, o, shared) ? 180 - f.angle(two, o, shared) : 65);
    [[one, 0], [shared, v], [two, 180]].forEach(([r, a]) => { f.point(r, [6 * cos(rad(a)), 6 * sin(rad(a)), 0], { ray: true }); f.seg(o, r); });
    f.angleVertex = o; return true;
  });
  on("(?:tia\\s*)?(?:phan giac\\s*)?(?<![A-Za-z'])({P})([a-z]'?)(?![A-Za-z'])\\s*(?:la\\s*)?(?:(?:tia|duong)\\s*)*(?:phan giac)?\\s*(?:cua\\s*)?goc\\s*(?:([a-z]'?)({P})([a-z]'?)|({PPP}))", m => {
    if (!/phan giac/.test(m[0])) return null;
    return () => {
      const [x, o, y] = m[3] ? [m[3], m[4], m[5]] : names(m[6]);
      if (f.has(m[2])) return true;
      if (!f.has(o, x, y)) return false;
      const O = f.p(o), d = add(unit(sub(f.p(x), O)), unit(sub(f.p(y), O)));
      f.step(`Vẽ tia phân giác ${o}${m[2]} của góc ${x}${o}${y}`);
      f.point(m[2], add(O, mul(unit(d), max(dist(O, f.p(x)), dist(O, f.p(y))) * 0.95)), { ray: true }); f.seg(o, m[2]);
      [x, y].forEach(r => f.marks.push({ type: 'angle', at: o, a: r, b: m[2], step: f.now })); return true;
    };
  });
  on("tia\\s*({P})([a-z]'?)(?:\\s*(?:va|,)\\s*(?:tia\\s*)?({P})([a-z]'?))?", m => () => {
    // A ray nothing else explains: open it upwards so that it can be seen.
    const list = [[m[1], m[2]], ...(m[3] ? [[m[3], m[4]]] : [])];
    if (list.every(([, r]) => f.has(r))) return true;
    if (!f.has(...list.map(([o]) => o))) return false;
    const used = f.segments.filter(s => s.a === m[1] && f.points.get(s.b)?.ray).length;
    list.forEach(([o, r], i) => { if (f.has(r)) return; const a = f.angle(r, o, 'x') ?? [55, 120, 85, 150][(i + used) % 4]; f.step(`Vẽ tia ${o}${r}`); f.point(r, add(f.p(o), mul([cos(rad(a)), sin(rad(a)), 0], span(f) * 0.8)), { ray: true }); f.seg(o, r); });
    return true;
  }, 2);

  /* Centre lines from a vertex, and several projections at once */
  on('(phan giac|duong cao|trung tuyen)\\s*(?:trong\\s*)?(?:(?:cua|ke|ha|ve|xuat phat|tu|dinh|cac|hai|ba|goc|∠)\\s*)*({PT})\\s*(?:va|,)\\s*(?:(?:goc|∠|tu|dinh)\\s*)*({PT})\\s*(?:cua\\s*tam giac\\s*{PPP}\\s*)?(?:(?:,|va)\\s*(?:(?:goc|∠|tu|dinh)\\s*)*({PT})\\s*)?(?:cat nhau|dong quy)\\s*(?:tai|o)\\s*(?:diem\\s*)?({PT})', m => () => {
    if (f.has(m[5])) return true;
    if (!f.has(m[2], m[3])) return false;
    const a = h.cevian(f, m[1], m[2]), b = h.cevian(f, m[1], m[3]), x = a && b && meet(a.p, a.d, b.p, b.d);
    if (!x) return false;
    const third = f.has(m[4]) && h.cevian(f, m[1], m[4]);
    f.step(`${m[5]} là giao điểm ${third ? 'ba' : 'hai'} đường ${/giac/.test(m[1]) ? 'phân giác' : /cao/.test(m[1]) ? 'cao' : 'trung tuyến'} từ ${third ? `${m[2]}, ${m[3]} và ${m[4]}` : `${m[2]} và ${m[3]}`}`);
    const from = [[m[2], a], [m[3], b], ...(third ? [[m[4], third]] : [])];
    f.point(m[5], x); from.forEach(([v]) => f.seg(v, m[5]));
    if (/giac/.test(m[1])) from.forEach(([v, l]) => l.side.forEach(q => f.marks.push({ type: 'angle', at: v, a: q, b: m[5], step: f.now })));
    return true;
  });
  on('({PL})\\s*(?:theo thu tu\\s*|lan luot\\s*)*la\\s*(?:cac\\s*)?(?:hinh chieu|chan (?:cac\\s*)?duong (?:vuong goc|cao))\\s*(?:vuong goc\\s*)?(?:(?:cua|ke tu|ha tu|tu)\\s*)?(?:(?:cac|diem)\\s*)*({PL})\\s*(?:(?:tren|len|xuong|den)\\s*)+({REF})', m => {
    const list = split(m[1]), from = split(m[2]);
    if (list.length !== from.length || (list.length === 1 && pairs(m[3]).length)) return null;
    return () => { const r = refOf(f, m[3]); if (!r || !f.has(...from)) return false; list.forEach((q, i) => { if (!f.has(q)) dropToLine(f, from[i], q, r); }); if (r.a) f.seg(r.a, r.b); return true; };
  });
  on('({PL})\\s*(?:(?:theo thu tu|lan luot)\\s*)*(?:la\\s*)?(?:cac\\s*)?(?:diem\\s*)?doi xung\\s*(?:cua\\s*|voi\\s*)?({PT})\\s*qua\\s*(?:(?:trung diem|diem|cac|canh|duong thang)\\s*)*({PT}(?:{AND}{PT})*|{PPL})', m => {
    const list = split(m[1]), by = pairs(m[3]).length ? pairs(m[3]) : split(m[3]).map(q => [q]);
    if (list.length === 1 && !/trung diem/.test(m[0])) return null;
    return () => {
      if (!f.has(m[2], ...by.flat())) return false;
      list.forEach((q, i) => { if (f.has(q) || !by[i]) return; const p = f.p(m[2]), c = by[i].length === 1 ? f.p(by[i][0]) : foot(p, f.p(by[i][0]), sub(f.p(by[i][1]), f.p(by[i][0]))); f.step(`${q} đối xứng với ${m[2]} qua ${by[i].join('')}`); f.point(q, sub(mul(c, 2), p)); f.seg(q, m[2], 'aux'); });
      return true;
    };
  });
  // "trung điểm M của BC" inside another sentence.
  on('trung diem\\s*({PT})\\s*(?:cua\\s*)?{SIDE}({PP})', m => () => { const [a, b] = names(m[2]); if (f.has(m[1])) return true; if (!f.has(a, b)) return false; f.step(`${m[1]} là trung điểm của ${a}${b}`); f.point(m[1], mean([f.p(a), f.p(b)])); f.seg(a, b); f.tick(a, m[1]); f.tick(m[1], b); return true; });

  if (flat) collectCircles(f, on, h);
  if (f.abstract) collectPlanes(f, on, h);
}

function collectCircles(f, on, h) {
  const g = f.given;
  // Two circles: radii and centre distance must agree with how they meet.
  on("\\(?\\s*({P})\\s*(?:;\\s*({V})[^)]*)?\\)\\s*(?:va|,)\\s*(?:duong tron\\s*)?(?:tam\\s*)?\\(\\s*({P})\\s*(?:;\\s*({V})[^)]*)?\\)(?:\\s*(?:(?:cat|tiep xuc|dung|o)\\s*)*(ngoai nhau|ngoai|trong|nhau)?)?(?:\\s*(?:voi nhau)?\\s*(?:tai|o)\\s*(?:(?:hai|diem|phan biet)\\s*)*({PT})(?:\\s*(?:va|,)\\s*({PT}))?)?", m => {
    if (!/duong tron/.test(g) || /hinh tru|hinh tron/.test(g)) return null;
    return () => {
      const [, a, ra, b, rb, , p, q] = m;
      if (f.circles.some(c => c.name === a) && f.circles.some(c => c.name === b)) return true;
      if (f.has(a) || f.has(b)) return false;
      const r1 = (ra && f.value(ra)) || 3, same = ra && rb && ra.trim() === rb.trim(), r2 = (rb && f.value(rb)) || (same ? r1 : r1 * 0.7);
      const R2 = same || !(abs(r1 - r2) < 1e-9 && ra && rb && ra.trim() !== rb.trim()) ? r2 : r1 * 0.7;
      const kind = /tiep xuc trong/.test(g) ? 'in' : /tiep xuc/.test(g) ? 'out' : /ngoai nhau|khong giao nhau/.test(g) ? 'far' : /dong tam/.test(g) ? 'same' : 'cut';
      const said = f.len(a, b), d = kind === 'in' ? abs(r1 - R2) : kind === 'out' ? r1 + R2 : kind === 'same' ? 0 : said ?? (kind === 'far' ? (r1 + R2) * 1.35 : sqrt(r1 * r1 + R2 * R2) * 0.98);
      f.step(`Vẽ hai đường tròn (${a}) và (${b})${kind === 'cut' ? ' cắt nhau' : kind === 'out' ? ' tiếp xúc ngoài' : kind === 'in' ? ' tiếp xúc trong' : ''}`);
      f.point(a, [0, 0, 0]); f.point(b, [d, 0, 0]);
      f.circles.push({ c: [0, 0, 0], r: r1, name: a, step: f.now }, { c: [d, 0, 0], r: R2, name: b, step: f.now });
      if (p) {
        if (kind === 'out' || kind === 'in') { f.point(p, [r1 * (kind === 'in' && R2 > r1 ? -1 : 1), 0, 0]); f.seg(a, b); }
        else { const x = (d * d + r1 * r1 - R2 * R2) / (2 * d), y = sqrt(max(0, r1 * r1 - x * x)); if (!(y > 0)) return 'hai đường tròn không cắt nhau'; f.point(p, [x, y, 0]); if (q) f.point(q, [x, -y, 0]); }
      }
      return true;
    };
  });
  on('tiep tuyen chung\\s*(ngoai|trong)?\\s*({PP})', m => () => {
    const [x, y] = names(m[2]), of = n => rx(`(?<![A-Z'])${n}[^.;]{0,24}?(?:∈|thuoc)\\s*(?:duong tron\\s*)?\\(\\s*({P})`, '').exec(g)?.[1];
    if (f.has(x, y)) return true;
    const c1 = f.circles.find(c => c.name === of(x)) || f.circles[0], c2 = f.circles.find(c => c !== c1 && (!of(y) || c.name === of(y)));
    if (!c1 || !c2) return false;
    const d = sub(c2.c, c1.c), w = dist(c1.c, c2.c), inner = m[1] === 'trong', k = (c1.r + (inner ? c2.r : -c2.r)) / w;
    if (abs(k) >= 1) return 'không có tiếp tuyến chung này';
    const u = unit(d), n = add(mul(u, k), mul(cross(Z, u), sqrt(1 - k * k) * (u[0] < 0 ? -1 : 1)));
    f.step(`Kẻ tiếp tuyến chung ${m[1] === 'trong' ? 'trong' : 'ngoài'} ${x}${y}`);
    f.point(x, add(c1.c, mul(n, c1.r))); f.point(y, add(c2.c, mul(n, inner ? -c2.r : c2.r))); f.seg(x, y);
    [[x, c1, y], [y, c2, x]].forEach(([p, c, o]) => { if (c.name) { f.seg(c.name, p); f.right(p, c.name, o); } }); return true;
  });
  on('duong tron\\s*(?:tam\\s*)?\\(?\\s*({PT})\\s*(?:;|,|co)?\\s*(?:ban kinh\\s*)?({PP})\\s*\\)?|duong tron\\s*\\(?({PT})\\)?\\s*(?:di\\s*)?qua\\s*({PT})', m => {
    const c = m[1] || m[3], p = m[2] ? names(m[2]) : [m[3], m[4]];
    if (m[2] && !/ban kinh|;/.test(m[0])) return null;
    return () => {
      if (f.circles.some(q => q.name === c)) return true;
      if (!f.has(c)) { if (f.points.size) return false; f.point(c, [0, 0, 0]); }
      const r = f.has(...p) ? dist(f.p(p[0]), f.p(p[1])) : f.len(...p) ?? 3;
      f.step(`Vẽ đường tròn tâm ${c} bán kính ${p.join('')}`); f.circles.push({ c: f.p(c), r, name: c, step: f.now });
      p.filter(q => !f.has(q)).forEach(q => f.point(q, add(f.p(c), [r * cos(0.5), r * sin(0.5), 0]))); f.seg(...p); return true;
    };
  }, 1);
  on('duong tron\\s*(?:(?:tam\\s*)?\\(?\\s*({PT})\\s*\\)?\\s*)?(?:di\\s*)?qua\\s*(?:(?:ba|bon|nam|cac|dinh|diem)\\s*)*({PT}(?:{AND}{PT}){2,})', m => () => h.roundPolygon(f, split(m[2]), false, m[1]));
  on('ban kinh\\s*({PPL})', m => () => {
    let ok = true;
    pairs(m[1]).forEach(([a, b], i) => {
      if (f.has(a, b)) { f.seg(a, b); return; }
      const c = f.circles.find(q => q.name === a);
      if (!c) { ok = false; return; }
      const perp = g.slice(m.index).match(rx(`${a}${b}\\s*${PERP}({PP})`, '')), o = perp && refOf(f, perp[1]);
      const d = o ? mul(cross(Z, unit(o.d)), 1) : [cos(0.6 + i * 1.7), sin(0.6 + i * 1.7), 0];
      f.step(`Vẽ bán kính ${a}${b}`); f.point(b, add(c.c, mul(d, c.r))); f.seg(a, b); if (o && f.segments.some(s => [s.a, s.b].includes(a))) f.marks.push({ type: 'right', at: a, a: b, b, way: o.d, step: f.now });
    });
    return ok;
  });
  on('(?:duong kinh|(?<![a-z])day(?: cung)?)\\s*({PP}(?:{AND}(?:(?:duong kinh|day(?: cung)?)\\s*)?{PP})+)', m => {
    const list = pairs(m[1]), dia = /^duong kinh/.test(m[0]);
    return () => {
      const c = f.circles[0];
      if (!c) return false;
      list.forEach(([a, b], i) => {
        if (f.has(a, b)) { f.seg(a, b); return; }
        if (f.has(a) || f.has(b)) return;
        const parallel = rx('^\\s*song song', '').test(g.slice(m.index + m[0].length));
        const turn = dia ? (/vuong goc/.test(g.slice(m.index, m.index + m[0].length + 30)) ? 90 : 52) * i : parallel ? 0 : i * 72;
        const at = t => add(c.c, [c.r * cos(rad(t)), c.r * sin(rad(t)), 0]), open = dia ? 90 : parallel && i ? 42 : 62;
        const mid = (dia ? -90 : parallel && i ? 90 : -90) + turn;
        f.step(`Vẽ ${dia ? 'đường kính' : 'dây'} ${a}${b}`); f.point(a, at(mid - open)); f.point(b, at(mid + open)); f.seg(a, b);
        if (dia && i && turn === 90 && c.name) f.right(c.name, b, list[0][1]);
      });
      return true;
    };
  });
  on('duong tron\\s*(?:tam\\s*)?\\(?\\s*({PT})[^)a-zA-Z]*\\)?\\s*tiep xuc\\s*(?:voi\\s*)?(?:(?:ba|cac|canh)\\s*)*({PPL})\\s*(?:(?:lan luot|theo thu tu)\\s*)*(?:tai|o)\\s*({PL})', m => () => {
    const sides = pairs(m[2]), list = split(m[3]);
    if (!f.has(...sides.flat())) return false;
    let c = f.circles.find(q => q.name === m[1]);
    if (!c) {
      const v = [...new Set(sides.flat())];
      if (v.length !== 3) return false;
      const o = incenter(...v.map(q => f.p(q)));
      f.step(`Vẽ đường tròn (${m[1]}) nội tiếp ${v.join('')}`); f.point(m[1], o);
      c = { c: f.p(m[1]), r: dist(o, foot(o, f.p(v[0]), sub(f.p(v[1]), f.p(v[0])))), name: m[1], step: f.now }; f.circles.push(c);
    }
    f.step(`${list.join(', ')} là các tiếp điểm`);
    list.forEach((q, i) => { if (!sides[i] || f.has(q)) return; f.point(q, foot(c.c, f.p(sides[i][0]), sub(f.p(sides[i][1]), f.p(sides[i][0])))); f.seg(m[1], q, 'aux'); f.right(q, m[1], sides[i][0]); });
    return true;
  });
  on('tam giac\\s*({PPP})\\s*ngoai tiep\\s*(?:duong tron\\s*)?(?:tam\\s*)?\\(?\\s*({PT})', m => () => h.roundPolygon(f, names(m[1]), true, m[2]));
  on('duong tron\\s*(ngoai|noi) tiep\\s*(?:tam giac|tu giac|hinh (?:vuong|chu nhat|thoi|thang))(?!\\s*(?:can\\s*)?[A-Z])', m => () => f.polygons[0] ? h.roundPolygon(f, f.polygons[0].names, m[1] === 'noi') : false);
  on("({PT})\\s*la\\s*(?:diem\\s*)?(?:chinh giua|trung diem)\\s*(?:cua\\s*)?cung\\s*(nho|lon)?\\s*({PP})(?:\\s*khong chua\\s*(?:diem\\s*)?({PT}))?", m => () => {
    const [a, b] = names(m[3]);
    if (f.has(m[1])) return true;
    const c = f.has(a, b) && f.circles.find(q => [a, b].every(n => abs(dist(f.p(n), q.c) - q.r) < 1e-6));
    if (!c) return false;
    const mid = mean([f.p(a), f.p(b)]);
    let d = dist(mid, c.c) > 1e-6 ? unit(sub(mid, c.c)) : unit(cross(Z, sub(f.p(b), f.p(a))));
    if (m[2] === 'lon') d = mul(d, -1);
    const away = m[4] && f.has(m[4]) ? m[4] : null;
    if (away) { const side = v => dot(sub(v, mid), rotate(sub(f.p(b), f.p(a)), Math.PI / 2)); if (side(add(c.c, mul(d, c.r))) * side(f.p(away)) > 0) d = mul(d, -1); }
    f.step(`${m[1]} là điểm chính giữa cung ${a}${b}`); f.point(m[1], add(c.c, mul(d, c.r))); return true;
  });
}

/* ---------- Named planes such as (P) ---------- */

export function buildPlanes(f) {
  const g = f.given, list = f.planeList;
  const [a, b] = list, both = a && b && g;
  const parallel = both && /song song|\/\//.test(g.replace(/duong thang[^.]*/g, '')) && !/giao tuyen|∩/.test(g);
  f.step(list.length ? `Vẽ mặt phẳng ${list.map(n => `(${n})`).join(', ')}` : 'Chọn mặt phẳng quan sát');
  f.planes.set(a ?? '', { p: [0, 0, 0], n: Z, step: f.now });
  if (b) {
    const t = rad(/vuong goc/.test(g.replace(/duong thang[^.]*/g, '')) ? 90 : 58);
    f.planes.set(b, parallel ? { p: [0, 0, 3.4], n: Z, step: f.now } : { p: [0, 0, 0], n: [0, -sin(t), cos(t)], step: f.now, tilted: true });
    if (!parallel) { const d = g.match(rx('(?:giao tuyen|=)\\s*(?:(?:la|chung|duong thang)\\s*)*\\(?({LNB})', ''))?.[1]; if (d) defineLine(f, d, [0, 0, 0], [1, 0, 0], `là giao tuyến của (${a}) và (${b})`); }
  }
  if (list[2]) f.planes.set(list[2], { p: [0, 0, parallel ? 6.8 : 3.4], n: Z, step: f.now });
  if (/cheo nhau/.test(g)) {
    const [x, y] = f.lineList.map(l => l.name);
    if (x && y) { defineLine(f, x, [0, 0, 0], [1, 0.15, 0]); defineLine(f, y, [0, 0, 2.8], [0.45, 1, 0], `chéo nhau với ${show(x)}`); }
  }
}

function collectPlanes(f, on, h) {
  const g = f.given, spots = [[-1.6, -0.9, 0], [1.7, -0.6, 0], [0.4, 1.3, 0], [-2.4, 0.9, 0], [2.6, 0.9, 0]];
  const plane = text => f.planes.get(text.match(/\(\s*([^)\s]+)\s*\)/)?.[1]);
  const frame = pl => { const u = [1, 0, 0]; return [u, cross(pl.n, u)]; };
  const spot = (pl, i) => { const [u, v] = frame(pl), s = spots[i % 5]; return add(pl.p, add(mul(u, s[0]), mul(v, s[1] + (pl.tilted || [...f.planes.values()].some(q => q.tilted) ? 2.2 : 0)))); };
  const count = () => f.points.size;
  on('({LN})\\s*(?:⊥|vuong goc)\\s*(?:voi\\s*)?({NPL})(?:\\s*(?:tai|o)\\s*({PT}))?', m => { const n = lineNames(m[1])[0]; f.explicit.add(n); return () => {
    const pl = plane(m[2]); if (f.lines.has(n)) return true; if (!pl) return false;
    const p = m[3] && f.has(m[3]) ? f.p(m[3]) : add(pl.p, [0, 0, 0]);
    defineLine(f, n, p, pl.n, `vuông góc với ${m[2].match(/\(.*\)/)[0]}`); f.lines.get(n).both = 3.2;
    if (m[3]) f.point(m[3], p); f.marks.push({ type: 'right', o: p, a: '', b: '', wayA: pl.n, way: frame(pl)[0], step: f.now }); return true;
  }; });
  on('({LN})\\s*(?:song song|//)\\s*(?:voi\\s*)?({NPL})', m => { const n = lineNames(m[1])[0]; f.explicit.add(n); return () => { const pl = plane(m[2]); return f.lines.has(n) || (pl ? defineLine(f, n, add(pl.p, mul(pl.n, 2.6)), frame(pl)[0], `song song với ${m[2].match(/\(.*\)/)[0]}`) : false); }; });
  on('({LN})\\s*(?:(?:nam|chua|thuoc|o)\\s*)*(?:trong|⊂|thuoc|tren)\\s*({NPL})|(?:trong|tren)\\s*({NPL})\\s*,?\\s*(?:cho|lay|ve|ke)\\s*({LN})', m => { const n = lineNames(m[1] || m[4])[0]; f.explicit.add(n); return () => { const pl = plane(m[2] || m[3]); if (f.lines.has(n)) return true; if (!pl) return false; const [u, v] = frame(pl), i = f.lines.size; return defineLine(f, n, add(pl.p, mul(v, i ? -0.9 : 0.3)), add(u, mul(v, 0.35 - 0.6 * (i % 2))), `nằm trong ${(m[2] || m[3]).match(/\(.*\)/)[0]}`); }; });
  on('({PL})\\s*(?:(?:nam|o|la|diem|mot)\\s*)*(?:ngoai|khong\\s*(?:thuoc|nam trong|nam tren)|∉)\\s*({NPL})', m => () => {
    const list = split(m[1]).filter(q => !f.has(q)), pl = plane(m[2]);
    if (!pl) return false;
    for (const [i, q] of list.entries()) {
      const under = g.match(rx(`(?<![A-Z'])${q}({P})\\s*(?:⊥|vuong goc)\\s*(?:voi\\s*)?{NPL}`, ''))?.[1];
      if (under && !f.has(under) && f.statements.some(s => s.names?.includes(under))) return false;
      if (i === 0) f.step(`Lấy ${list.join(', ')} nằm ngoài ${m[2].match(/\(.*\)/)[0]}`);
      f.point(q, add(under && f.has(under) ? f.p(under) : add(pl.p, mul(frame(pl)[0], i * 2.4 - (list.length - 1) * 1.2)), mul(pl.n, 3.6 - 0.6 * i)));
    }
    return true;
  });
  on(`({PL})\\s*(?:(?:nam|cung|deu|bat ky|la|diem|mot|khong thang hang)\\s*)*(?<!khong )(?:thuoc|trong|tren|∈)\\s*({NPL})|(?:trong|tren)\\s*({NPL})\\s*,?\\s*${TAKE}({PL})`, m => () => {
    const list = split(m[1] || m[4]).filter(q => !f.has(q)), pl = plane(m[2] || m[3]);
    if (!pl) return false;
    if (list.length) { f.step(`Lấy ${list.join(', ')} trong ${(m[2] || m[3]).match(/\(.*\)/)[0]}`); list.forEach(q => f.point(q, spot(pl, count()))); }
    return true;
  }, 1);
  on('({PP})\\s*(?:⊥|vuong goc)\\s*(?:voi\\s*)?({NPL})', m => () => {
    const [a, b] = names(m[1]), pl = plane(m[2]);
    if (!pl) return false;
    if (!f.has(a, b)) {
      const [x, y] = f.has(a) ? [a, b] : [b, a];
      if (!f.has(x)) return false;
      const z = dot(sub(f.p(x), pl.p), pl.n);
      f.step(`Kẻ ${a}${b} ⊥ ${m[2].match(/\(.*\)/)[0]}`); f.point(y, sub(f.p(x), mul(pl.n, abs(z) > 1e-6 ? z : -(f.len(a, b) ?? 3.6))));
    }
    f.seg(a, b); const on1 = abs(dot(sub(f.p(b), pl.p), pl.n)) < 1e-6 ? [b, a] : [a, b];
    f.marks.push({ type: 'right', at: on1[0], a: on1[1], b: on1[1], way: frame(pl)[0], step: f.now }); return true;
  });
  on('({PL})\\s*(?:(?:theo thu tu|lan luot)\\s*)*la\\s*(?:cac\\s*)?hinh chieu\\s*(?:vuong goc\\s*)?cua\\s*(?:(?:diem|cac)\\s*)*({PL})\\s*(?:(?:tren|len|xuong)\\s*)+({NPL})', all => () => split(all[1]).every((to, i) => {
    const m = [0, to, split(all[2])[i], all[3]], pl = plane(m[3]); if (f.has(m[1])) return true; if (!pl || !m[2] || !f.has(m[2])) return false;
    const p = f.p(m[2]); f.step(`${m[1]} là hình chiếu của ${m[2]} trên ${m[3].match(/\(.*\)/)[0]}`); f.point(m[1], sub(p, mul(pl.n, dot(sub(p, pl.p), pl.n)))); f.seg(m[2], m[1]);
    f.marks.push({ type: 'right', at: m[1], a: m[2], b: m[2], way: frame(pl)[0], step: f.now }); return true;
  }));
}

/** Trims every named line to the drawing and sizes every named plane around its content. */
export function finishLines(f) {
  const all = [...f.points.values()].map(q => q.p), size = all.length > 1 ? max(...all.map(p => max(...all.map(q => dist(p, q))))) : 0;
  const pad = max(size * 0.16, 1.1), ends = [...f.lines.values()];
  const lines = ends.map(l => {
    const on = all.filter(p => dist(p, foot(p, l.p, l.d)) < 1e-5).map(p => dot(sub(p, l.p), l.d));
    ends.forEach(o => { if (o !== l) { const x = meet(l.p, l.d, o.p, o.d); if (x && dist(x, l.p) < 14 + size) on.push(dot(sub(x, l.p), l.d)); } });
    let lo = on.length ? min(...on) : 0, hi = on.length ? max(...on) : 0;
    const want = l.both ? l.both * 2 : max(size * 0.75, 6.4), c = (lo + hi) / 2;
    lo = min(lo - pad, c - want / 2); hi = max(hi + pad, c + want / 2);
    const flip = l.d[0] < -1e-9 || (abs(l.d[0]) < 1e-9 && l.d[1] < 0) ? -1 : 1, at = t => add(l.p, mul(l.d, t));
    return { name: show(l.ln), p: at(flip > 0 ? lo : hi), q: at(flip > 0 ? hi : lo), step: l.step };
  });
  // Bisectors run just past what lies on them; other extra strokes already have both ends.
  for (const l of f.bisectors.values()) {
    const on = all.filter(p => dist(p, foot(p, l.p, l.d)) < 1e-5).map(p => dot(sub(p, l.p), l.d)), out = size * 0.09;
    const lo = on.length ? min(-out, min(...on) - out) : -l.reach, hi = on.length ? max(out, max(...on) + out) : l.reach;
    lines.push({ name: '', p: add(l.p, mul(l.d, lo)), q: add(l.p, mul(l.d, hi)), step: l.step });
  }
  f.extra.forEach(l => lines.push({ name: '', ...l }));
  const space = [...all, ...lines.flatMap(l => [l.p, l.q])];
  const planes = [...f.planes].map(([name, pl]) => {
    const u = [1, 0, 0], v = cross(pl.n, u), inside = space.filter(p => abs(dot(sub(p, pl.p), pl.n)) < 1e-5);
    all.forEach(p => inside.push(sub(p, mul(pl.n, dot(sub(p, pl.p), pl.n)))));
    const x = inside.map(p => dot(sub(p, pl.p), u)), y = inside.map(p => dot(sub(p, pl.p), v));
    const x0 = min(-3.6, ...x) - 0.7, x1 = max(3.6, ...x) + 0.7, y0 = min(pl.tilted ? -0.8 : -2.2, ...y) - 0.7, y1 = max(pl.tilted ? 3.6 : 2.2, ...y) + 0.7;
    const at = (s, t) => add(pl.p, add(mul(u, s), mul(v, t)));
    return { type: 'plate', name, pts: [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)], u, v, n: pl.n, step: pl.step, labelAt: pl.tilted ? at(x0 + 0.6, y1 - 0.5) : at(x0 + 0.7, y0 + 0.5) };
  });
  return { lines, planes };
}
