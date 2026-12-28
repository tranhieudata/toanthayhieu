// Lines that meet in one point (bisectors, altitudes, medians, perpendicular bisectors) and
// phrases that leave out what they refer to ("Oz là tia phân giác", "M là trung điểm").
import { rx, names, pairs } from './text.js';
import { add, sub, mul, dot, dist, unit, mean, meet, circumcenter, incenter } from './vec.js';
import { drawBisector, ensureSegment, placeAlong } from './lines.js';

const KIND = '(phan giac|cao|trung tuyen|trung truc)';
const VI = { 'phan giac': 'phân giác', cao: 'cao', 'trung tuyen': 'trung tuyến', 'trung truc': 'trung trực' };
const ANG = '(?:(?:goc|∠|dinh|tu)\\s*)*';
// What follows "đường phân giác": a triangle, pairs of points, or the vertices the lines come from.
const REST = `\\s*(?:trong\\s*)?((?:(?:cua|trong|cac|hai|ba|goc|∠|canh|doan|thang|ke|ha|ve|xuat phat|tu|dinh)\\s*)*(?:tam giac\\s*(?:{PPP})?|{PPP}{AND}${ANG}{PPP}(?:{AND}${ANG}{PPP})?|{PPL}|{PT}(?:{AND}${ANG}{PT}){1,2}))?`;
const MEET = '(?:(?:cung|deu)\\s*)*(?:cat nhau|giao nhau|dong quy|gap nhau)\\s*(?:tai|o)\\s*(?:(?:mot|diem)\\s*)*({PT})';

function readRest(f, text = '', count) {
  const pp = pairs(text), ppp = (text.match(rx('{PPP}')) || []).map(names), tri = /tam giac/.test(text) ? ppp[0] : null;
  const verts = tri || pp.length ? [] : ppp.length ? ppp.map(n => n[1]) : text.match(rx('{PT}')) || [];
  return { pp, verts, find: () => {
    const fits = q => q.length === 3 && f.has(...q) && verts.every(v => q.includes(v));
    const t = tri || [...f.polygons.map(q => q.names), ...f.solids.map(s => s.base || [])].find(fits);
    return t && f.has(...t) ? { t, from: verts.length ? verts : count === 2 ? t.slice(1) : t } : null;
  } };
}

/** One altitude, median or bisector, from its vertex to the opposite side (or through `reach`). */
function drawCevian(f, h, kind, v, t, reach) {
  const l = h.cevian(f, kind, v, t);
  if (!l) return;
  const o = f.p(v), u = unit(l.d);
  if (kind === 'phan giac') {
    l.side.forEach(q => f.marks.push({ type: 'angle', at: v, a: q, b: q, way: l.d, step: f.now }));
    if (reach) { f.seg(v, reach); return; }
  }
  const at = [0, dot(sub(l.to, o), u), ...(reach ? [dot(sub(f.p(reach), o), u)] : [])];
  const lo = Math.min(...at), hi = Math.max(...at);
  if (hi - lo > 1e-6) f.extra.push({ p: add(o, mul(u, lo)), q: add(o, mul(u, hi)), step: f.now });
  if (kind === 'cao') f.marks.push({ type: 'right', o: l.to, a: v, b: v, way: sub(f.p(l.side[1]), f.p(l.side[0])), step: f.now });
  if (kind === 'trung tuyen') l.side.forEach(q => f.marks.push({ type: 'tick', a: q, b: q, n: 1 + t.indexOf(v), q: l.to, step: f.now }));
}

export function collectConcurrent(f, on, h) {
  const g = f.given, flat = !f.is3D || f.abstract;
  const tail = m => g.slice(m.index + m[0].length);

  const concur = (n, kind, rest, count) => {
    const r = readRest(f, rest, count);
    return () => {
      if (f.has(n)) return true;
      if (r.pp.length > 1 && kind !== 'trung truc') return f.has(...r.pp.flat()) && h.intersect(f, r.pp[0].join(''), r.pp[1].join(''), [n]);
      if (r.pp.length > 1) {
        if (!flat || !f.has(...r.pp.flat())) return false;
        const [a, b] = r.pp.map(q => drawBisector(f, ...q)), x = meet(a.p, a.d, b.p, b.d);
        if (!x) return 'song song';
        f.step(`${n} là giao điểm các đường trung trực của ${r.pp.map(q => q.join('')).join(', ')}`); f.point(n, x); return true;
      }
      const found = r.find();
      if (!found) return false;
      const { t, from } = found, v = t.map(q => f.p(q)), o = circumcenter(...v);
      if (!o) return false;
      const x = kind === 'phan giac' ? incenter(...v) : kind === 'trung truc' ? o : kind === 'cao' ? sub(add(add(v[0], v[1]), v[2]), mul(o, 2)) : mean(v);
      const sides = [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]].slice(0, count === 2 ? 2 : 3);
      if (kind === 'trung truc' && flat) sides.forEach(q => drawBisector(f, ...q));
      f.step(`${n} là giao điểm ${from.length === 2 || sides.length === 2 ? 'hai' : 'ba'} đường ${VI[kind]} của tam giác ${t.join('')}`);
      f.point(n, x);
      if (kind !== 'trung truc') from.forEach(q => drawCevian(f, h, kind, q, t, n)); else if (!flat) t.forEach(q => f.seg(n, q, 'aux'));
      return true;
    };
  };
  const counted = text => /(?<![a-z])hai(?![a-z])/.test(text) ? 2 : 3;
  const several = (text, rest) => /(?<![a-z])(?:cac|hai|ba)(?![a-z])/.test(text) || (rest && !/tam giac/.test(rest) && readRest(f, rest).verts.length > 1);
  const LEAD = '((?:(?:cac|hai|ba|duong|tia)\\s*)+)';
  on(`({PT})\\s*(?:la|=)\\s*(?:diem\\s*)?giao\\s*(?:diem\\s*)?(?:cua\\s*)?${LEAD}${KIND}${REST}|giao\\s*diem\\s*({PT})\\s*(?:cua\\s*)?${LEAD}${KIND}${REST}`, m => {
    const [n, lead, kind, rest] = m[1] ? m.slice(1, 5) : m.slice(5, 9);
    return several(lead, rest) ? concur(n, kind, rest, counted(lead)) : null;
  });
  on(`giao\\s*diem\\s*(?:cua\\s*)?${LEAD}${KIND}${REST}\\s*(?:la|goi la)\\s*(?:diem\\s*)?({PT})`, m => several(m[1], m[3]) ? concur(m[4], m[2], m[3], counted(m[1])) : null);
  on(`((?:(?:cac|hai|ba|duong|tia)\\s*)*)${KIND}${REST}\\s*(?:(?:cua|trong)\\s*)?(?:tam giac\\s*(?:{PPP}|do|nay)?\\s*)?${MEET}`, m => {
    const r = readRest(f, m[3]);
    // "Các đường trung trực của AB và AC cắt nhau": two bisectors, not one bisector and the side AC.
    if (m[2] === 'trung truc' && r.pp.length > 1) return several(m[1]) || !/duong/.test(m[1]) ? concur(m[4], m[2], m[3], 3) : null;
    const wide = rx('{PPP}', '').test(m[3] || '') && r.verts.length > 1;
    return !(several(m[1]) || wide) || r.pp.length || (r.verts.length && !wide) ? null : concur(m[4], m[2], m[3], counted(m[1]));
  });

  // "Vẽ ba đường cao của tam giác ABC": all three, without a common point being named.
  if (flat) on(`(?:cac|ba)\\s*(?:duong\\s*|tia\\s*)${KIND}\\s*(?:(?:cua|trong|cac|canh|goc)\\s*)*tam giac(?:\\s*({PPP}))?`, m => {
    if (/giao\s*(?:diem\s*)?(?:cua\s*)?$/.test(g.slice(0, m.index)) || rx(`^\\s*(?:(?:do|nay|cung|deu)\\s*)*(?:cat|giao|dong quy|gap|la(?![a-z])|{PP})`, '').test(tail(m))) return null;
    return () => {
      const t = m[2] ? names(m[2]) : f.polygons.find(q => q.names.length === 3)?.names;
      if (!t || !f.has(...t)) return false;
      if (m[1] === 'trung truc') { t.forEach((q, i) => drawBisector(f, q, t[(i + 1) % 3])); return true; }
      f.step(`Vẽ ba đường ${VI[m[1]]} của tam giác ${t.join('')}`); t.forEach(q => drawCevian(f, h, m[1], q, t)); return true;
    };
  }, 2);

  /* Perpendicular bisectors */
  if (flat) {
    on('((?:(?:cac|hai|ba|duong)\\s*)*)trung truc\\s*(?:cua\\s*)?({PPL})', m => () => {
      const list = pairs(m[2]).slice(0, /cac|hai|ba/.test(m[1]) ? 9 : 1);
      if (list.length === 1) ensureSegment(f, ...list[0]);
      if (!f.has(...list.flat())) return false;
      list.forEach(q => drawBisector(f, ...q)); return true;
    });
    const put = (list, q) => () => {
      if (list.every(n => f.has(n))) return true;
      ensureSegment(f, ...q);
      if (!f.has(...q)) return false;
      const l = drawBisector(f, ...q), half = dist(f.p(q[0]), f.p(q[1])) / 2;
      f.step(`Lấy ${list.join(', ')} trên đường trung trực của ${q.join('')}`);
      // "MA = 5cm" fixes how far M is from the segment.
      list.filter(n => !f.has(n)).forEach((n, i) => { const w = f.len(q[0], n) ?? f.len(q[1], n); if (w > half + 1e-6) f.point(n, add(l.p, mul(l.d, Math.sqrt(w * w - half * half) * (i % 2 ? -1 : 1)))); });
      placeAlong(f, l, list); return true;
    };
    on('({PL})\\s*(?:(?:bat ky|bat ki|tuy y|nam|cung|deu|la|mot|diem)\\s*)*(?:thuoc|∈|tren)\\s*(?:duong\\s*)?trung truc\\s*(?:cua\\s*)?{SIDE}({PP})', m => put(m[1].match(rx('{PT}')), names(m[2])));
    on('(?:tren|thuoc)\\s*(?:duong\\s*)?trung truc\\s*(?:cua\\s*)?{SIDE}({PP})\\s*,?\\s*(?:ta\\s*)?(?:lay|chon|cho)\\s*(?:(?:mot|hai|ba|cac|diem)\\s*)*({PL})', m => put(m[2].match(rx('{PT}')), names(m[1])));
    on('(?:({PT})\\s*(?:(?:nam|la|mot|diem)\\s*)*(?:tren|thuoc|∈)|lay\\s*(?:diem\\s*)?({PT})\\s*(?:nam\\s*)?(?:tren|thuoc))\\s*(?:duong\\s*)?trung truc\\s*(?:do|nay|cua no|cua doan thang (?:do|nay))(?![a-z])|(?:tren|thuoc)\\s*(?:duong\\s*)?trung truc\\s*(?:do|nay)\\s*,?\\s*(?:lay|chon)\\s*(?:diem\\s*)?({PT})', m => {
      const q = [...g.slice(0, m.index).matchAll(rx('trung truc[^.;,\\n]{0,30}?({PP})'))].at(-1);
      return q ? put([m[1] || m[2] || m[3]], names(q[1])) : null;
    });
    // "Trung trực của AB và AC cắt BC lần lượt tại D và E": one line for each point.
    on('trung truc\\s*(?:cua\\s*)?{SIDE}({PP}){AND}(?:(?:duong\\s*)?trung truc\\s*(?:cua\\s*)?)?{SIDE}({PP})\\s*(?:(?:cat nhau|giao nhau)\\s*(?:tai|o)\\s*(?:diem\\s*)?{PT}\\s*)?(?:(?:va|,|lan luot|theo thu tu)\\s*)*cat\\s*{SIDE}({PP})\\s*(?:(?:lan luot|theo thu tu)\\s*)*(?:tai|o)\\s*(?:(?:hai|cac|diem)\\s*)*({PT}){AND}({PT})', m => () => {
      if (f.has(m[4], m[5])) return true;
      if (!f.has(...names(m[1] + m[2] + m[3]))) return false;
      for (const [i, q] of [m[1], m[2]].entries()) { const r = f.has(m[4 + i]) || h.intersect(f, `trung truc cua ${q}`, m[3], [m[4 + i]]); if (r !== true) return r; }
      return true;
    });
  }

  // "Kẻ AH ⊥ Oz tại H, cắt Oy tại B": the perpendicular itself goes on to meet Oy.
  on('({PP})\\s*(?:⊥|vuong goc)\\s*(?:(?:voi|xuong)\\s*)*{SIDE}{PP}\\s*(?:(?:tai|o)\\s*{PT}\\s*)?(?:(?:,|va)\\s*)*cat\\s*{SIDE}({PP})\\s*(?:tai|o)\\s*(?:diem\\s*)?({PT})', m => () => f.has(m[3]) || (f.has(...names(m[1])) && h.intersect(f, m[1], m[2], [m[3]])), 1);

  // "Kẻ AB ⊥ Oz tại H (B thuộc Oy)": AB runs through H, and B is where it meets Oy.
  on('({PP})\\s*(?:⊥|vuong goc)\\s*(?:(?:voi|xuong)\\s*)*{SIDE}({PP})\\s*(?:tai|o)\\s*({PT})\\s*[,(]?\\s*(?:voi\\s*)?({PT})\\s*(?:thuoc|∈|tren)\\s*{SIDE}({PP})', m => {
    const [a, b] = names(m[1]);
    if (![a, b].includes(m[4]) || [a, b].includes(m[3])) return null;
    const from = a === m[4] ? b : a;
    return () => {
      if (f.has(m[3], m[4])) return true;
      if (!f.has(from, ...names(m[2] + m[5]))) return false;
      const line = `qua ${from} vuong goc voi ${m[2]}`;
      for (const [x, n] of [[m[2], m[3]], [m[5], m[4]]]) { const r = f.has(n) || h.intersect(f, line, x, [n]); if (r !== true) return r; }
      return true;
    };
  });
  if (flat) on('(?:hai|cac)\\s*duong(?:\\s*thang)?\\s*(?:nay|do|tren|vua ve|vua ke)\\s*(?:cat|giao) nhau\\s*(?:tai|o)\\s*(?:diem\\s*)?({PT})', m => () => {
    const [a, b] = [...f.lines.values(), ...f.bisectors.values()].sort((x, y) => x.step - y.step).slice(-2), x = b && meet(a.p, a.d, b.p, b.d);
    if (f.has(m[1])) return true;
    if (!x) return false;
    f.step(`${m[1]} là giao điểm của hai đường thẳng vừa vẽ`); f.point(m[1], x); return true;
  }, 2);

  if (flat) {
    on("tia\\s*({P})([a-z]'?)\\s*(?:va|,)\\s*(?:tia\\s*)?({P})([a-z]'?)\\s*(?:(?:cung|la hai tia)\\s*)*(?:song song|//)", m => () => {
      if (f.has(m[2], m[4])) return true;
      if (!f.has(m[1], m[3])) return false;
      const a = f.p(m[1]), u = sub(f.p(m[3]), a), c = Math.cos(1.13), s = Math.sin(1.13), d = mul([u[0] * c - u[1] * s, u[0] * s + u[1] * c, 0], 0.8);
      const apart = /(?:doi nhau|khac nhau|khac phia|hai nua mat phang)/.test(g.slice(0, m.index).split(/[.\n]/).pop());
      f.step(`Vẽ tia ${m[1]}${m[2]} // ${m[3]}${m[4]}`);
      [[m[1], m[2], 1], [m[3], m[4], apart ? -1 : 1]].forEach(([o, r, k]) => { if (!f.has(r)) f.point(r, add(f.p(o), mul(d, k)), { ray: true }); f.seg(o, r); });
      return true;
    });
    // Two segments crossing before any other point is known.
    on('({PP})\\s*(?:va|,)\\s*{SIDE}({PP})\\s*(?:cat nhau|giao nhau)\\s*(?:tai|o)\\s*(?:(trung diem)\\s*)?(?:diem\\s*)?({PT})', m => {
      const [a, b] = names(m[1]), [c, d] = names(m[2]), o = m[4];
      if (/duong tron/.test(g) || /trung truc|phan giac/.test(g.slice(0, m.index).split(/[.,;\n]/).pop())) return null;
      return () => {
        if (f.has(o)) return true;
        if (f.has(a, b, c, d)) return h.intersect(f, m[1], m[2], [o]);
        const own = [...f.points.keys()].filter(n => ![a, b].includes(n));
        if (own.length || (f.points.size && !f.has(a, b)) || new Set([a, b, c, d]).size < 4) return false;
        if (!f.has(a, b)) { f.step(`Vẽ đoạn thẳng ${a}${b}`); f.point(a, [0, 0, 0]); f.point(b, [f.len(a, b) ?? 6, 0, 0]); f.seg(a, b); }
        const mid = m[3] || /trung diem (?:cua )?(?:moi|hai) d/.test(g), x = add(f.p(a), mul(sub(f.p(b), f.p(a)), mid ? 0.5 : f.len(o, a) ? f.len(o, a) / dist(f.p(a), f.p(b)) : 0.45)), w = f.len(c, d) ?? 4.6;
        const oc = f.len(o, c) ?? (mid ? w / 2 : w * 0.45), od = f.len(o, d) ?? w - oc, u = [Math.cos(1.05), Math.sin(1.05), 0];
        f.step(`Vẽ đoạn thẳng ${c}${d} cắt ${a}${b} tại ${o}`); f.point(o, x); f.point(c, add(x, mul(u, oc))); f.point(d, sub(x, mul(u, od > 0 ? od : w / 2))); f.seg(c, d);
        if (mid) { f.tick(a, o); f.tick(o, b); f.tick(c, o, 2); f.tick(o, d, 2); }
        return true;
      };
    });
    on('cung(?: tron)?\\s*tam\\s*({PT})\\s*(?:va|,)\\s*(?:(?:hai|cac)\\s*)?(?:cung(?: tron)?\\s*)?(?:tam\\s*)?({PT})[^.;\\n]{0,60}?cat nhau\\s*(?:tai|o)\\s*(?:(?:hai|cac|diem)\\s*)*({PT})(?:\\s*(?:va|,)\\s*({PT}))?', m => () => {
      if (!f.has(m[1], m[2])) return false;
      const a = f.p(m[1]), b = f.p(m[2]), w = dist(a, b), r = f.len(m[1], m[3]) ?? w * 0.68, y = Math.sqrt(Math.max(0, r * r - w * w / 4)), u = unit(sub(b, a)), up = [-u[1], u[0], 0];
      if (!y) return 'hai cung không cắt nhau';
      f.step(`Vẽ hai cung tròn tâm ${m[1]}, ${m[2]} cùng bán kính, cắt nhau tại ${[m[3], m[4]].filter(Boolean).join(', ')}`);
      [a, b].forEach(c => f.circles.push({ c, r, step: f.now }));
      [m[3], m[4]].forEach((n, i) => { if (n && !f.has(n)) f.point(n, add(mean([a, b]), mul(up, i ? -y : y))); }); return true;
    });
  }

  // "AB có M là trung điểm": the segment is the one named just before.
  on('({PT})\\s*la\\s*trung diem(?![a-z])', m => {
    if (rx('^\\s*(?:cua|cac|canh|doan|chung|{PP})', '').test(tail(m))) return null;
    const q = pairs(g.slice(0, m.index).split(/[.\n]/).pop()).at(-1) || pairs(g.slice(0, m.index)).at(-1);
    return q ? () => {
      if (f.has(m[1])) return true;
      ensureSegment(f, ...q);
      if (!f.has(...q)) return false;
      f.step(`${m[1]} là trung điểm của ${q.join('')}`); f.point(m[1], mean(q.map(n => f.p(n)))); f.seg(...q); f.tick(q[0], m[1]); f.tick(m[1], q[1]); return true;
    } : null;
  });

  // "Cho góc xOy, Oz là tia phân giác": the angle is the one already drawn at O.
  const ray = (o, z, m) => {
    if (rx("^\\s*(?:(?:trong|cua)\\s*)*(?:goc|∠)\\s*(?:[a-z]'?{P}[a-z]|{PPP})", '').test(tail(m))) return null;
    return () => {
      if (f.has(z)) return true;
      if (!f.has(o)) return false;
      const O = f.p(o), sides = f.segments.filter(s => s.a === o || s.b === o).map(s => s.a === o ? s.b : s.a).filter(q => f.points.get(q)?.ray).slice(0, 2);
      const c = sides.length < 2 && h.cevian(f, 'phan giac', o), [x, y] = sides.length === 2 ? sides : c ? c.side : [];
      if (!y) return false;
      const d = add(unit(sub(f.p(x), O)), unit(sub(f.p(y), O)));
      if (Math.hypot(...d) < 1e-6) return false;
      f.step(`Vẽ tia phân giác ${o}${z} của góc ${x}${o}${y}`);
      f.point(z, add(O, mul(unit(d), Math.max(dist(O, f.p(x)), dist(O, f.p(y))) * 0.95)), { ray: true }); f.seg(o, z);
      [x, y].forEach(r => f.marks.push({ type: 'angle', at: o, a: r, b: z, step: f.now })); return true;
    };
  };
  const RAY = "(?<![A-Za-z'])({P})([a-z]'?)(?![A-Za-z'])";
  on(`${RAY}\\s*la\\s*(?:(?:mot|duong|tia)\\s*)*phan giac(?![a-z])`, m => ray(m[1], m[2], m), 1);
  on(`phan giac\\s*(?:trong\\s*)?${RAY}`, m => ray(m[1], m[2], m), 1);
}
