import { rx, names, pairs, normalize, makeValue, declareNames } from './text.js';
import { collectConcurrent } from './concur.js';
import { buildPlanes, collectLines, defineLine, drawBisector, finishLines, freeLine, lineNames, refOf, show } from './lines.js';
import { add, sub, mul, dot, cross, norm, dist, unit, lerp, mean, rad, foot, footT, meet, circumcenter, incenter, circumsphere } from './vec.js';

const key = (a, b) => a < b ? `${a}|${b}` : `${b}|${a}`;
const Z = [0, 0, 1];
const { sin, cos, tan, sqrt, PI, acos, asin, abs, min, max } = Math;
const deg = r => r * 180 / PI;

class Figure {
  constructor(input) {
    Object.assign(this, normalize(input));
    this.value = makeValue(this.given);
    this.points = new Map(); this.segments = []; this.polygons = []; this.circles = []; this.solids = [];
    this.sections = []; this.marks = []; this.labels = []; this.steps = []; this.warnings = [];
    this.L = new Map(); this.relations = []; this.angles = new Map(); this.angleLabels = [];
    this.lines = new Map(); this.planes = new Map(); this.lineList = []; this.planeList = []; this.abstract = false;
    this.statements = []; this.consumed = []; this.is3D = false;
  }
  p(n) { return this.points.get(n)?.p; }
  has(...list) { return list.every(n => this.points.has(n)); }
  step(text) { this.steps.push(text); return this.steps.length; }
  get now() { return Math.max(1, this.steps.length); }
  point(n, p, extra) { if (!this.has(n)) this.points.set(n, { p, step: this.now, ...extra }); return this.points.get(n); }
  seg(a, b, style = 'main') {
    if (a === b || !this.has(a, b)) return;
    const old = this.segments.find(s => key(s.a, s.b) === key(a, b));
    if (old) { if (style === 'main') old.style = 'main'; return; }
    this.segments.push({ a, b, style, step: this.now });
  }
  poly(list, fill = true) {
    list.forEach((n, i) => this.seg(n, list[(i + 1) % list.length]));
    if (!this.polygons.some(q => q.names.length === list.length && list.every(n => q.names.includes(n)))) this.polygons.push({ names: list, fill, step: this.now });
  }
  right(at, a, b) { this.marks.push({ type: 'right', at, a, b, step: this.now }); }
  tick(a, b, n = 1) { this.marks.push({ type: 'tick', a, b, n, step: this.now }); }
  setLen(a, b, v) { this.L.set(key(a, b), v); return v; }
  len(a, b, fallback) {
    for (let pass = 0; pass < 6; pass++) {
      if (this.L.has(key(a, b))) return this.L.get(key(a, b));
      let changed = false;
      for (const r of this.relations) {
        const l = this.L.get(key(...r.a)), s = this.L.get(key(...r.b));
        if (l === undefined && s !== undefined) { this.setLen(...r.a, s * r.k); changed = true; }
        else if (l !== undefined && s === undefined) { this.setLen(...r.b, l / r.k); changed = true; }
      }
      if (!changed) break;
    }
    return fallback === undefined ? undefined : this.setLen(a, b, fallback);
  }
  /** Ratio |ab| / |cd| when the text states it. */
  ratio(a, b, c, d) {
    const x = this.len(a, b), y = this.len(c, d);
    if (x && y) return x / y;
    for (const r of this.relations) {
      if (key(...r.a) === key(a, b) && key(...r.b) === key(c, d)) return r.k;
      if (key(...r.a) === key(c, d) && key(...r.b) === key(a, b)) return 1 / r.k;
    }
    return undefined;
  }
  param(source) {
    const m = this.given.match(rx(`(?<![a-z])(?:${source})\\s*(?:cua\\s[a-z ]{0,30})?(?:deu\\s*)?(?:cung\\s*)?(?:=|bang|la|dai)?\\s*(?:[hRrl]\\s*=\\s*)?({V})(?!\\s*(?:{P}|°|do(?![a-z])|\\d))`, ''));
    const v = m && this.value(m[1]);
    return v > 0 ? { v, text: m[1].trim() } : null;
  }
  angle(a, at, b) { return this.angles.get(`${at}:${key(a, b)}`) ?? this.angles.get(at); }
  warn(text) { if (!this.warnings.includes(text)) this.warnings.push(text); }
}

function readMeasures(f) {
  const unitRx = '(?:\\s*(?:cm|dm|mm|m)(?![a-z]))?';
  const K = '(?:\\d+(?:[.,]\\d+)?(?:/\\d+)?|√\\d+)(?: ?\\.(?=[A-Z])| ?)';
  const term = `(?:(?:${K})?{PP}|{V}(?![\\dA-Z]|\\s*(?:°|do(?![a-z])|{P}{P}(?!\\s*=)))${unitRx})`;
  for (const m of f.given.matchAll(rx(`(?:${K})?{PP}(?:{EQ}(?:do dai\\s*)?${term})+`))) {
    let known = null;
    const list = [];
    for (const part of m[0].split(rx('{EQ}(?:do dai\\s*)?'))) {
      const pair = part.match(rx('{PP}', ''));
      if (pair) {
        const k = part.slice(0, pair.index).replace(/\s*\.?\s*$/, '').trim(), frac = k.match(/^(\d+)\/(\d+)$/);
        const c = !k ? 1 : frac ? frac[1] / frac[2] : f.value(k);
        if (c > 0) list.push({ pair: names(pair[0]), k: c });
      } else known = { v: f.value(part.replace(rx(`${unitRx}\\s*$`, ''), '')), text: part.trim() };
    }
    if (known?.v > 0) for (const { pair, k } of list) {
      f.setLen(...pair, known.v / k);
      if (k === 1) f.labels.push({ a: pair[0], b: pair[1], text: known.text });
    }
    else for (const x of list.slice(1)) f.relations.push({ a: list[0].pair, b: x.pair, k: x.k / list[0].k });
  }
  for (const m of f.given.matchAll(rx('({PP})\\s*/\\s*({PP})\\s*=\\s*({V})'))) f.relations.push({ a: names(m[1]), b: names(m[2]), k: f.value(m[3]) });
  for (const m of f.given.matchAll(rx('(?:goc|∠)\\s*({PPP}|[a-z]\'?{P}[a-z]\'?|{PT}){EQ}(\\d+(?:[.,]\\d+)?)\\s*(?:°|do)?'))) {
    const n = m[1].match(/[A-Z](?:'+|\d)?|[a-z]'?/g), v = Number(m[2].replace(',', '.'));
    if (!(v > 0 && v < 180)) continue;
    if (n.length === 1) f.angles.set(n[0], v);
    else { f.angles.set(`${n[1]}:${key(n[0], n[2])}`, v); }
    f.angleLabels.push({ n, v });
  }
}

/** Fills in the three sides of a triangle from whatever is known, then picks gentle defaults. */
function solveTriangle(f, [A, B, C], shape) {
  const V = [A, B, C], opp = [[B, C], [C, A], [A, B]];
  const kind = shape?.kind || '';
  const at = max(0, V.indexOf(shape?.at?.[0] ?? A));
  // "AB = AC" makes the triangle isosceles even when neither length is given.
  const linked = (i, j) => f.relations.some(r => (key(...r.a) === key(...opp[i]) && key(...r.b) === key(...opp[j])) || (key(...r.b) === key(...opp[i]) && key(...r.a) === key(...opp[j])));
  const equalAt = [0, 1, 2].find(i => f.ratio(...opp[(i + 1) % 3], ...opp[(i + 2) % 3]) === 1);
  const iso = /can/.test(kind) ? at : equalAt !== undefined && !/deu/.test(kind) ? equalAt : -1;
  const run = useLengths => {
    const s = [0, 1, 2].map(i => useLengths ? f.len(...opp[i]) : undefined), g = [undefined, undefined, undefined];
    if (/deu/.test(kind)) g.fill(60);
    else {
      V.forEach((n, i) => { const v = f.angle(V[(i + 1) % 3], n, V[(i + 2) % 3]); if (v) g[i] = v; });
      if (/vuong/.test(kind)) g[at] = 90;
      if (/vuong can/.test(kind)) { g[(at + 1) % 3] = 45; g[(at + 2) % 3] = 45; }
    }
    const gt = V.some((n, i) => i === 0 && f.greater.some(([x, y]) => key(...x) === key(A, B) && key(...y) === key(A, C)));
    const guess = /tu/.test(kind) ? [0, 1, 2].map(i => i === at ? 112 : 40) : /vuong/.test(kind) ? [0, 1, 2].map(i => i === (at + 1) % 3 ? 55 : 35) : gt ? [70, 47, 63] : [70, 63, 47];
    const sync = i => { if (useLengths) f.setLen(...opp[i], s[i]); };
    for (let guard = 0; guard < 40 && s.some(x => !x); guard++) {
      let moved = false;
      const side = (i, v) => { if (!s[i] && v > 0) { s[i] = v; sync(i); moved = true; } };
      const ang = (i, v) => { if (!g[i] && v > 0 && v < 180) { g[i] = v; moved = true; } };
      if (useLengths) for (let i = 0; i < 3; i++) if (!s[i]) side(i, f.len(...opp[i]));
      for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3, k = (i + 2) % 3;
        if (g[i] && g[j]) ang(k, 180 - g[i] - g[j]);
        if (iso === i) { if (s[j]) side(k, s[j]); if (s[k]) side(j, s[k]); if (g[j]) ang(k, g[j]); if (g[k]) ang(j, g[k]); if (g[i]) { ang(j, (180 - g[i]) / 2); ang(k, (180 - g[i]) / 2); } }
        if (s[j] && s[k] && g[i]) side(i, sqrt(s[j] ** 2 + s[k] ** 2 - 2 * s[j] * s[k] * cos(rad(g[i]))));
        if (g[i] && s[i]) for (const o of [j, k]) {
          if (g[o]) side(o, s[i] * sin(rad(g[o])) / sin(rad(g[i])));
          else if (s[o] && s[o] * sin(rad(g[i])) <= s[i] * 1.0000001) ang(o, deg(asin(min(1, s[o] * sin(rad(g[i])) / s[i]))));
        }
      }
      if (moved) continue;
      const known = s.filter(Boolean).length;
      const tied = [2, 1, 0].find(i => linked(i, (i + 1) % 3) || linked(i, (i + 2) % 3));
      if (!known && tied !== undefined && useLengths) side(tied, 4);
      else if (!known) side(iso >= 0 ? (iso + 1) % 3 : /vuong/.test(kind) ? (at + 2) % 3 : 0, iso >= 0 || !/vuong/.test(kind) ? 5 : 4);
      else if (known === 2 && !g.some(Boolean)) ang(s.findIndex(x => !x), 68);
      else { const i = iso >= 0 && !g[iso] ? iso : g.findIndex(x => !x); const rest = 180 - g.reduce((a, b) => a + (b || 0), 0);
        // Beside a wide angle the usual guess would leave a sliver.
        ang(i, iso >= 0 ? 50 : guess[i] > rest - 25 ? rest * 0.57 : guess[i]); if (!moved) break; }
    }
    return s;
  };
  let s = run(true);
  if (s.some(x => !(x > 0)) || max(...s) * 2 >= (s[0] + s[1] + s[2]) * 0.9999) {
    f.warn(`Số đo của tam giác ${V.join('')} không tạo thành tam giác, hình được vẽ theo tỉ lệ minh họa.`);
    s = run(false);
  }
  // Put the apex above a horizontal base.
  const top = iso >= 0 ? iso : 0, l = (top + 1) % 3, r = (top + 2) % 3;
  const base = s[top], left = s[r], x = (base ** 2 + left ** 2 - s[l] ** 2) / (2 * base);
  const out = [];
  out[l] = [0, 0, 0]; out[r] = [base, 0, 0]; out[top] = [x, sqrt(max(0, left ** 2 - x ** 2)), 0];
  return out;
}

function solveQuad(f, n, shape) {
  const [A, B, C, D] = n, kind = shape?.kind || 'tu giac';
  const side = f.param('canh day') || f.param('canh');
  if (/vuong/.test(kind) && !/thang/.test(kind)) {
    const d = f.len(A, C) ?? f.len(B, D);
    const a = f.len(A, B) ?? f.len(B, C) ?? f.len(C, D) ?? f.len(D, A) ?? (d ? d / Math.SQRT2 : side?.v ?? 4);
    n.forEach((q, i) => f.setLen(q, n[(i + 1) % 4], a));
    return [[0, a, 0], [a, a, 0], [a, 0, 0], [0, 0, 0]];
  }
  // "AB = 2BC" without any length: fix one side so that the other follows.
  if (/chu nhat|binh hanh/.test(kind) && ![[A, B], [B, C], [C, D], [D, A]].some(q => f.len(...q))) {
    const k = [[A, B], [C, D]].flatMap(p => [[B, C], [A, D]].map(q => f.ratio(...p, ...q))).find(Boolean);
    if (k) { const long = 6; f.setLen(A, B, k > 1 ? long : long * k); f.setLen(B, C, k > 1 ? long / k : long); }
  }
  if (/chu nhat/.test(kind)) {
    let w = f.len(A, B) ?? f.len(C, D) ?? f.param('chieu dai')?.v, h = f.len(B, C) ?? f.len(A, D) ?? f.param('chieu rong')?.v;
    const d = f.len(A, C) ?? f.len(B, D);
    if (!w && d) w = h ? sqrt(max(0.01, d * d - h * h)) : d * 0.85;
    if (!h && d) h = sqrt(max(0.01, d * d - w * w));
    w ??= h ? h * 1.55 : 6; h ??= w / 1.55;
    f.setLen(A, B, w); f.setLen(B, C, h); f.setLen(C, D, w); f.setLen(A, D, h);
    return [[0, h, 0], [w, h, 0], [w, 0, 0], [0, 0, 0]];
  }
  if (/thoi|binh hanh/.test(kind)) {
    const rhomb = /thoi/.test(kind);
    let w = f.len(A, B) ?? f.len(C, D), h = f.len(A, D) ?? f.len(B, C);
    if (rhomb) { w = h = w ?? h ?? side?.v; }
    let angD = f.angle(A, D, C) ?? f.angle(A, B, C);
    const angA = f.angle(D, A, B) ?? f.angle(B, C, D);
    if (!angD && angA) angD = 180 - angA;
    const ac = f.len(A, C), bd = f.len(B, D);
    if (rhomb && ac && bd) { w = h = sqrt(ac * ac + bd * bd) / 2; angD = deg(2 * Math.atan2(ac, bd)); }
    else if (rhomb && w && (ac || bd)) angD = ac ? deg(2 * asin(min(0.99, ac / 2 / w))) : 180 - deg(2 * asin(min(0.99, bd / 2 / w)));
    w ??= h ? h * 1.6 : rhomb ? 4 : 6; h ??= rhomb ? w : w / 1.6; angD ??= 62;
    n.forEach((q, i) => f.setLen(q, n[(i + 1) % 4], i % 2 ? h : w));
    const x = h * cos(rad(angD)), y = h * sin(rad(angD));
    return [[x, y, 0], [x + w, y, 0], [w, 0, 0], [0, 0, 0]];
  }
  if (/thang/.test(kind)) {
    const at = shape.at || [];
    let adjacent = null;
    const isPair = (p, a, b) => key(...p) === key(a, b);
    for (const m of f.given.matchAll(rx('({PP})\\s*(?://|song song(?: voi)?)\\s*({PP})|day (?:lon |nho )?({PP})'))) for (const g of [m[1], m[3]]) if (g && !adjacent) {
      const p = names(g);
      if (isPair(p, A, D) || isPair(p, B, C)) adjacent = true; else if (isPair(p, A, B) || isPair(p, C, D)) adjacent = false;
    }
    if (at.length === 2) adjacent = isPair(at, A, B) || isPair(at, C, D);
    const o = adjacent ? [1, 2, 3, 0] : [0, 1, 2, 3], [p, q, r, s] = o.map(i => n[i]);
    let top = f.len(p, q), bottom = f.len(r, s);
    if (!top && !bottom) { bottom = f.setLen(r, s, 7); top = f.len(p, q); }
    top = f.len(p, q, top ?? bottom * 0.52); bottom = f.len(r, s, bottom ?? top * 1.8);
    const gap = bottom - top;
    let h, x;
    if (/vuong/.test(kind) || at.length) {
      const rightLeg = at.length ? (at.includes(q) || at.includes(r)) && !at.includes(p) && !at.includes(s) : false;
      h = rightLeg ? f.len(q, r) : f.len(p, s);
      const other = rightLeg ? f.len(p, s) : f.len(q, r);
      h ??= other && other > abs(gap) ? sqrt(other ** 2 - gap ** 2) : max(top, bottom) * 0.6; x = rightLeg ? gap : 0;
    } else {
      const leg = f.len(p, s) ?? f.len(q, r);
      x = gap * (/can/.test(kind) ? 0.5 : 0.32);
      h = leg && leg > abs(x) ? sqrt(leg ** 2 - x ** 2) : f.param('chieu cao|duong cao')?.v ?? max(top, bottom) * 0.55;
    }
    const sol = [[x, h, 0], [x + top, h, 0], [bottom, 0, 0], [0, 0, 0]], out = [];
    o.forEach((i, j) => { out[i] = sol[j]; });
    return out;
  }
  const four = n.map((q, i) => f.len(q, n[(i + 1) % 4]));
  if (kind === 'tu giac' && four.every(Boolean)) {
    const [ab, bc, cd, da] = four, lo = max(abs(ab - bc), abs(cd - da)), hi = min(ab + bc, cd + da);
    if (lo < hi) {
      const ac = f.len(A, C) ?? lo + (hi - lo) * 0.62, a = [(da * da + cd * cd - ac * ac) / (2 * cd), 0, 0]; a[1] = sqrt(max(0, da * da - a[0] ** 2));
      const c = [cd, 0, 0], u = unit(sub(c, a)), t = (ab * ab + ac * ac - bc * bc) / (2 * ac);
      return [a, add(add(a, mul(u, t)), mul(cross(Z, u), sqrt(max(0, ab * ab - t * t)))), c, [0, 0, 0]];
    }
    f.warn('Bốn cạnh đã cho không tạo thành tứ giác.');
  }
  if (/noi tiep/.test(kind)) return [107, 15, -35, 205].map(a => [3 * cos(rad(a)), 3 * sin(rad(a)), 0]);
  return [[0.9, 4.2, 0], [4.4, 2.8, 0], [6.6, 0, 0], [0, 0, 0]];
}

const regular = (n, side) => { const r = side / 2 / sin(PI / n); return Array.from({ length: n }, (_, i) => { const a = PI / 2 + PI / n - i * 2 * PI / n; return [r * cos(a), r * sin(a), 0]; }); };

function solveBase(f, n, shape, side) {
  if (/deu/.test(shape?.kind || '') || n.length > 4) return regular(n.length, f.len(n[0], n[1]) ?? f.len(n[1], n[2]) ?? side?.v ?? 4);
  if (n.length === 3) {
    if (/vuong can/.test(shape?.kind || '') && side && !n.some((q, i) => f.len(q, n[(i + 1) % 3]))) { const o = n.filter(q => q !== (shape.at?.[0] ?? n[0])); f.setLen(shape.at?.[0] ?? n[0], o[0], side.v); }
    return solveTriangle(f, n, shape);
  }
  return solveQuad(f, n, shape);
}

const polygonName = n => ['', '', '', 'tam giác', 'tứ giác', 'ngũ giác', 'lục giác'][n] || 'đa giác';
const KIND_VI = { deu: 'đều', vuong: 'vuông', can: 'cân', 'vuong can': 'vuông cân', nhon: 'nhọn', tu: 'tù' };
const QUAD_VI = { 'hinh vuong': 'hình vuông', 'hinh chu nhat': 'hình chữ nhật', 'hinh thoi': 'hình thoi', 'hinh binh hanh': 'hình bình hành', 'hinh thang': 'hình thang', 'hinh thang vuong': 'hình thang vuông', 'hinh thang can': 'hình thang cân', 'tu giac': 'tứ giác' };

/** Sides of a triangle that follow from its altitude: AB² = AH² + BH², and AB² = BH·BC for a right angle. */
function deriveFromAltitude(f, shapes) {
  for (const { names: n, kind, at } of shapes) {
    if (n?.length !== 3) continue;
    for (const m of f.given.matchAll(rx('duong cao\\s*({PP})|({PP})\\s*(?:la\\s*duong cao|⊥|vuong goc)'))) {
      const [x, h] = names(m[1] || m[2]), o = n.filter(q => q !== x);
      if (!n.includes(x) || n.includes(h) || o.length !== 2) continue;
      const right = (/vuong/.test(kind) && (at?.[0] ?? n[0]) === x) || f.angle(o[0], x, o[1]) === 90 || f.angles.get(x) === 90;
      const L = (a, b) => f.len(a, b), put = (a, b, v) => { if (v > 0 && !L(a, b)) f.setLen(a, b, v); };
      const [b, c] = o;
      for (let i = 0; i < 6; i++) {
        const BH = L(b, h), CH = L(c, h), AH = L(x, h), BC = L(b, c);
        if (BH && CH) put(b, c, BH + CH);
        if (BC && BH) put(c, h, BC - BH); if (BC && CH) put(b, h, BC - CH);
        for (const [y, yh, zh] of [[b, BH, CH], [c, CH, BH]]) {
          const s = L(x, y);
          if (AH && yh) put(x, y, sqrt(AH * AH + yh * yh));
          if (s && AH) put(y, h, sqrt(s * s - AH * AH)); if (s && yh) put(x, h, sqrt(s * s - yh * yh));
          if (right && BC && yh) put(x, y, sqrt(BC * yh));
          if (right && AH && yh && !zh) put(y === b ? c : b, h, AH * AH / yh);
        }
      }
    }
  }
}

function readShapes(f) {
  const shapes = [], g = f.given;
  const tri = rx('tam giac\\s*(?:(vuong can|deu|nhon|tu|can|vuong)(?![a-z]))?\\s*({PPP})?\\s*(?:(?:la|co)\\s+)?(?:tam giac\\s*)?(?:(vuong can|deu|nhon|tu|can|vuong(?! goc))(?![a-z]))?\\s*(?:(?:tai|o)\\s*(?:dinh\\s*)?({PT}))?');
  const quad = rx("(hinh vuong|hinh chu nhat|hinh thoi|hinh binh hanh|hinh thang vuong|hinh thang can(?![a-z])|hinh thang|tu giac)\\s*(?:loi\\s*)?((?<![A-Z'·]){P}{P}{P}{P}(?![A-Z'·]))?\\s*(?:la\\s+)?(?:(hinh vuong|hinh chu nhat|hinh thoi|hinh binh hanh|hinh thang(?: vuong| can)?|vuong(?! goc)|can|noi tiep|deu)(?![a-z]))?\\s*(?:(?:tai|o)\\s*({PT})(?:\\s*(?:va|,)\\s*({PT}))?)?");
  const many = rx("(ngu giac|luc giac)\\s*(?:deu)?\\s*((?<![A-Z'·]){P}{5,6}(?![A-Z'·]))?");
  const push = (m, type, n, kind, at) => {
    // "các tam giác đều ABD, ACE" or "tam giác ABC và DEF": the same description covers each name.
    if (n) { let rest = m.index + m[0].length, more; const next = rx(`^\\s*(,|va|=)\\s*((?<![A-Z'·]){P}{${type}})(?![A-Z'·])`, ''); while ((more = g.slice(rest).match(next))) { const other = names(more[2]); shapes.push({ type, names: other, kind, at: at && other.includes(at[0]) ? at : null, index: rest, end: rest + more[0].length }); if (more[1] === '=') n.forEach((x, i) => f.relations.push({ a: [other[i], other[(i + 1) % type]], b: [x, n[(i + 1) % type]], k: 1 })); rest += more[0].length; } }
    const before = g.slice(max(0, m.index - 40), m.index);
    const day = before.match(/day\s*(?:\(?([A-Z'\d]+)\)?)?\s*(?:cua (?:no|hinh chop)\s*)?(?:la|:)?\s*(?:mot\s*)?$/);
    const own = before.match(rx("(?<![A-Z'·])\\(?({P}{3,6})\\)?\\s*la\\s*(?:mot\\s*)?$", ''));
    shapes.push({ type, names: n ?? (day?.[1] ? names(day[1]) : own ? names(own[1]) : null), kind, at, base: Boolean(day), index: m.index, end: m.index + m[0].length });
  };
  for (const m of g.matchAll(tri)) push(m, 3, m[2] ? names(m[2]) : null, m[1] || m[3] || '', m[4] ? names(m[4]) : null);
  for (const m of g.matchAll(quad)) {
    const kind = m[3] ? (/^hinh/.test(m[3]) ? m[3] : m[3] === 'deu' ? 'hinh vuong' : m[1].includes(m[3]) ? m[1] : `${m[1]} ${m[3]}`) : m[1];
    push(m, 4, m[2] ? names(m[2]) : null, kind, m[4] ? names(m[4] + (m[5] || '')) : null);
  }
  for (const m of g.matchAll(many)) push(m, m[1] === 'ngu giac' ? 5 : 6, m[2] ? names(m[2]) : null, 'deu', null);
  return shapes.sort((a, b) => a.index - b.index);
}

const findShape = (shapes, n) => {
  const same = s => s.names?.length === n.length && n.every(x => s.names.includes(x));
  return shapes.find(s => same(s) && s.kind && s.kind !== 'tu giac') || shapes.find(s => s.base && !s.names && s.type === n.length) || shapes.find(same);
};

function buildSolids(f, shapes) {
  const g = f.given;
  const add3D = () => { f.is3D = true; };
  const kindWords = "((?:\\s*(?:tam giac|tu giac|ngu giac|luc giac|deu|dung|xien|chu nhat|cut))*)";
  // NB: prisms first so that "lăng trụ" is never read as "hình trụ".
  const box = g.match(rx(`(lang tru|hinh hop|khoi hop|(?:hinh|khoi) lap phuong)${kindWords}\\s*({P}{3,6}·{P}{3,6}|{P}{8}|{P}{6})?`, ''));
  const pyr = g.match(rx(`(hinh chop|khoi chop|chop|tu dien)${kindWords}\\s*({P}{3,6}·{P}{3,6}|{P}·{P}{3,6}|{P}{4,7})?`, ''));
  if (box) {
    add3D();
    const words = box[2] || '', cube = /lap phuong/.test(box[1]), hop = cube || /hop/.test(box[1]);
    const count = hop || /tu giac/.test(words) ? 4 : /ngu giac/.test(words) ? 5 : /luc giac/.test(words) ? 6 : 3;
    let base, top;
    if (box[3]) { const parts = box[3].split('·').map(names); [base, top] = parts.length === 2 ? parts : [parts[0].slice(0, parts[0].length / 2), parts[0].slice(parts[0].length / 2)]; }
    if (!base || base.length !== top.length) { base = [...'ABCDEF'].slice(0, count); top = base.map(x => `${x}'`); }
    const shape = cube ? { kind: 'hinh vuong' } : /chu nhat/.test(words) ? { kind: 'hinh chu nhat' } : /deu/.test(words) ? { kind: base.length === 4 ? 'hinh vuong' : 'deu' } : findShape(shapes, base) || (hop ? { kind: 'hinh binh hanh' } : null);
    f.step(`Dựng đáy ${base.join('')} và các mặt bên`);
    const side = f.param('canh day') || f.param('canh');
    const b = solveBase(f, base, shape, side);
    const size = mean(base.map((_, i) => [dist(b[i], b[(i + 1) % b.length]), 0, 0]))[0];
    const edge = f.len(base[0], top[0]) ?? base.map((q, i) => f.len(q, top[i])).find(Boolean) ?? f.param('canh ben')?.v;
    const height = f.param('chieu cao')?.v;
    const upright = cube || /dung|deu|chu nhat/.test(words) || rx(`{P}{P}\\s*(?:⊥|vuong goc)[^.]*(?:day|\\()`, '').test(g);
    const all = f.param('tat ca (?:cac )?canh');
    const h = cube ? size : height ?? edge ?? all?.v ?? size * (hop ? 0.8 : 1.35);
    let shift = [0, 0, h];
    const proj = g.match(rx(`hinh chieu[^.]*?cua\\s*(?:diem\\s*|dinh\\s*)?(${top.join('|')})(?![A-Z'])[^.]*`, ''));
    base.forEach((q, i) => f.point(q, b[i]));
    if (proj) {
      const target = projectionTarget(f, proj[0], base);
      const from = b[top.indexOf(proj[1])], flat = sub(target.p, from), l = norm(flat);
      shift = add(flat, [0, 0, height ?? (edge && edge > l ? sqrt(edge * edge - l * l) : size * 1.2)]);
      if (target.name) f.point(target.name, target.p);
    } else if (!upright) { const e = edge ?? h * 1.1; shift = [size * 0.32, size * 0.12, 0]; shift[2] = height ?? sqrt(max(0.2, e * e - dot(shift, shift))); }
    top.forEach((q, i) => f.point(q, add(b[i], shift)));
    const n = base.length;
    f.solids.push({ type: 'poly', base, faces: [base, top, ...base.map((q, i) => [q, base[(i + 1) % n], top[(i + 1) % n], top[i]])], step: f.now });
    base.forEach((q, i) => { f.seg(q, base[(i + 1) % n]); f.seg(top[i], top[(i + 1) % n]); f.seg(q, top[i]); });
    if (proj) { const nm = proj[1], t = projectionTarget(f, proj[0], base); if (t.name && f.has(t.name)) { f.seg(nm, t.name, 'aux'); f.right(t.name, nm, base.find(q => q !== t.name)); } }
    f.steps[f.now - 1] = `Dựng ${cube ? 'hình lập phương' : hop ? (/chu nhat/.test(words) ? 'hình hộp chữ nhật' : 'hình hộp') : `lăng trụ${/dung/.test(words) ? ' đứng' : /deu/.test(words) ? ' đều' : ''}`} ${base.join('')}.${top.join('')}`;
  } else if (pyr) {
    add3D();
    const words = pyr[2] || '', tetra = /tu dien/.test(pyr[1]);
    let apex, base, top = null;
    const parts = pyr[3]?.split('·').map(names);
    if (/cut/.test(words)) { [base, top] = parts?.length === 2 && parts[0].length > 1 ? parts : [[...'ABC'], ["A'", "B'", "C'"]]; apex = '_S'; }
    else if (parts?.length === 2) { apex = parts[0][0]; base = parts[1]; }
    else if (parts) { apex = parts[0][0]; base = parts[0].slice(1); }
    else { const c = /tu giac/.test(words) || shapes.some(s => s.base && s.type === 4) ? 4 : /ngu/.test(words) ? 5 : /luc/.test(words) ? 6 : 3; apex = tetra ? 'A' : 'S'; base = [...(tetra ? 'BCD' : 'ABCDEF')].slice(0, tetra ? 3 : c); }
    const reg = /deu/.test(words);
    const allEdges = f.param('tat ca (?:cac )?canh') || (reg && tetra ? f.param('canh') : null);
    const shape = reg ? { kind: base.length === 4 ? 'hinh vuong' : 'deu' } : findShape(shapes, base);
    const side = allEdges || f.param('canh day') || f.param('canh');
    const b = solveBase(f, base, shape, side);
    const size = max(...b.map((x, i) => dist(x, b[(i + 1) % b.length])));
    f.step(`Dựng ${tetra ? `tứ diện${reg ? ' đều' : ''} ${apex}${base.join('')}` : `hình chóp ${reg ? 'đều ' : ''}${top ? `cụt ${base.join('')}.${top.join('')}` : `${apex}.${base.join('')}`}`}`);
    base.forEach((q, i) => f.point(q, b[i]));
    const at = placeApex(f, { apex, base, b, size, regular: reg, tetra, allEdges, top });
    const n = base.length;
    if (top) {
      const k = (() => { const r = f.ratio(top[0], top[1], base[0], base[1]); return r > 0.05 && r < 0.95 ? r : 0.5; })();
      const h = f.param('chieu cao')?.v, s = h ? add([at.p[0], at.p[1], 0], [0, 0, h / (1 - k)]) : at.p;
      top.forEach((q, i) => f.point(q, lerp(s, b[i], k)));
      base.forEach((q, i) => { f.seg(q, base[(i + 1) % n]); f.seg(top[i], top[(i + 1) % n]); f.seg(q, top[i]); });
      f.solids.push({ type: 'poly', base, faces: [base, top, ...base.map((q, i) => [q, base[(i + 1) % n], top[(i + 1) % n], top[i]])], step: f.now });
    } else {
      f.point(apex, at.p);
      base.forEach((q, i) => { f.seg(q, base[(i + 1) % n]); f.seg(apex, q); });
      f.solids.push({ type: 'poly', apex, base, faces: [base, ...base.map((q, i) => [apex, q, base[(i + 1) % n]])], step: f.now });
      if (at.foot) {
        if (!f.has(at.foot)) { f.step(`${at.foot} là hình chiếu của ${apex} trên đáy`); f.point(at.foot, [at.p[0], at.p[1], 0]); }
        f.seg(apex, at.foot, 'aux');
        const other = base.filter(q => q !== at.foot).sort((x, y) => dist(f.p(x), f.p(at.foot)) - dist(f.p(y), f.p(at.foot)))[0];
        f.right(at.foot, apex, other);
      }
    }
  }
  const word = box?.[0] || pyr?.[0];
  if (word) f.consumed.push([g.indexOf(word), g.indexOf(word) + word.length]);
  buildRound(f);
}

function projectionTarget(f, text, base) {
  const pts = base.map(n => f.p(n));
  const after = text.slice(max(0, text.search(/hinh chieu/)));
  const mid = after.match(rx(`trung diem\\s*(?:cua\\s*)?{SIDE}({PP})`, ''));
  const label = (after.match(rx('(?:la|voi|trung)\\s*(?:diem\\s*|trong tam\\s*|tam\\s*|trung diem\\s*)?({PT})', '')) || text.match(rx('({PT})\\s*la\\s*hinh chieu', '')))?.[1];
  if (mid && f.has(...names(mid[1]))) return { p: mean(names(mid[1]).map(n => f.p(n))), name: label ?? 'H' };
  if (/trong tam/.test(after)) return { p: mean(pts), name: label ?? 'G' };
  if (label && f.has(label)) return { p: f.p(label), name: label };
  if (/truc tam/.test(after) && pts.length === 3) { const o = circumcenter(...pts); return { p: sub(add(add(...pts.slice(0, 2)), pts[2]), mul(o, 2)), name: label ?? 'H' }; }
  return { p: baseCenter(pts), name: label ?? 'H' };
}

function baseCenter(pts) {
  if (pts.length === 3) return circumcenter(...pts);
  if (pts.length === 4) return meet(pts[0], sub(pts[2], pts[0]), pts[1], sub(pts[3], pts[1])) || mean(pts);
  return mean(pts);
}

function placeApex(f, { apex, base, b, size, regular: reg, tetra, allEdges, top }) {
  const g = f.given, baseWord = `(?:(?:mat phang|mat|mp)\\s*)*(?:day|\\(?\\s*(?:${base.join('')}|${[...base].reverse().join('')})\\s*\\)?)`;
  const perpWord = '\\s*(?:cung\\s*)?(?:⊥|vuong goc)\\s*(?:voi\\s*|xuong\\s*)?';
  let ft = null, name = null, h = null, soft = null, m;
  const plane = names2 => names2.filter(n => n !== apex);
  if (!top && /doi mot vuong goc/.test(g)) {
    // Three mutually perpendicular edges from the apex: rebuild with coordinates.
    const l = base.map((q, i) => f.len(apex, q) ?? [4, 4.6, 4][i % 3]);
    if (base.length === 3) {
      const pts = [[l[0], 0, 0], [0, l[1], 0], [0, 0, l[2]]];
      const o = foot([0, 0, 0], pts[0], [1, 0, 0]);
      f.points.set(base[0], { ...f.points.get(base[0]), p: pts[0] }); f.points.set(base[1], { ...f.points.get(base[1]), p: pts[1] }); f.points.set(base[2], { ...f.points.get(base[2]), p: pts[2] });
      [[0, 1], [1, 2], [0, 2]].forEach(([i, j]) => f.right(apex, base[i], base[j]));
      return { p: mul(o, 0) };
    }
  }
  if ((m = g.match(rx(`(?<![A-Z'·])${apex}({P})${perpWord}${baseWord}`, '')))) {
    name = m[1];
    if (base.includes(name)) ft = f.p(name);
    else {
      const def = g.match(rx(`${name}\\s*la\\s*(?:trung diem|trong tam|truc tam|tam|giao)[^.,;]*`, ''));
      const mid = def?.[0].match(rx('trung diem\\s*(?:cua\\s*)?{SIDE}({PP})', ''));
      const on = g.match(rx(`trung diem\\s*${name}\\s*(?:cua\\s*)?{SIDE}({PP})`, ''));
      const pair = mid?.[1] || on?.[1];
      ft = pair && f.has(...names(pair)) ? mean(names(pair).map(n => f.p(n))) : /trong tam/.test(def?.[0] || '') ? mean(b) : baseCenter(b);
    }
  }
  if (!ft && (m = g.match(rx(`\\((${apex}{P}{P})\\)[^.]{0,30}?\\((${apex}{P}{P})\\)\\s*(?:cung\\s*)${perpWord}(?:mot\\s*)?${baseWord}`, '')))) {
    const [x, y] = [m[1], m[2]].map(q => plane(names(q)));
    const common = x.find(q => y.includes(q));
    if (common && f.has(common)) { ft = f.p(common); name = common; }
  }
  if (!ft && (m = g.match(rx(`(?<![A-Z'·])\\(?(${apex}{P}{P}|{P}${apex}{P}|{P}{P}${apex})\\)?(?![A-Z'·])[^.]*?vuong goc\\s*(?:voi)?\\s*(?:${baseWord})`, '')))) {
    const e = plane(names(m[1]));
    if (f.has(...e)) {
      const [x, y] = e.map(q => f.p(q)), w = dist(x, y);
      ft = mean([x, y]);
      const ctx = m[0];
      const leg = f.len(apex, e[0]) ?? f.len(apex, e[1]);
      h = /tam giac\s*deu|(?<![a-z])deu/.test(ctx) ? w * sqrt(3) / 2 : /vuong(?: can)? (?:tai|o)|vuong can/.test(ctx) ? w / 2 : leg && leg > w / 2 ? sqrt(leg * leg - w * w / 4) : null;
      soft = w;
      name = g.match(rx(`({PT})\\s*la\\s*trung diem\\s*(?:cua\\s*)?{SIDE}(?:${e.join('')}|${[...e].reverse().join('')})(?![A-Z'])`, ''))?.[1] ?? 'H';
      if (f.has(name)) name = null;
    }
  }
  if (!ft && (m = g.match(rx(`(?:[^.]*)hinh chieu[^.]*?cua\\s*(?:diem\\s*|dinh\\s*)?${apex}(?![A-Z'])[^.]*`, '')))) { const t = projectionTarget(f, m[0], base); ft = t.p; name = t.name; }
  const equal = base.every(q => q === base[0] || f.ratio(apex, base[0], apex, q) === 1 || (f.relations.some(r => r.k === 1 && [...r.a, ...r.b].includes(q) && r.a.includes(apex) && r.b.includes(apex))));
  if (!ft && (reg || equal || allEdges)) {
    ft = baseCenter(b);
    name = g.match(rx(`(?:tam|giao diem[^.]*?)\\s*(?:cua\\s*)?(?:day\\s*|hinh vuong\\s*|tam giac\\s*)*({PT})|({PT})\\s*la\\s*(?:tam|giao diem|trong tam)`, ''))?.slice(1).find(Boolean) ?? (tetra || top ? null : base.includes('O') ? 'H' : 'O');
    if (name && f.has(name)) name = null;
  }
  if (!ft) ft = tetra && !f.L.size ? lerp(mean(b), b[0], 0.15) : lerp(mean(b), b[0], base.length === 3 ? 0.2 : 0.35);
  h = (name && f.len(apex, name)) ?? h ?? f.param('chieu cao|duong cao')?.v ?? null;
  if (!h) for (const [i, q] of base.entries()) { const e = f.len(apex, q), d = dist(ft, b[i]); if (e && e > d + 1e-6) { h = sqrt(e * e - d * d); break; } }
  const lateral = f.param('canh ben') || allEdges;
  if (!h && lateral) { const d = dist(ft, b[0]); if (lateral.v > d) h = sqrt(lateral.v ** 2 - d * d); else f.warn('Cạnh bên quá ngắn so với đáy, chiều cao được vẽ minh họa.'); }
  if (!h && (m = g.match(rx(`goc\\s*(?:giua|tao boi)?\\s*(?:(?:canh ben|duong thang|canh|mat ben|mat phang|mat|mp)\\s*)*(\\(?${apex}{P}{P}?\\)?|)\\s*(?:va|voi|,)\\s*${baseWord}{EQ}(\\d+)`, '')) || g.match(rx(`(${apex}{P})\\s*(?:tao|hop)\\s*voi\\s*${baseWord}\\s*(?:mot\\s*)?goc\\s*(?:bang\\s*)?(\\d+)`, '')))) {
    const o = plane(names(m[1])), a = tan(rad(Number(m[2])));
    const d = o.length === 1 && f.has(o[0]) ? dist(ft, f.p(o[0])) : o.length === 2 && f.has(...o) ? dist(ft, foot(ft, f.p(o[0]), sub(f.p(o[1]), f.p(o[0])))) : /mat ben/.test(m[0]) ? dist(ft, foot(ft, b[0], sub(b[1], b[0]))) : dist(ft, b[0]);
    if (d > 1e-6 && a > 0 && a < 50) h = d * a;
  }
  return { p: [ft[0], ft[1], h ?? soft ?? size * (reg ? 1.15 : 1.05)], foot: name };
}

function buildRound(f) {
  const g = f.given;
  const R = f.param('ban kinh(?: duong tron)?(?: day)?|(?<![A-Z(;] ?)[Rr](?=\\s*=)')?.v ?? (f.param('duong kinh(?: day)?')?.v ?? 0) / 2;
  const height = f.param('chieu cao|duong cao|(?<![a-z])h(?=\\s*=)')?.v, slant = f.param('duong sinh|(?<![a-z])l(?=\\s*=)')?.v;
  let m;
  const freeName = (list) => list.find(n => !f.has(n));
  if ((m = g.match(/(?<!lang )(?:hinh|khoi) tru(?! so)/))) {
    f.is3D = true;
    const said = g.match(rx('\\(\\s*{P}\\s*;\\s*({V})', '')), axis = g.match(rx("({P})({P})\\s*=\\s*{V}", ''));
    const r = R || (said && f.value(said[1])) || 2.4, h = height ?? slant ?? (f.len('O', "O'") || (axis && f.len(axis[1], axis[2]))) ?? r * 2;
    f.step('Dựng hình trụ với hai đáy và trục');
    const two = g.match(rx("tam\\s*(?:(?:cua\\s*)?(?:hai\\s*)?(?:duong tron\\s*)?day\\s*(?:la\\s*)?)?(?:lan luot la\\s*)?({PT})\\s*(?:va|,)\\s*({PT})", ''));
    const [o, o2] = two ? [two[1], two[2]] : ['O', "O'"];
    f.point(o, [0, 0, 0]); f.point(o2, [0, 0, h]); f.seg(o, o2, 'aux');
    f.solids.push({ type: 'round', c: [0, 0, 0], r1: r, r2: r, h, step: f.now });
    f.circles.push({ c: [0, 0, 0], r, name: o, step: f.now, rim: true }, { c: [0, 0, h], r, name: o2, step: f.now, rim: true });
    if (/thiet dien qua truc/.test(g)) {
      const n = names(g.match(rx("qua truc[^.]*?({P}{4})(?![A-Z'])", ''))?.[1] || 'ABCD');
      f.step(`Thiết diện qua trục ${n.join('')}`);
      [[-r, 0, h], [r, 0, h], [r, 0, 0], [-r, 0, 0]].forEach((p, i) => f.point(n[i], p));
      f.sections.push({ pts: n.map(x => f.p(x)), step: f.now }); n.forEach((x, i) => f.seg(x, n[(i + 1) % 4], 'accent'));
    }
  } else if ((m = g.match(rx('(?:hinh|khoi) non( cut)?[^.]*?(?:dinh\\s*({PT}))?(?=[.,;\\n]|$)', '')))) {
    f.is3D = true;
    const half = g.match(/goc (?:o )?dinh\s*(?:=|bang|la)?\s*(\d+)/), top = m[2] || (/non( dinh)? S/.test(g) ? 'S' : g.match(rx('dinh\\s*({PT})', ''))?.[1]) || 'S';
    const ta = half ? tan(rad(half[1] / 2)) : 0;
    const r = R || (slant && height ? sqrt(max(0.1, slant ** 2 - height ** 2)) : slant && half ? slant * sin(rad(half[1] / 2)) : height && ta ? height * ta : 2.4);
    const h = height ?? (slant && slant > r ? sqrt(slant ** 2 - r * r) : ta ? r / ta : r * 1.7);
    const r2 = m[1] ? r * 0.5 : 0, o = f.has('O') ? freeName(['I', 'H']) : 'O', apex = m[1] ? "O'" : top;
    f.step(m[1] ? 'Dựng hình nón cụt với hai đáy và trục' : `Dựng hình nón đỉnh ${apex}`);
    f.point(o, [0, 0, 0]); f.point(apex, [0, 0, h]); f.seg(o, apex, 'aux');
    f.solids.push({ type: 'round', c: [0, 0, 0], r1: r, r2, h, step: f.now });
    f.circles.push({ c: [0, 0, 0], r, name: o, step: f.now, rim: true });
    if (r2) f.circles.push({ c: [0, 0, h], r: r2, name: apex, step: f.now, rim: true });
    else {
      f.point('A', [-r * cos(0.35), -r * sin(0.35), 0]); f.seg(o, 'A', 'aux'); f.seg(apex, 'A'); f.right(o, apex, 'A');
      if (/thiet dien qua truc/.test(g)) { f.step(`Thiết diện qua trục ${apex}AB`); f.point('B', mul(f.p('A'), -1)); f.seg(apex, 'B', 'accent'); f.seg('A', 'B', 'accent'); f.sections.push({ pts: [f.p(apex), f.p('A'), f.p('B')], step: f.now }); }
    }
  }
  if ((m = g.match(rx('(?:hinh|mat|khoi) cau\\s*(?:\\(\\s*S\\s*\\)\\s*)?(ngoai tiep|noi tiep)?\\s*(?:(?:co\\s*)?tam\\s*({PT})|\\(\\s*({PT})\\s*(?:;[^)]*)?\\))?', '')))) {
    const solid = f.solids.find(s => s.type === 'poly');
    f.is3D = true;
    let name = m[2] || m[3];
    if (solid) {
      const verts = [...new Set(solid.faces.flat())].map(n => f.p(n));
      let s = null;
      if (m[1] === 'noi tiep') {
        const c = mean(verts), ds = solid.faces.map(q => { const [x, y, z] = q.map(n => f.p(n)); return abs(dot(sub(c, x), unit(cross(sub(y, x), sub(z, x))))); });
        if (ds.every(d => abs(d - ds[0]) < 1e-6)) s = { c, r: ds[0] };
      } else s = circumsphere(verts);
      if (!s) f.warn('Khối đa diện này không có mặt cầu ngoại tiếp/nội tiếp mà công cụ dựng được với các dữ kiện hiện có.');
      else { name = name && !f.has(name) ? name : freeName(['I', 'O', 'K']); f.step(`Mặt cầu ${m[1] === 'noi tiep' ? 'nội tiếp' : 'ngoại tiếp'} tâm ${name}`); f.point(name, s.c); f.solids.push({ type: 'sphere', ...s, ghost: true, step: f.now }); if (m[1] !== 'noi tiep') f.seg(name, solid.apex ?? solid.base[0], 'aux'); }
    } else if (!f.solids.length) {
      const r = R || (() => { const q = g.match(rx('\\(\\s*{P}\\s*;\\s*({V})', '')); return q ? f.value(q[1]) : 0; })() || 3;
      name = name || 'O'; f.step(`Dựng mặt cầu tâm ${name}`); f.point(name, [0, 0, 0]);
      f.solids.push({ type: 'sphere', c: [0, 0, 0], r, step: f.now });
      f.point('A', [r * cos(-0.7), r * sin(-0.7), 0]); f.seg(name, 'A', 'aux');
    } else f.warn('Chưa hỗ trợ mặt cầu kết hợp với hình tròn xoay này.');
  }
}

/* ---------- Lines, circles and the individual construction rules ---------- */

const LINE = `(?:(?:qua|tu)\\s*(?:diem\\s*)?{PT}\\s*,?\\s*(?:ta\\s*)?(?:ke|ve|dung)\\s*(?:mot\\s*)?(?:duong thang|cat tuyen)\\s*(?:bat ky\\s*|bat ki\\s*|tuy y\\s*|thay doi\\s*)?(?=,?\\s*(?:cat|giao)(?![a-z]))|(?:(?:mot\\s*)?duong thang\\s*(?:bat ky\\s*)?)?(?:{LN}\\s*)?(?:di\\s*)?qua\\s*{PT}(?=\\s*(?:cat|giao)(?![a-z]))|{LN}\\s*(?:(?:di\\s*)?qua\\s*{PT}\\s*(?:va\\s*)?)?(?:song song|vuong goc|//|⊥)\\s*(?:voi\\s*)?{REF}(?:\\s*(?:tai|qua)\\s*{PT}(?=\\s*(?:cat|giao)))?|(?:(?:duong thang\\s*|tia\\s*)?(?:di\\s*)?(?:qua|tu)\\s*(?:diem\\s*)?{PT}\\s*(?:(?:tren|thuoc|∈)\\s*(?:(?:canh|tia)\\s*)?{REF}\\s*)?(?:(?:va|,|ta)\\s*)*(?:(?:ke|ve|dung)\\s*)?(?:(?:mot\\s*)?(?:duong thang|tia|duong)\\s*)?(?:song song|vuong goc|//|⊥)\\s*(?:(?:voi|xuong|den|toi)\\s*)?{REF})|(?:(?:duong thang|tia|duong)\\s*)?(?:song song|vuong goc)\\s*(?:voi\\s*)?{REF}\\s*(?:tai|qua|ke tu|ke qua)\\s*{PT}|(?:(?:duong|tia)\\s*)?phan giac\\s*(?:trong\\s*)?(?:cua\\s*)?(?:goc|∠)\\s*(?:{PPP}|[a-z]'?{P}[a-z]'?|{PT})|(?:duong cao|(?:duong\\s*)?trung tuyen|(?:(?:duong|tia)\\s*)?phan giac)\\s*(?:(?:ke|ha|ve|xuat phat|cua|tu|dinh)\\s*)+{PT}|tiep tuyen\\s*(?:cua\\s*{CIRC}\\s*)?(?:tai\\s*)?{PT}(?:\\s*cua\\s*{CIRC})?|(?:duong\\s*)?trung truc\\s*(?:{LN}\\s*)?(?:cua\\s*)?{SIDE}{PP}|(?:duong cao|trung tuyen|(?:duong\\s*|tia\\s*)?phan giac)\\s*{PP}|{SIDE}{PP}|{LN})`;
const CIRCLE = '(?:(?:nua\\s*)?duong tron\\s*(?:tam\\s*{PT}\\s*)?(?:co\\s*)?duong kinh\\s*{PP}|{CIRC}|cung\\s*(?:(?:nho|lon)\\s*)?{PP}|duong tron(?=\\s*(?:tai|o|lan luot|theo thu tu)(?![a-z])|\\s*$))';
const TARGET = `(?:${LINE}|${CIRCLE}|{PLANE})`;

const planeNormal = pts => unit(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
const flat = (f, d) => f.is3D && !(f.abstract && abs(d[2]) < 1e-9) ? null : [-d[1], d[0], 0];

function circleOf(f, text, create) {
  const d = text.match(rx('duong kinh\\s*({PP})', ''));
  if (d) {
    const [a, b] = names(d[1]);
    if (!f.has(a, b)) return null;
    const c = mean([f.p(a), f.p(b)]), r = dist(f.p(a), f.p(b)) / 2, half = /nua/.test(text);
    let old = f.circles.find(q => dist(q.c, c) < 1e-6 && abs(q.r - r) < 1e-6);
    if (!old && create) {
      f.step(`${half ? 'Nửa đường' : 'Đường'} tròn đường kính ${a}${b}`);
      const nm = text.match(rx('tam\\s*({PT})', ''))?.[1];
      if (nm) f.point(nm, c);
      f.seg(a, b); old = { c, r, name: nm, half: half && [f.p(a), f.p(b)], step: f.now }; f.circles.push(old);
    }
    return old || { c, r };
  }
  const n = names(text).at(0);
  if (/cung/.test(text)) { const q = names(text); return f.has(...q) && f.circles.find(c => q.every(x => abs(dist(c.c, f.p(x)) - c.r) < 1e-6)) || null; }
  if (!n) return f.circles[0] || null;
  return f.circles.find(c => c.name === n) || null;
}

function lineOf(f, text) {
  if (f.temp?.text === text) return f.temp.line;
  const pp = pairs(text).at(-1), pt = (text.match(rx('{PT}')) || []);
  const lead = lineNames(text.split(/song song|vuong goc|\/\/|⊥/)[0])[0];
  if (lead) return f.lines.get(lead) || null;
  const named = (a, b) => f.has(a, b) ? { p: f.p(a), d: sub(f.p(b), f.p(a)), a, b } : null;
  const withName = (l, name) => l && { ...l, name };
  const fromVertex = (kind, x, y) => f.has(x, y) ? named(x, y) : f.has(x) ? withName(cevian(f, kind, x), `${{ 'duong cao': 'đường cao', 'trung tuyen': 'trung tuyến', 'phan giac': 'phân giác' }[kind]} từ ${x}`) : null;
  let m;
  if ((m = text.match(rx('(duong cao|trung tuyen|phan giac)\\s*(?:(?:ke|ha|ve|xuat phat|cua|tu|dinh)\\s*)+({PT})\\s*$', '')))) return f.has(m[2]) ? fromVertex(m[1], m[2]) : null;
  if ((m = text.match(rx('(duong cao|trung tuyen|phan giac)\\s*({PP})', '')))) return fromVertex(m[1], ...names(m[2]));
  if (/phan giac/.test(text)) {
    const n = text.match(rx('({PPP}|[a-z]\'?{P}[a-z]\'?|{PT})\\s*$', ''))?.[0].match(/[A-Z](?:'+|\d)?|[a-z]'?/g);
    if (!n) return null;
    if (n.length === 1) return f.has(n[0]) ? fromVertex('phan giac', n[0]) : null;
    if (!f.has(...n)) return null;
    const o = f.p(n[1]);
    return { p: o, d: add(unit(sub(f.p(n[0]), o)), unit(sub(f.p(n[2]), o))), from: n[1], ray: true, name: `phân giác góc ${n.join('')}` };
  }
  if (/tiep tuyen/.test(text)) {
    const q = text.match(rx('(?:tai\\s*)({PT})', ''))?.[1] || pt[0];
    if (!q || !f.has(q)) return null;
    const c = f.circles.find(k => abs(dist(k.c, f.p(q)) - k.r) < 1e-6);
    return c ? { p: f.p(q), d: cross(Z, sub(f.p(q), c.c)), from: q, tangent: c, name: `tiếp tuyến tại ${q}` } : null;
  }
  if (/trung truc/.test(text)) {
    if (!f.has(...pp)) return null;
    const [a, b] = pp.map(n => f.p(n));
    return { p: mean([a, b]), d: flat(f, sub(b, a)) || [0, 0, 1], name: `trung trực ${pp.join('')}`, midOf: pp };
  }
  if (/song song|vuong goc|\/\/|⊥/.test(text)) {
    const q = pt[0];
    const r = refOf(f, text.split(/song song|vuong goc|\/\/|⊥/)[1]), said = r && (r.a ? r.a + r.b : show(r.ln));
    if (!q || !f.has(q) || !r) return null;
    const p = f.p(q), a = r.p, d = r.d;
    if (/song song|\/\//.test(text)) return { p, d, from: q, name: `đường qua ${q} song song ${said}` };
    const h = foot(p, a, d);
    return { p, d: dist(h, p) > 1e-7 ? sub(h, p) : flat(f, d) || cross(d, Z), from: q, perp: r.a ? [r.a, r.b] : null, perpTo: r.a ? null : r, name: `đường qua ${q} vuông góc ${said}` };
  }
  return pp ? named(...pp) : null;
}

/** The side facing a vertex, taken from the triangle that contains it. */
function opposite(f, x, wanted) {
  const quad = f.polygons.find(q => q.names.length === 4 && q.names.includes(x));
  if (quad && !f.polygons.some(q => q.names.length === 3 && q.names.includes(x))) {
    // Height of a trapezium or parallelogram: the parallel side that does not contain the vertex.
    const i = quad.names.indexOf(x), [a, b, c, d] = [0, 1, 2, 3].map(j => quad.names[(i + j) % 4]), way = (p, q) => sub(f.p(q), f.p(p));
    const fits = [[b, a, c, d], [a, d, b, c]].filter(([p, q, r, s]) => norm(cross(unit(way(p, q)), unit(way(r, s)))) < 1e-6);
    if (fits.length) return fits.sort((p, q) => norm(way(q[2], q[3])) - norm(way(p[2], p[3])))[0].slice(2);
  }
  const tri = [...f.polygons].filter(q => q.names.length === 3 && q.names.includes(x));
  const chosen = (wanted && tri.find(q => wanted.every(n => q.names.includes(n)))) || tri[0];
  if (chosen) return chosen.names.filter(n => n !== x);
  return null;
}
function cevian(f, kind, x, wanted) {
  const o = opposite(f, x, wanted);
  if (!o) return null;
  const p = f.p(x), [a, b] = o.map(n => f.p(n));
  const y = /cao/.test(kind) ? foot(p, a, sub(b, a)) : /tuyen/.test(kind) ? mean([a, b]) : lerp(a, b, dist(p, a) / (dist(p, a) + dist(p, b)));
  return { p, d: dist(y, p) > 1e-9 ? sub(y, p) : flat(f, sub(b, a)), from: x, to: y, side: o };
}

/** Draws whatever is needed so that point n visibly belongs to the line. */
function attach(f, n, line) {
  const x = f.p(n);
  if (line.ln) return;
  if (line.a) {
    const t = footT(x, line.p, line.d), far = f.points.get(line.b);
    // A ray simply grows until it reaches the new point.
    if (far.ray && t > 0.93) { far.p = add(line.p, mul(line.d, t * 1.22)); f.seg(line.a, line.b); return; }
    if (t < -1e-6) f.seg(line.a, n, 'aux'); else if (t > 1 + 1e-6) f.seg(line.b, n, 'aux'); else f.seg(line.a, line.b);
    if (t > 1e-6 && t < 1 - 1e-6) f.seg(line.a, line.b);
  } else if (line.from && line.from !== n) f.seg(line.from, n);
  if (line.side && line.to && dist(line.to, x) < 1e-6) sideFoot(f, n, line.side);
}
function sideFoot(f, n, [a, b]) {
  const t = footT(f.p(n), f.p(a), sub(f.p(b), f.p(a)));
  if (t < -1e-6) f.seg(a, n, 'aux'); if (t > 1 + 1e-6) f.seg(b, n, 'aux');
  return abs(t) < 1e-6 ? b : a;
}

function lineCircle(line, c) {
  const u = unit(line.d), h = foot(c.c, line.p, u), d = dist(h, c.c);
  if (d > c.r + 1e-7) return [];
  const w = sqrt(max(0, c.r ** 2 - d * d));
  return w < 1e-6 ? [h] : [sub(h, mul(u, w)), add(h, mul(u, w))];
}
function circleCircle(a, b) {
  const d = dist(a.c, b.c);
  if (d < 1e-9 || d > a.r + b.r || d < abs(a.r - b.r)) return [];
  const x = (d * d + a.r ** 2 - b.r ** 2) / (2 * d), y = sqrt(max(0, a.r ** 2 - x * x)), u = unit(sub(b.c, a.c)), v = cross(Z, u);
  return [add(add(a.c, mul(u, x)), mul(v, y)), add(add(a.c, mul(u, x)), mul(v, -y))];
}

function intersect(f, s1, s2, list) {
  const isPlane = t => rx('^{PLANE}$', '').test(t.trim()), isCircle = t => !isPlane(t) && /duong tron|cung|^\s*(?:tam\s*)?\(/.test(t);
  if (isPlane(s1) || (isCircle(s1) && !isCircle(s2) && !isPlane(s2))) [s1, s2] = [s2, s1];
  let found, l1, l2;
  if (isPlane(s2)) {
    const label1 = s2.match(/\(\s*([^)\s]+)\s*\)/)[1], known = f.planes.get(label1), n = names(s2.replace(/^[^(]*/, ''));
    l1 = lineOf(f, s1);
    if (!l1 || (!known && !f.has(...n))) return false;
    const pts = known ? [known.p] : n.map(q => f.p(q)), nv = known ? known.n : planeNormal(pts), k = dot(l1.d, nv);
    if (abs(k) < 1e-9) return 'song song';
    found = [add(l1.p, mul(l1.d, dot(sub(pts[0], l1.p), nv) / k))];
  } else if (isCircle(s2)) {
    const c = circleOf(f, s2, true);
    if (!c) return false;
    if (isCircle(s1)) { const c1 = circleOf(f, s1, true); if (!c1) return false; found = circleCircle(c1, c); }
    else {
      l1 = lineOf(f, s1);
      if (!l1) return false;
      found = lineCircle(l1, c);
      if (l1.ray) found = found.filter(x => dot(sub(x, l1.p), l1.d) > 1e-6);
    }
    const fresh = found.filter(x => ![...f.points.values()].some(q => dist(q.p, x) < 1e-6));
    if (list.length === 1 || fresh.length >= list.length) found = fresh.length ? fresh : found;
    const arc = list.length === 1 && l1 && found.length > 1 && s2.match(rx('cung\\s*(nho|lon)?\\s*({PP})', ''));
    if (arc) {
      // The small arc lies across its chord from the centre.
      const [u, v] = names(arc[2]).map(q => f.p(q)), mid = mean([u, v]), way = x => dot(sub(x, mid), sub(c.c, mid)) * (arc[1] === 'lon' ? -1 : 1);
      found = [...found].sort((x, y) => way(x) - way(y)).slice(0, 1);
    }
    if (list.length === 1 && l1 && found.length > 1) {
      const t = x => footT(x, l1.p, l1.d), inside = found.filter(x => l1.a && t(x) >= 0 && t(x) <= 1);
      found = inside.length ? inside : found.sort((x, y) => (t(y) > 0) - (t(x) > 0) || abs(t(x)) - abs(t(y)));
    }
  } else {
    l1 = lineOf(f, s1); l2 = lineOf(f, s2);
    if (!l1 || !l2) return false;
    const x = meet(l1.p, l1.d, l2.p, l2.d);
    if (!x) return 'song song';
    found = [x];
  }
  if (found.length < list.length) return 'không cắt nhau';
  const label = (l, s) => l ? (l.ln ? show(l.ln) : l.name) || (l.a ? l.a + l.b : l.from ? `đường kẻ từ ${l.from}` : 'đường thẳng') : isPlane(s) ? s.match(/\([^)]*\)/)[0] : `đường tròn${/duong kinh/.test(s) ? ` đường kính ${pairs(s).at(-1).join('')}` : names(s)[0] ? ` (${names(s)[0]})` : ''}`;
  if (!f.is3D || f.abstract) for (const l of [l1, l2]) if (l?.midOf) drawBisector(f, ...l.midOf);
  f.step(`${list.join(', ')} là giao điểm của ${label(l1, s1)} và ${label(l2, s2)}`);
  list.forEach((n, i) => { f.point(n, found[i]); if (l1) attach(f, n, l1); if (l2) attach(f, n, l2); if (l1?.perp && l2?.a && key(l2.a, l2.b) === key(...l1.perp)) f.right(n, l1.from, l2.a); if (l1?.perpTo && l1.perpTo === l2 && l1.from !== n) f.marks.push({ type: 'right', at: n, a: l1.from, b: n, way: l2.d, step: f.now }); });
  if (l1?.a && list.length === 2) f.seg(...list);
  return true;
}

function dropPerp(f, x, y, a, b) {
  const p = f.p(x), h = foot(p, f.p(a), sub(f.p(b), f.p(a)));
  f.step(`Kẻ ${x}${y} ⊥ ${a}${b} tại ${y}`);
  f.point(y, h); f.seg(x, y);
  const other = sideFoot(f, y, [a, b]);
  if (dist(p, h) > 1e-6) f.right(y, x, dist(f.p(other), h) > 1e-6 ? other : a);
}

const splitList = text => text.match(rx('{PT}')) || [];
const splitTargets = text => text.match(rx(TARGET)) || [];

function collect(f, shapes) {
  const g = f.given;
  const on = (source, make, prio = 0) => {
    for (const m of g.matchAll(rx(source))) {
      const run = make(m);
      if (run) f.statements.push({ index: m.index, end: m.index + m[0].length, prio: typeof prio === 'function' ? prio(m) : prio, run, text: f.src.slice(m.index, m.index + m[0].length).trim() });
    }
  };
  const firstCircle = g.search(/duong tron/);

  /* Plane figures */
  if (!f.is3D || f.abstract) for (const s of shapes) {
    const n = s.names;
    if (!n) continue;
    const tail = g.slice(s.end).match(/^\s*[^.;\n]{0,45}?noi tiep/);
    const prio = firstCircle >= 0 && firstCircle < s.index && !tail && n.length < 5 ? 2 : 0;
    f.statements.push({ index: s.index, end: s.end, prio, names: n, text: f.src.slice(s.index, s.end).trim(), run: () => drawShape(f, s, n) });
  } else for (const s of shapes) if (s.names) f.statements.push({ index: s.index, end: s.end, prio: 0, text: '', run: () => { if (!f.has(...s.names)) return false; s.names.forEach((q, i) => f.seg(q, s.names[(i + 1) % s.names.length])); if (s.type === 3 && !f.polygons.some(q => q.names.join() === s.names.join())) f.polygons.push({ names: s.names, fill: false, step: f.now }); return true; } });
  if (f.is3D && !f.abstract) for (const s of f.solids) for (const face of s.faces || []) if (face.length === 3) f.polygons.push({ names: face, fill: false, step: 1 });

  /* Angles xOy, circles */
  on("goc\\s*(?:(?:nhon|vuong|tu|bet)\\s*)?([a-z]'?)({P})([a-z]'?)", m => () => {
    let [, x, o, y] = m;
    if (f.has(o, x, y)) return true;
    // One arm may be half of a line that is already named, e.g. xOz with O on xy.
    const base = f.lineList.map(l => l.name).find(n => /^[a-z]{2}$|^([a-z])\1'$|'.'$/.test(n) && [x, y].some(r => n.startsWith(r) || n.endsWith(r)));
    if (base) {
      const l = f.lines.get(base);
      if (!l || !f.has(o)) return false;
      const arm = base.startsWith(x) || base.endsWith(x) ? x : y, other = arm === x ? y : x, left = base.startsWith(arm) && !(base.length > 2 && arm.length > 1), v = f.angles.get(`${o}:${key(x, y)}`) ?? 60;
      const d = mul(l.d, left ? -1 : 1), t = rad(left ? -v : v), O = f.p(o);
      f.step(`Vẽ tia ${o}${other}, góc ${x}${o}${y} = ${v}°`);
      f.point(arm, add(O, mul(d, 3.4)), { ray: true, silent: true }); f.point(other, add(O, mul([d[0] * cos(t) - d[1] * sin(t), d[0] * sin(t) + d[1] * cos(t), 0], 4.5)), { ray: true }); f.seg(o, other); f.angleVertex = o; return true;
    }
    if (/ke bu/.test(g) && !f.has(o)) return false;
    if (f.has(o, x) || f.has(o, y)) return false;
    const v = f.angles.get(`${o}:${key(x, y)}`) ?? (/vuong/.test(m[0]) ? 90 : /tu/.test(m[0]) ? 120 : /bet/.test(m[0]) ? 180 : 55);
    f.step(`Vẽ góc ${x}${o}${y}`); f.point(o, [0, 0, 0]); f.angleVertex = o; if (v === 90) f.right(o, x, y);
    const p = f.p(o);
    f.point(x, add(p, [7, 0, 0]), { ray: true }); f.point(y, add(p, [7 * cos(rad(v)), 7 * sin(rad(v)), 0]), { ray: true });
    f.seg(o, x); f.seg(o, y); return true;
  });
  on('duong tron\\s*(?:\\(?\\s*(?:tam\\s*)?({PT})[^)a-z]{0,12}\\)?\\s*)?(ngoai|noi) tiep\\s*(?:tam giac|tu giac|hinh vuong|hinh chu nhat)?\\s*({P}{3,4})(?![A-Z\'])', m => () => roundPolygon(f, names(m[3]), m[2] === 'noi', m[1]));
  on("(?:tam giac|tu giac|ngu giac|luc giac|hinh vuong|hinh chu nhat|hinh thang)\\s*(?:can\\s*|nhon\\s*|deu\\s*)?((?<![A-Z'·]){P}{3,6})(?![A-Z'])[^.;\\n]{0,45}?noi tiep\\s*(?:trong\\s*)?(?:nua\\s*)?(?:duong tron)?\\s*(?:tam\\s*)?\\(?\\s*({PT})?", m => () => roundPolygon(f, names(m[1]), false, m[2]));
  on("(?:(nua)\\s*)?duong tron\\s*(?:\\(?\\s*(?:tam\\s*)?({PT})\\s*(?:[;,][^)]*)?\\)?)?\\s*,?\\s*(?:co\\s*)?duong kinh\\s*({PP})", m => () => {
    const [a, b] = names(m[3]);
    if (!f.has(a, b)) {
      if (f.has(a) || f.has(b)) return antipode(f, a, b);
      const old = m[2] && f.circles.find(c => c.name === m[2]);
      const r = old?.r ?? (f.len(a, b) ?? 6) / 2, c = old?.c ?? [0, 0, 0];
      f.step(`Vẽ đường kính ${a}${b}`); f.point(a, add(c, [-r, 0, 0])); f.point(b, add(c, [r, 0, 0])); f.seg(a, b);
    }
    return Boolean(circleOf(f, `${m[1] ? 'nua ' : ''}duong tron ${m[2] ? `tam ${m[2]} ` : ''}duong kinh ${m[3]}`, true));
  });
  on('duong kinh\\s*({PP})|({PP})\\s*la\\s*(?:mot\\s*)?duong kinh', m => () => {
    const [a, b] = names(m[1] || m[2]);
    if (f.has(a, b)) { f.seg(a, b); return true; }
    if (f.has(a) || f.has(b)) return antipode(f, a, b);
    const c = f.circles[0];
    if (!c) return false;
    f.step(`Vẽ đường kính ${a}${b}`); f.point(a, add(c.c, [-c.r, 0, 0])); f.point(b, add(c.c, [c.r, 0, 0])); f.seg(a, b); return true;
  });
  if (!f.is3D || f.abstract) on('(?:duong tron|∈|thuoc|tren|ngoai|voi)\\s*(?:(?:co\\s*)?tam\\s*)?(?:\\(\\s*({PT})\\s*(?:(?:;|,(?=\\s*(?:ban kinh|\\d|R)))\\s*(?:ban kinh\\s*)?({V})?[^)]*)?\\)|(?<=tam\\s*)({PT}))', m => () => {
    const n = m[1] || m[3];
    if (f.circles.some(c => c.name === n)) return true;
    if (f.planeList.includes(n)) return true;
    const c = f.p(n), any = c && [...f.points.entries()].find(([q]) => q !== n && rx(`${q}\\s*(?:∈|thuoc)\\s*\\(\\s*${n}`, '').test(g));
    const r = (m[2] && f.value(m[2])) || f.param('ban kinh')?.v || (any ? dist(c, any[1].p) : 0) || max(3, 0.64 * max(0, ...pairs((g.match(rx('(?<![a-z])day\\s*(?:cung\\s*)?{PP}')) || []).join(' ')).map(q => f.len(...q) ?? 0)));
    f.step(`Vẽ đường tròn tâm ${n}`);
    if (!f.points.size || c) { const l = [...f.lines.values()][0]; f.point(n, l && !f.is3D ? add(l.p, [0, r * (/khong (?:cat|giao)|ngoai/.test(g) ? 1.6 : 0.45), 0]) : [0, 0, 0]); }
    else { const xs = [...f.points.values()].map(q => q.p), prev = f.circles.at(-1); const d = prev?.name && f.len(prev.name, n); f.point(n, prev ? add(prev.c, [d ?? (/tiep xuc ngoai/.test(g) ? prev.r + r : (prev.r + r) * 0.75), 0, 0]) : add(mean(xs), [0, 0, 0])); }
    f.circles.push({ c: f.p(n), r, name: n, step: f.now }); return true;
  }, 1);

  /* Points relative to a circle */
  on('({PT})\\s*(?:nam\\s*)?(?:o\\s*)?(?:ben\\s*)?ngoai\\s*(?:duong tron)?\\s*(?:tam\\s*)?\\(?\\s*({PT})?', m => () => {
    if (f.has(m[1])) return true;
    const c = f.circles.find(q => q.name === m[2]) || (!m[2] && f.circles[0]);
    if (!c) return false;
    const d = c.name && f.len(c.name, m[1]);
    f.step(`Lấy điểm ${m[1]} nằm ngoài đường tròn`); f.point(m[1], add(c.c, [-(d > c.r ? d : c.r * 2.1), 0, 0])); return true;
  });
  on('tiep tuyen\\s*({PPL})', m => () => {
    let ok = true;
    for (const [a, b] of pairs(m[1])) {
      if (f.has(a, b)) { f.seg(a, b); continue; }
      const [x, y] = f.has(a) ? [a, b] : [b, a];
      if (!f.has(x)) { ok = false; continue; }
      const c = f.circles.find(q => dist(q.c, f.p(x)) > q.r + 1e-6);
      if (!c) {
        const k = f.circles.find(q => abs(dist(q.c, f.p(x)) - q.r) < 1e-6);
        if (!k) { ok = false; continue; }
        f.step(`Kẻ tiếp tuyến ${x}${y}`); f.point(y, add(f.p(x), mul(unit(cross(Z, sub(f.p(x), k.c))), k.r * 1.6 * (cross(Z, sub(f.p(x), k.c))[1] < -1e-6 ? -1 : 1))), { ray: /[xyzt]/.test(y) }); f.seg(x, y); if (k.name) f.right(x, k.name, y); continue;
      }
      const d = dist(c.c, f.p(x)), u = unit(sub(f.p(x), c.c)), v = cross(Z, u), h = c.r ** 2 / d, w = sqrt(c.r ** 2 - h * h);
      const two = [add(add(c.c, mul(u, h)), mul(v, -w)), add(add(c.c, mul(u, h)), mul(v, w))].sort((p, q) => q[1] - p[1]);
      const t = two.find(p => ![...f.points.values()].some(q => dist(q.p, p) < 1e-6));
      if (!t) { ok = false; continue; }
      f.step(`Kẻ tiếp tuyến ${x}${y}`); f.point(y, t); f.seg(x, y); if (c.name) { f.seg(c.name, y); f.right(y, x, c.name); }
    }
    return ok;
  });
  on("cat tuyen\\s*({PPP})", m => () => {
    const [a, d, e] = names(m[1]);
    if (!f.has(a)) return false;
    if (f.has(d, e)) return true;
    const c = f.circles.find(q => dist(q.c, f.p(a)) > q.r);
    if (!c) return false;
    const base = sub(c.c, f.p(a)), t = asin(c.r / norm(base)) * 0.5;
    const pts = lineCircle({ p: f.p(a), d: [base[0] * cos(t) - base[1] * sin(-t), base[0] * sin(-t) + base[1] * cos(t), 0] }, c).sort((p, q) => dist(p, f.p(a)) - dist(q, f.p(a)));
    f.step(`Kẻ cát tuyến ${a}${d}${e}`); f.point(d, pts[0]); f.point(e, pts[1]); f.seg(a, e); return true;
  });
  on('(?<![a-z])day\\s*(?:cung\\s*)?({PP})(?:\\s*(?:⊥|vuong goc)\\s*(?:voi\\s*)?{SIDE}({PP}))?', m => () => {
    const [a, b] = names(m[1]);
    if (f.has(a, b)) { f.seg(a, b); return true; }
    const c = f.circles[0], across = m[2] && names(m[2]);
    if (!c || (across && !f.has(...across))) return false;
    if (f.has(a) || f.has(b)) {
      // A chord from a known point needs a direction: only "perpendicular to ..." gives one.
      const [x, y] = f.has(a) ? [a, b] : [b, a];
      if (abs(dist(f.p(x), c.c) - c.r) > 1e-6) return false;
      if (!across) {
        const w = f.len(x, y), turn = w && w < 2 * c.r ? 2 * asin(w / 2 / c.r) : 1.9, v = sub(f.p(x), c.c), at = s => add(c.c, [v[0] * cos(s) - v[1] * sin(s), v[0] * sin(s) + v[1] * cos(s), 0]);
        f.step(`Vẽ dây ${a}${b}`); f.point(y, [turn, -turn].map(at).find(p => ![...f.points.values()].some(q => dist(q.p, p) < 0.4)) ?? at(turn * 0.8)); f.seg(x, y); return true;
      }
      const h = foot(f.p(x), f.p(across[0]), sub(f.p(across[1]), f.p(across[0])));
      const end = lineCircle({ p: h, d: sub(h, f.p(x)) }, c).find(p => dist(p, f.p(x)) > 1e-6);
      if (!end) return false;
      f.step(`Vẽ dây ${a}${b} ⊥ ${across.join('')}`); f.point(y, end); f.seg(x, y); return true;
    }
    const w = f.len(a, b), half = w && w < 2 * c.r ? asin(w / 2 / c.r) : rad(58);
    f.step(`Vẽ dây ${a}${b}`);
    [[a, -1], [b, 1]].forEach(([q, s]) => f.point(q, add(c.c, [s * c.r * sin(half), -c.r * cos(half), 0]))); f.seg(a, b); return true;
  });
  on('({PL})\\s*(?:(?:bat ky|bat ki|tuy y|di dong|di chuyen|chuyen dong|nam|la|mot|cac|diem|thay doi)\\s*)*(?:thuoc|tren|∈)\\s*(?:nua\\s*)?(?:(?:duong tron|cung(?: nho| lon)?)\\s*)+(?:tam\\s*)?(?:\\(?\\s*({PT})\\s*[^)a-zA-Z]*\\)?|({PP}))?|(?:tren|thuoc)\\s*(?:nua\\s*)?duong tron\\s*(?:\\(?\\s*({PT})[^)]*\\))?\\s*(?:lay|cho)\\s*(?:(?:cac|hai|ba|mot|diem)\\s*)*({PL})', m => () => {
    const c = f.circles.find(q => q.name && q.name === (m[2] || m[4])) || f.circles[0];
    if (!c) return false;
    const list = splitList(m[1] || m[5]).filter(q => !f.has(q));
    if (!list.length) return true;
    const used = [...f.points.values()].filter(q => abs(dist(q.p, c.c) - c.r) < 1e-6).map(q => q.p);
    const arc = m[3] && names(m[3]);
    f.step(`Lấy ${list.join(', ')} trên đường tròn`);
    list.forEach((q, i) => {
      let p;
      if (arc && f.has(...arc)) { const e = sub(mean(arc.map(z => f.p(z))), c.c), s = /lon/.test(m[0]) ? -1 : 1; const mid = norm(e) > 1e-6 ? unit(mul(e, s)) : [0, 1, 0]; const z = add(c.c, mul(mid, c.r)); p = add(c.c, mul(unit(sub(lerp(z, f.p(arc[0]), 0.3 + 0.2 * i), c.c)), c.r)); }
      else { const cand = [62, 125, 215, 325, 20, 165, 250, 290].map(d => add(c.c, [c.r * cos(rad(d)), c.r * sin(rad(d)), 0])); p = cand.find(z => used.every(k => dist(z, k) > c.r * 0.5)) || cand[i % 8]; }
      used.push(p); f.point(q, p);
    });
    return true;
  });

  /* Centres */
  on(`({PL})\\s*(?:lan luot\\s*)?la\\s*(?:cac\\s*)?(trong tam|truc tam|tam (?:cua\\s*)?(?:duong tron\\s*)?(?:ngoai|noi) tiep)\\s*(?:cua\\s*)?(?:cac\\s*)?((?:(?:tam giac|va|,|day)?\\s*{PPP}\\s*)*)`, m => () => centers(f, splitList(m[1]), m[2], m[3]));
  on('(trong tam|truc tam)\\s*({PT})\\s*(?:cua\\s*)?((?:tam giac\\s*)?{PPP})?', m => () => centers(f, [m[2]], m[1], m[3] || ''));
  on('(?<!duong tron\\s*|cau\\s*|(?:tron|cau)[^.,]{0,12} co\\s*)tam\\s*({PT})|({PT})\\s*la\\s*tam\\s*(?:cua\\s*)?(?:(?:day|hinh|mat)\\s*[a-z ]*)?({P}{4})?', m => () => {
    const n = m[1] || m[2];
    if (f.has(n)) return true;
    const q = (m[3] && names(m[3])) || f.solids.find(s => s.base)?.base || f.polygons.findLast?.(x => x.names.length >= 4)?.names;
    if (!q || !f.has(...q)) return false;
    f.step(`${n} là tâm của ${q.join('')}`); f.point(n, baseCenter(q.map(x => f.p(x))));
    if (q.length === 4) { f.seg(q[0], q[2]); f.seg(q[1], q[3]); }
    return true;
  }, 1);

  /* Midpoints and points on a line */
  on('({PL})\\s*(?:theo thu tu\\s*|lan luot\\s*)*la\\s*(?:cac\\s*)?trung diem\\s*(?:cua\\s*)?(?:cac\\s*)?({PPL})|trung diem\\s*({PT})\\s*(?:cua\\s*)?({PPL})', m => () => {
    const list = splitList(m[1] || m[3]), ps = pairs(m[2] || m[4]);
    let ok = true;
    list.forEach((n, i) => {
      const [a, b] = ps[i] || [];
      if (!a) return;
      if (f.has(n, a, b)) return;
      if (f.has(a, b)) { f.step(`${n} là trung điểm của ${a}${b}`); f.point(n, mean([f.p(a), f.p(b)])); f.seg(a, b); f.tick(a, n, 1 + i % 3); f.tick(n, b, 1 + i % 3); }
      else if (f.has(n) && (f.has(a) || f.has(b))) { const [u, v] = f.has(a) ? [a, b] : [b, a]; f.step(`Lấy ${v} sao cho ${n} là trung điểm của ${a}${b}`); f.point(v, sub(mul(f.p(n), 2), f.p(u))); f.seg(u, v); f.tick(u, n, 2); f.tick(n, v, 2); }
      else ok = false;
    });
    return ok;
  });
  // A length stated through another segment that is already on the figure, such as ME = MG.
  const borrowed = (a, n, list) => {
    for (const r of f.relations) for (const [u, v, k] of [[r.a, r.b, r.k], [r.b, r.a, 1 / r.k]]) if (key(...u) === key(a, n) && !v.some(q => list.includes(q) && !f.has(q))) return f.has(...v) ? k * dist(f.p(v[0]), f.p(v[1])) : null;
    return undefined;
  };
  const placeOn = (list, ps, opposite_) => () => {
    let ok = true, stepped = false;
    list.forEach((n, i) => {
      if (f.has(n)) return;
      const [a, b] = ps[i] || ps.at(-1);
      if (!f.has(a, b)) { ok = false; return; }
      const A = f.p(a), B = f.p(b), w = dist(A, B), lent = f.ratio(a, n, a, b) === undefined && !f.L.has(key(a, n)) ? borrowed(a, n, list) : undefined;
      if (lent === null && f.level < 2) { ok = false; return; }
      if (lent) f.setLen(a, n, lent);
      let t = f.ratio(a, n, a, b), k;
      if (opposite_) { t = f.L.has(key(a, n)) ? f.L.get(key(a, n)) / w : f.ratio(a, n, a, b) ?? 1; t = -t; }
      else if (t === undefined && (k = f.ratio(b, n, a, b))) t = 1 - k;
      else if (t === undefined && (k = f.ratio(a, n, n, b))) t = k / (1 + k);
      else if (t === undefined && f.L.has(key(a, n))) t = f.L.get(key(a, n)) / w;
      else if (t === undefined && f.L.has(key(b, n))) t = 1 - f.L.get(key(b, n)) / w;
      if (!stepped) { f.step(`Lấy ${list.join(', ')} trên ${opposite_ ? 'tia đối của tia ' : ''}${ps.map(q => q.join('')).join(', ')}`); stepped = true; }
      f.point(n, lerp(A, B, t ?? (() => { const same = list.filter((_, j) => key(...(ps[j] || ps.at(-1))) === key(a, b)); return same.length > 1 ? (same.indexOf(n) + 1) / (same.length + 1) : /[a-z]/.test(b) ? 0.5 : f.steps.filter(x => /^Lấy . trên/.test(x)).length > 1 && !/\/\/|song song|=/.test(g) ? 0.62 : 0.38; })()));
      f.setLen(a, n, dist(A, f.p(n))); f.setLen(b, n, dist(B, f.p(n)));
      if (t > 1 || t < 0) f.seg(t < 0 ? a : b, n, 'aux'); else f.seg(a, b);
    });
    return ok;
  };
  on('tia doi\\s*(?:cua\\s*)?tia\\s*({PP})\\s*,?\\s*(?:ta\\s*)?(?:lay|ve|chon|xac dinh)\\s*(?:(?:mot|diem)\\s*)*({PT})', m => placeOn([m[2]], pairs(m[1]), true));
  on('(?:tren|thuoc)\\s*(?!tia doi)({PPL})\\s*,?\\s*(?:ta\\s*)?(?:theo thu tu\\s*|lan luot\\s*)*(?:lay|chon|cho|ve)\\s*(?:theo thu tu\\s*|lan luot\\s*)*(?:(?:mot|cac|hai|diem)\\s*)*({PL})', m => placeOn(splitList(m[2]), pairs(m[1])));
  on('({PL})\\s*(?:(?:bat ky|bat ki|tuy y|nam|la|mot|cac|diem|di dong|di chuyen|theo thu tu|lan luot)\\s*)*(?:thuoc|∈|tren|giua)\\s*(?:cac\\s*)?({PPL})', m => {
    // In "AB ⊥ Oz tại H, B thuộc Oy" the first name belongs to the words before it.
    const list = splitList(m[1]);
    return placeOn(list.length > 1 && /(?<![a-z])(?:tai|o)\s*$/.test(g.slice(0, m.index)) && pairs(m[2]).length === 1 ? list.slice(1) : list, pairs(m[2]));
  }, 1);
  on('({PT})\\s*(?:la\\s*)?(?:diem\\s*)?doi xung\\s*(?:cua\\s*|voi\\s*)?({PT})\\s*qua\\s*(?:(?:diem|canh|duong thang|truc|doan)\\s*)*({PP}|{PT})', m => () => {
    if (f.has(m[1])) return true;
    const o = names(m[3]);
    if (!f.has(m[2], ...o)) return false;
    const p = f.p(m[2]), c = o.length === 1 ? f.p(o[0]) : foot(p, f.p(o[0]), sub(f.p(o[1]), f.p(o[0])));
    f.step(`${m[1]} đối xứng với ${m[2]} qua ${m[3]}`); f.point(m[1], sub(mul(c, 2), p)); f.seg(m[1], m[2], 'aux'); return true;
  });

  /* Heights, medians, bisectors */
  const cev = (kind, text, tri) => () => {
    const known = f.steps.length;
    let ok = true;
    for (const [x0, y0] of pairs(text)) {
      if (f.has(x0, y0)) { f.seg(x0, y0); continue; }
      const [x, y] = f.has(x0) ? [x0, y0] : [y0, x0];
      const line = f.has(x) && cevian(f, kind, x, tri);
      if (!line) { ok = false; continue; }
      if (/cao/.test(kind)) dropPerp(f, x, y, ...line.side);
      else { f.step(`Kẻ ${/tuyen/.test(kind) ? 'trung tuyến' : 'phân giác'} ${x}${y}`); f.point(y, line.to); f.seg(x, y); if (/tuyen/.test(kind)) { f.tick(line.side[0], y); f.tick(y, line.side[1]); } else line.side.forEach(q => f.marks.push({ type: 'angle', at: x, a: q, b: y, step: f.now })); }
    }
    return ok && (f.steps.length > known || true);
  };
  on('(duong cao|trung tuyen|phan giac)\\s*(?:trong\\s*)?(?:(?:la|lan luot la)\\s*)?({PPL})(?:\\s*(?:cua\\s*)?tam giac\\s*({PPP}))?', m => cev(m[1], m[2], m[3] && names(m[3])));
  on('({PPL})\\s*(?:lan luot\\s*)?la\\s*(?:(?:cac|hai|ba|tia|duong)\\s*)*(duong cao|cao|trung tuyen|phan giac)(?:[a-z ]*tam giac\\s*({PPP}))?', m => cev(m[2], m[1], m[3] && names(m[3])));

  /* Perpendiculars, projections and parallels */
  on('({PP})\\s*(?:⊥|vuong goc)\\s*(?:voi\\s*|xuong\\s*)?{SIDE}({PP})(?:\\s*(?:tai|o)\\s*({PT}))?', m => () => {
    const [a, b] = names(m[1]), [c, d] = names(m[2]), h = m[3];
    if (h && !f.has(h) && f.has(a, b, c, d)) { const r = intersect(f, m[1], m[2], [h]); if (r === true) f.right(h, a, c); return r; }
    if (h && ![a, b].includes(h) && !f.has(h)) return false;
    if (f.has(a, b)) { f.seg(a, b); if (f.has(c, d) && [c, d].includes(b) && abs(dot(sub(f.p(a), f.p(b)), sub(f.p(c), f.p(d)))) < 1e-6) f.right(b, a, b === c ? d : c); return true; }
    if (!f.has(c, d)) return false;
    const [x, y] = f.has(a) ? [a, b] : [b, a];
    if (!f.has(x)) return false;
    const where = g.match(rx(`(?<![A-Z'])${y}\\s*(?:thuoc|∈|tren|nam tren)\\s*{SIDE}({PP})`, ''))?.[1];
    const other = where && names(where);
    if (other && key(...other) !== key(c, d)) return f.has(...other) ? intersect(f, `qua ${x} vuong goc voi ${m[2]}`, where, [y]) : false;
    if (abs(norm(cross(sub(f.p(x), f.p(c)), sub(f.p(d), f.p(c))))) < 1e-7) {
      const n = flat(f, sub(f.p(d), f.p(c)));
      if (!n) return false;
      const l = f.len(x, y) ?? dist(f.p(c), f.p(d)) * 0.8;
      f.step(`Dựng ${x}${y} ⊥ ${m[2]}`); f.point(y, add(f.p(x), mul(unit(n), l)), { ray: /[xyzt]/.test(y) }); f.seg(x, y); f.right(x, y, x === c ? d : c); return true;
    }
    dropPerp(f, x, y, c, d); return true;
  });
  const toPlane = (x, y, plane) => {
    if (f.has(x, y)) { f.seg(x, y); return true; }
    if (!f.has(x, ...plane)) return false;
    const [a, b, c] = plane.map(q => f.p(q)), n = planeNormal([a, b, c]), p = f.p(x), h = sub(p, mul(n, dot(sub(p, a), n)));
    f.step(`${y} là hình chiếu của ${x} trên (${plane.join('')})`); f.point(y, h); f.seg(x, y);
    const o = plane.find(q => dist(f.p(q), h) > 1e-6); f.seg(y, o, 'aux'); if (dist(p, h) > 1e-6) f.right(y, x, o);
    return true;
  };
  on("({PP})\\s*(?:⊥|vuong goc)\\s*(?:voi\\s*)?(?:(?:mat phang|mat|mp)\\s*)*\\(({P}{3,6})\\)", m => () => { const [a, b] = names(m[1]); return f.has(a) ? toPlane(a, b, names(m[2])) : f.has(b) ? toPlane(b, a, names(m[2])) : false; });
  on("({PL})\\s*(?:theo thu tu\\s*|lan luot\\s*)*la\\s*(?:cac\\s*)?(?:hinh chieu|chan duong (?:vuong goc|cao))\\s*(?:vuong goc\\s*)?(?:(?:cua|ke tu|ha tu|tu)\\s*)?(?:diem\\s*|dinh\\s*)?({PT})\\s*(?:(?:tren|len|xuong|den)\\s*)*((?:{PPL}|(?:(?:mat phang|mat|mp|,|va)\\s*)*\\({P}{3,6}\\)\\s*)+)", m => () => {
    const list = splitList(m[1]);
    if (/\(/.test(m[3])) return list.every((n, i) => { const pl = [...m[3].matchAll(/\(([^)]*)\)/g)][i]; return !pl || toPlane(m[2], n, names(pl[1])); });
    const ps = pairs(m[3]);
    if (!f.has(m[2]) || !ps.every(q => f.has(...q))) return false;
    list.forEach((n, i) => { if (!f.has(n) && ps[i]) dropPerp(f, m[2], n, ...ps[i]); });
    return true;
  });
  on('({PP})\\s*(?://|song song(?:\\s*voi)?)\\s*{SIDE}({PP})', m => () => {
    const [a, b] = names(m[1]), o = names(m[2]);
    if (f.has(a, b)) { f.seg(a, b); return true; }
    if (!f.has(...o)) return false;
    const [x, y] = f.has(a) ? [a, b] : [b, a];
    if (!f.has(x)) return false;
    const where = g.match(rx(`(?<![A-Z'])${y}\\s*(?:thuoc|∈|tren|nam tren)\\s*{SIDE}({PP})`, ''))?.[1];
    if (where) return intersect(f, `qua ${x} song song voi ${m[2]}`, where, [y]);
    if (!/[xyzt]/.test(y)) return false;
    f.step(`Kẻ ${x}${y} // ${m[2]}`); f.point(y, add(f.p(x), mul(sub(f.p(o[1]), f.p(o[0])), 1.35)), { ray: true }); f.seg(x, y); return true;
  });

  collectLines(f, on, { lineOf, cevian, intersect, roundPolygon });
  collectConcurrent(f, on, { cevian, intersect });

  /* Intersections */
  on(`((?:${TARGET}(?:\\s*=\\s*{V}(?:\\s*cm)?)?{AND})+${TARGET})(?:\\s*=\\s*{V}(?:\\s*cm)?)?\\s*(?:lan luot\\s*)?(?:cat nhau|giao nhau|dong quy)\\s*(?:tai|o)\\s*(?:(?:cac|hai|diem)\\s*)*({PL})`, m => () => {
    const t = splitTargets(m[1]).slice(-2), list = splitList(m[2]);
    if (t.length < 2 || (list.length === 1 && f.has(list[0]))) return t.length >= 2;
    if (t.every(x => lineNames(x).length && !pairs(x).length) && !t.every(x => lineOf(f, x))) return false;
    return intersect(f, t[0], t[1], list);
  });
  on(`(${TARGET})\\s*,?\\s*(?:(?:lan luot|keo dai|theo thu tu|va|ta)\\s*)*(?:cat|giao)\\s*(?!nhau)(?:cac\\s*)?(${TARGET}(?:{AND}${TARGET})*)\\s*(?:(?:lan luot|theo thu tu)\\s*)*(?:tai|o)\\s*(?:(?:cac|hai|diem|thu hai|phan biet|la)\\s*)*({PL})((?:\\s*(?:,|va)?\\s*(?:va\\s*)?(?:cat\\s*)?${TARGET}\\s*(?:tai|o)\\s*(?:diem\\s*)?{PT})*)`, m => () => {
    let t = splitTargets(m[2]), list = splitList(m[3]);
    if (t.length === 1 && m[4]) { list = list.slice(0, 1); for (const x of m[4].matchAll(rx(`(${TARGET})\\s*(?:tai|o)\\s*(?:diem\\s*)?({PT})`))) { t.push(x[1]); list.push(x[2]); } }
    list = list.slice(0, max(2, t.length));
    if (list.every(n => f.has(n))) return true;
    const made = looseLine(f, m[1], t, list);
    if (made === false) return false;
    if (t.length === 1) return intersect(f, m[1], t[0], /duong tron|\(/.test(t[0] + m[1]) && !rx('^{PLANE}$', '').test(t[0].trim()) ? list.slice(0, 2) : list.slice(0, 1));
    let result = true;
    t.forEach((x, i) => { if (result === true && list[i] && !f.has(list[i])) result = intersect(f, m[1], x, [list[i]]); });
    return result;
  });
  on(`({PT})\\s*(?:la|=)\\s*giao\\s*(?:diem\\s*)?(?:cua\\s*)?(${TARGET})\\s*(?:va|voi|,)\\s*(${TARGET})|({PT})\\s*=\\s*(${TARGET})\\s*∩\\s*(${TARGET})|(${TARGET})\\s*∩\\s*(${TARGET})\\s*=\\s*({PT})`, m => () => {
    const n = m[1] || m[4] || m[9];
    return f.has(n) || intersect(f, m[2] || m[5] || m[7], m[3] || m[6] || m[8], [n]);
  });

  /* Plain segments */
  on('(?:noi|doan thang|doan)\\s*({PPL})', m => () => {
    let ok = true;
    for (const [a, b] of pairs(m[1])) {
      if (!f.points.size) { const l = f.len(a, b) ?? 6; f.step(`Vẽ đoạn thẳng ${a}${b}`); f.point(a, [0, 0, 0]); f.point(b, [l, 0, 0]); }
      if (f.has(a, b)) f.seg(a, b); else ok = false;
    }
    return ok;
  }, 1);
}

/** "Đường thẳng d cắt AB, AC..." leaves d free: choose a position that really meets every target. */
function looseLine(f, text, targets, found) {
  const name = lineNames(text.split(/song song|vuong goc|\/\/|⊥/)[0])[0], through = text.match(rx('(?:qua|tu)\\s*(?:diem\\s*)?({PT})\\s*(?:$|,?\\s*(?:ta\\s*)?(?:ke|ve|dung)\\s*(?:mot\\s*)?(?:duong thang|cat tuyen)\\s*(?:bat ky|bat ki|tuy y|thay doi)?\\s*$)', ''))?.[1];
  if (!name && !through) return true;
  if (name && f.lines.has(name)) return true;
  if (name && f.explicit.has(name)) return false;
  const start = through || (name && f.given.match(rx(`(?<![A-Za-z'])${name}\\)?\\s*(?:di\\s*)?qua\\s*(?:diem\\s*)?({PT})`, ''))?.[1]);
  if (start && !f.has(start)) return false;
  const plane = targets.map(t => f.planes.get(t.match(/\(\s*([^)\s]+)\s*\)/)?.[1])).find(Boolean);
  const circle = targets.map(t => /\(|duong tron/.test(t) && !plane ? circleOf(f, t, true) : null).find(Boolean);
  const refs = targets.map(t => /\(|duong tron/.test(t) ? null : lineOf(f, t));
  if (!plane && !circle && refs.some(r => !r)) return false;
  const l = plane ? { p: start ? f.p(start) : [0.3, 0, 0], d: [0.35, 0.1, 1] } : freeLine(f, start && f.p(start), refs, circle, circle && found.length === 2 ? f.len(...found) : 0);
  if (name) return defineLine(f, name, l.p, l.d, start ? `qua ${start}` : '');
  f.temp = { text, line: { ...l, from: start, name: `đường thẳng qua ${start}` } };
  return true;
}

function antipode(f, a, b) {
  const [x, y] = f.has(a) ? [a, b] : [b, a];
  const c = f.circles.find(q => abs(dist(q.c, f.p(x)) - q.r) < 1e-6);
  if (!c) return false;
  f.step(`Vẽ đường kính ${a}${b}`); f.point(y, sub(mul(c.c, 2), f.p(x))); f.seg(x, y); return true;
}

function centers(f, list, kind, text) {
  const tris = (text.match(rx('{PPP}')) || []).map(names);
  let ok = true;
  list.forEach((n, i) => {
    if (f.has(n)) return;
    const t = tris[i] || (tris.length ? null : f.solids[0]?.base?.length === 3 ? f.solids[0].base : f.polygons.find(q => q.names.length === 3)?.names);
    if (!t || !f.has(...t)) { ok = false; return; }
    const v = t.map(q => f.p(q)), o = circumcenter(...v);
    if (!o) { ok = false; return; }
    const c = /trong/.test(kind) ? mean(v) : /truc/.test(kind) ? sub(add(add(v[0], v[1]), v[2]), mul(o, 2)) : /ngoai/.test(kind) ? o : incenter(...v);
    const vi = /trong/.test(kind) ? 'trọng tâm' : /truc/.test(kind) ? 'trực tâm' : /ngoai/.test(kind) ? 'tâm đường tròn ngoại tiếp' : 'tâm đường tròn nội tiếp';
    f.step(`${n} là ${vi} tam giác ${t.join('')}`); f.point(n, c); t.forEach((q, j) => { f.seg(q, t[(j + 1) % 3]); f.seg(n, q, 'aux'); });
    if (/noi/.test(kind) && !f.is3D) f.circles.push({ c, r: dist(c, foot(c, v[0], sub(v[1], v[0]))), name: n, step: f.now });
    if (/ngoai/.test(kind) && !f.is3D) f.circles.push({ c, r: dist(c, v[0]), name: n, step: f.now });
  });
  return ok;
}

function roundPolygon(f, n, inside, name) {
  if (!f.has(...n) || f.is3D) return false;
  const v = n.map(q => f.p(q)), c = inside ? incenter(...v.slice(0, 3)) : circumcenter(...v.slice(0, 3));
  if (!c) return false;
  const center = inside && v.length === 4 ? mean(v) : c, r = inside ? dist(center, foot(center, v[0], sub(v[1], v[0]))) : dist(c, v[0]);
  if (inside ? v.some((p, i) => abs(dist(center, foot(center, p, sub(v[(i + 1) % v.length], p))) - r) > 1e-6) : v.some(p => abs(dist(center, p) - r) > 1e-6)) return 'không có đường tròn như vậy với dữ kiện này';
  if (f.circles.some(q => dist(q.c, center) < 1e-6 && abs(q.r - r) < 1e-6)) return true;
  const label = name && !f.has(name) ? name : null;
  f.step(`Vẽ đường tròn ${inside ? 'nội tiếp' : 'ngoại tiếp'} ${n.join('')}`);
  if (label) f.point(label, center);
  f.circles.push({ c: center, r, name: label || name, step: f.now }); return true;
}

function drawShape(f, s, n) {
  if (new Set(n).size !== n.length) return false;
  const known = n.filter(q => f.has(q)), type = n.length;
  const title = type === 3 ? `tam giác ${n.join('')}${s.kind ? ` ${KIND_VI[s.kind]}${s.at ? ` tại ${s.at[0]}` : ''}` : ''}` : type === 4 ? `${QUAD_VI[s.kind.replace(' noi tiep', '')] || 'tứ giác'} ${n.join('')}` : `${polygonName(type)} đều ${n.join('')}`;
  if (known.length === type) { f.poly(n, false); return true; }
  const put = pts => { f.step(`Vẽ ${title}`); n.forEach((q, i) => f.point(q, pts[i])); f.poly(n); rightMarks(f, s, n); return true; };
  if (!known.length) {
    if (type === 3) {
      const dia = f.given.match(rx('duong kinh\\s*({PP})', ''));
      const d = dia && names(dia[1]);
      const cirName = f.given.slice(s.end).match(rx('^[^.;\\n]{0,45}?noi tiep\\s*(?:trong\\s*)?(?:duong tron)?\\s*(?:tam\\s*)?\\(?\\s*({PT})(?:\\s*;\\s*({V}))?', ''));
      const shape = cirName && d && d.every(q => n.includes(q)) && !/vuong/.test(s.kind) ? { ...s, kind: 'vuong', at: [n.find(q => !d.includes(q))] } : s;
      const side = f.param('canh');
      if (side && /deu/.test(s.kind)) f.setLen(n[0], n[1], side.v);
      let pts = solveTriangle(f, n, shape);
      const circle = cirName && f.circles.find(c => c.name === cirName[1]);
      if (circle) { const o = circumcenter(...pts), k = circle.r / dist(o, pts[0]); pts = pts.map(p => add(circle.c, mul(sub(p, o), k))); }
      else if (f.points.size) pts = pts.map(p => add(p, [max(...[...f.points.values()].map(q => q.p[0])) + 2, 0, 0]));
      return put(pts);
    }
    const inCircle = type === 4 && s.kind === 'tu giac' && /noi tiep/.test(f.given.slice(s.end, s.end + 30));
    let pts = solveBase(f, n, inCircle ? { ...s, kind: 'tu giac noi tiep' } : s, f.param('canh'));
    if (f.points.size) pts = pts.map(p => add(p, [max(...[...f.points.values()].map(q => q.p[0])) + 2, 0, 0]));
    return put(pts);
  }
  const others = [...f.points].filter(([q]) => !n.includes(q)).map(([, q]) => q.p);
  if (type === 3 && known.length === 2) {
    if (!s.kind) return false;
    const [a, b] = known, w = dist(f.p(a), f.p(b)), saved = new Map(f.L);
    for (const q of n) for (const r of n) if (q !== r && !(known.includes(q) && known.includes(r))) f.L.delete(key(q, r));
    f.setLen(a, b, w);
    const pts = solveTriangle(f, n, s); f.L = saved;
    const at = q => pts[n.indexOf(q)], c = n.find(q => !known.includes(q)), k = w / dist(at(a), at(b));
    const u = unit(sub(at(b), at(a))), v = sub(at(c), at(a)), along = dot(v, u) * k, up = norm(cross(v, u)) * k;
    const U = unit(sub(f.p(b), f.p(a))); let N = cross(Z, U);
    if (others.length && dot(sub(mean(others), f.p(a)), N) > 0) N = mul(N, -1);
    if (/(?:nam|ve|vao|phia|ben)\s*(?:o\s*|ben\s*|phia\s*)?trong/.test(f.given.slice(max(0, s.index - 40), s.end + 30).split(/[.\n]/).find(x => /tam giac/.test(x)) || '')) N = mul(N, -1);
    f.step(`Dựng ${title}`); f.point(c, add(add(f.p(a), mul(U, along)), mul(N, up))); f.poly(n); rightMarks(f, s, n); return true;
  }
  if (type === 4 && known.length === 3 && /vuong|chu nhat|thoi|binh hanh/.test(s.kind) && !/thang/.test(s.kind)) {
    const i = n.findIndex(q => !f.has(q)), at = j => f.p(n[(i + j) % 4]);
    f.step(`Dựng ${title}`); f.point(n[i], sub(add(at(1), at(3)), at(2))); f.poly(n); return true;
  }
  if (type === 4 && known.length === 2 && /hinh vuong|chu nhat/.test(s.kind)) {
    const i = [0, 1, 2, 3].find(j => f.has(n[j], n[(j + 1) % 4]));
    if (i === undefined) return false;
    const a = n[i], b = n[(i + 1) % 4], d = sub(f.p(b), f.p(a)); let N = [-d[1], d[0], 0];
    if (others.length && dot(sub(mean(others), f.p(a)), N) > 0) N = mul(N, -1);
    if (/chu nhat/.test(s.kind)) N = mul(N, 0.65);
    f.step(`Dựng ${title}`); f.point(n[(i + 2) % 4], add(f.p(b), N)); f.point(n[(i + 3) % 4], add(f.p(a), N)); f.poly(n); return true;
  }
  return false;
}

function rightMarks(f, s, n) {
  if (n.length === 3 && /vuong/.test(s.kind)) { const at = s.at?.[0] && n.includes(s.at[0]) ? s.at[0] : n[0], o = n.filter(q => q !== at); f.right(at, ...o); }
  if (n.length === 4 && /hinh vuong|chu nhat/.test(s.kind)) n.forEach((q, i) => f.right(q, n[(i + 1) % 4], n[(i + 3) % 4]));
  if (n.length === 4 && /thang vuong/.test(s.kind) || (n.length === 4 && /thang/.test(s.kind) && s.at?.length)) (s.at || []).forEach(q => { const i = n.indexOf(q); if (i >= 0) f.right(q, n[(i + 1) % 4], n[(i + 3) % 4]); });
  if (n.length === 3 && /can|deu/.test(s.kind)) { const at = s.at?.[0] && n.includes(s.at[0]) ? s.at[0] : n[0]; n.filter(q => q !== at).forEach(q => f.tick(at, q)); if (/deu/.test(s.kind)) f.tick(...n.filter(q => q !== at)); }
}

function runStatements(f) {
  f.statements.sort((a, b) => a.index - b.index);
  f.temp = null;
  const pending = new Set(f.statements), failed = [];
  for (let level = 0; level < 3;) {
    let done = false;
    for (const s of pending) {
      if (s.prio > level) continue;
      f.level = level;
      const r = s.run();
      if (r === false) continue;
      pending.delete(s); done = true;
      if (typeof r === 'string') failed.push(`“${s.text}”: ${r}.`);
      break;
    }
    level = done ? 0 : level + 1;
  }
  // The same words often match a loose and a precise rule; only report text nobody understood.
  const ok = f.statements.filter(s => !pending.has(s));
  for (const s of pending) if (s.text && !ok.some(o => o.index < s.end && o.end > s.index)) failed.push(`Chưa dựng được: “${s.text}”.`);
  failed.slice(0, 5).forEach(x => f.warn(x));
}

function buildSections(f) {
  const solid = f.solids.find(s => s.type === 'poly');
  if (!solid || !/thiet dien|mat cat|cat (?:hinh|khoi)|(?:mat phang|mp)[^.]{0,40}cat/.test(f.text)) return;
  const faceKeys = solid.faces.map(q => [...q].sort().join());
  const planes = [];
  for (const m of f.text.matchAll(rx('(?:mat phang|mp)\\s*(?:\\([^)]*\\)\\s*)?(?:di\\s*)?qua\\s*(?:(?:trung diem|diem)\\s*)*({PT})\\s*(?:cua\\s*{SIDE}{PP}\\s*)?(?:va\\s*)?(?:song song|//)\\s*(?:voi\\s*)?(?:(?:mat phang|mat|mp)\\s*)*(day|\\({P}{3,6}\\))'))) {
    const q = m[2] === 'day' ? solid.base : names(m[2]);
    if (f.has(m[1], ...q)) planes.push({ p: f.p(m[1]), n: planeNormal(q.map(x => f.p(x))), text: `qua ${m[1]} song song (${q.join('')})` });
  }
  if (!planes.length) for (const m of f.text.matchAll(rx("(?:(?:mat phang|mp)\\s*)?\\(({P}{3,6})\\)|(?:mat phang|mp)\\s*(?:di\\s*)?qua\\s*(?:(?:ba|cac|diem)\\s*)*({PT}(?:{AND}{PT}){2})"))) {
    const q = names(m[1] || m[2]);
    if (!f.has(...q) || faceKeys.includes([...q].sort().join()) || q.every(x => solid.base.includes(x))) continue;
    const pts = q.map(x => f.p(x)), nv = planeNormal(pts);
    if (norm(nv) < 0.5 || solid.faces.some(face => face.every(x => abs(dot(sub(f.p(x), pts[0]), nv)) < 1e-7))) continue;
    planes.push({ p: pts[0], n: nv, text: `(${q.join('')})` });
  }
  const plane = planes[0];
  if (!plane) { if (/thiet dien/.test(f.text)) f.warn('Chưa xác định được mặt phẳng cắt. Hãy viết dạng: “thiết diện cắt bởi mặt phẳng (MNP)”.'); return; }
  const hits = [], put = x => { if (!hits.some(y => dist(x, y) < 1e-6)) hits.push(x); };
  for (const face of solid.faces) face.forEach((q, i) => {
    const a = f.p(q), b = f.p(face[(i + 1) % face.length]), x = dot(sub(a, plane.p), plane.n), y = dot(sub(b, plane.p), plane.n);
    if (abs(x) < 1e-7) put(a); if (abs(y) < 1e-7) put(b);
    if (x * y < -1e-14) put(lerp(a, b, x / (x - y)));
  });
  if (hits.length < 3) { f.warn('Mặt phẳng đã cho không tạo thành thiết diện là đa giác.'); return; }
  const c = mean(hits), u = unit(sub(hits[0], c)), v = cross(plane.n, u);
  hits.sort((a, b) => Math.atan2(dot(sub(a, c), v), dot(sub(a, c), u)) - Math.atan2(dot(sub(b, c), v), dot(sub(b, c), u)));
  f.step(`Thiết diện tạo bởi mặt phẳng ${plane.text} là ${polygonName(hits.length)}`);
  f.sections.push({ pts: hits, step: f.now, outline: true });
}

function finish(f) {
  Object.assign(f, { figureLines: finishLines(f) });
  // Every pair of known points mentioned anywhere is worth a line, including those in the question.
  const last = f.now;
  const spoken = new Set(pairs(f.given).map(q => key(...q)));
  for (const [a, b] of pairs(f.text)) if (f.has(a, b) && !f.segments.some(s => key(s.a, s.b) === key(a, b))) f.seg(a, b, spoken.has(key(a, b)) ? 'main' : 'aux');
  for (const m of f.text.matchAll(rx("(?:tam giac|tu giac|\\()\\s*({P}{3,4})(?![A-Z'·;])"))) { const n = names(m[1]); if (f.has(...n)) n.forEach((q, i) => f.seg(q, n[(i + 1) % n.length], 'aux')); }
  const seg = f.segments.map(s => ({ ...s, p: f.p(s.a), q: f.p(s.b) })).filter(s => dist(s.p, s.q) > 1e-7);
  const onSeg = (x, s) => { const t = footT(x, s.p, sub(s.q, s.p)); return t > -1e-7 && t < 1 + 1e-7 && dist(x, foot(x, s.p, sub(s.q, s.p))) < 1e-6; };
  f.segments = seg.filter((s, i) => !seg.some((o, j) => {
    if (i === j || !onSeg(s.p, o) || !onSeg(s.q, o)) return false;
    if (s.style === 'accent') return false;
    return dist(o.p, o.q) > dist(s.p, s.q) + 1e-7 || j < i;
  }));
  for (const { n, v } of f.angleLabels) {
    let [a, at, b] = n;
    if (n.length === 1) { at = n[0]; const q = f.polygons.find(x => x.names.includes(at)); if (!q) continue; const i = q.names.indexOf(at), l = q.names.length; a = q.names[(i + 1) % l]; b = q.names[(i + l - 1) % l]; }
    if (f.has(a, at, b) && !f.marks.some(m => m.type === 'right' && m.at === at)) f.marks.push({ type: v === 90 ? 'right' : 'angle', at, a, b, text: `${v}°`, step: last });
  }
  f.labels = f.labels.filter((l, i, all) => f.has(l.a, l.b) && all.findIndex(o => key(o.a, o.b) === key(l.a, l.b)) === i).map(l => {
    const real = dist(f.p(l.a), f.p(l.b)), want = f.value(l.text.replace(/\s*(?:cm|dm|mm|m)$/, ''));
    return { ...l, p: f.p(l.a), q: f.p(l.b), step: last, off: abs(real - want) > 0.02 * want };
  });
  // Triangles inside circles of a stated radius may be similar to, not equal to, the given data.
  if (f.labels.some(l => l.off)) f.warn('Một số số đo chỉ ghi chú trên hình; hình vẽ không theo đúng tỉ lệ các số đo đó.');
  f.marks = f.marks.filter((m, i, all) => (m.type === 'tick' ? f.has(m.a, m.b) : m.o || f.has(m.at, m.a, m.b)) && (m.type !== 'right' || all.findIndex(o => o.type === 'right' && o.at === m.at && (!m.o || o.o === m.o) && (f.is3D ? o.a === m.a : true)) === i))
    .map(m => { const o = m.at ? f.p(m.at) : m.o; return { ...m, o, p: m.wayA ? add(o, mul(unit(m.wayA), 2)) : f.p(m.a), q: m.way ? add(o, mul(unit(m.way), 2)) : m.q || f.p(m.b) }; });
  const missing = [...new Set(f.given.match(/[A-Z](?:'+|\d)?/g) || [])].filter(n => !f.has(n) && !f.planeList.includes(n) && !f.circles.some(c => c.name === n) && !/^[RVS]$/.test(n) && !rx(`(?:mat phang|mp|cau)\\s*\\(\\s*${n}\\s*\\)`, '').test(f.given));
  if (f.points.size && missing.length) f.warn(`Chưa dựng được điểm ${missing.join(', ')}. Hãy viết rõ hơn điểm này nằm ở đâu.`);
  // A right-angle sign must never contradict the drawing.
  f.marks = f.marks.filter(m => m.type !== 'right' || dist(m.p, m.o) > 1e-6 && abs(dot(unit(sub(m.p, m.o)), unit(sub(m.q, m.o)))) < 1e-4);
}

/** Turns a Vietnamese geometry statement into plain drawable data. */
export function buildFigure(input) {
  let f = construct(input, false);
  // "Tính thể tích khối chóp S.ABCD có..." puts all the data inside the question itself.
  if (!f.points.size && !f.lines.size && f.given !== f.text) f = construct(input, true);
  if (!f.points.size && !f.lines.size && !f.planes.size) f.warn(/[A-Z]{3}/.test(f.text) ? 'Chưa nhận ra hình trong nội dung này. Hãy bắt đầu bằng loại hình, ví dụ “Cho tam giác ABC…”.' : 'Chưa nhận ra hình. Hãy ghi loại hình và viết tên điểm bằng CHỮ IN HOA, ví dụ “tam giác ABC”.');
  const { is3D, points, segments, polygons, circles, solids, sections, marks, labels, steps, warnings } = f;
  return {
    is3D, lines: f.figureLines.lines, planes: f.figureLines.planes, segments, circles, sections, marks, labels, steps, warnings,
    points: [...points].map(([name, v]) => ({ name, ...v })),
    polygons: polygons.filter(q => q.fill).map(q => ({ ...q, pts: q.names.map(n => f.p(n)) })),
    solids: solids.map(s => s.faces ? { ...s, faces: s.faces.map(q => q.map(n => f.p(n))) } : s),
  };
}

function construct(input, whole) {
  const f = new Figure(input);
  if (whole) { f.given = f.text; f.value = makeValue(f.text); }
  const declared = declareNames(f.src, f.given);
  f.bisectors = new Map(); f.extra = [];
  f.lineList = declared.lines; f.planeList = declared.planes;
  f.greater = [...f.given.matchAll(rx('({PP})\\s*([<>])\\s*({PP})'))].map(m => m[2] === '>' ? [names(m[1]), names(m[3])] : [names(m[3]), names(m[1])]);
  readMeasures(f);
  for (const m of f.given.matchAll(rx('(?:goc|∠)\\s*({PT})\\s*(?:la\\s*(?:goc\\s*)?)?tu(?![a-z])(?!\\s*(?:diem|dinh|{PT}))'))) if (f.angle('', m[1], '') === undefined) f.angles.set(m[1], 115);
  const shapes = readShapes(f);
  deriveFromAltitude(f, shapes);
  buildSolids(f, shapes);
  if (f.solids.length) f.planeList = [];
  else if (f.planeList.length || /cheo nhau/.test(f.given)) { f.is3D = true; f.abstract = true; buildPlanes(f); }
  collect(f, shapes);
  runStatements(f);
  if (f.is3D) buildSections(f);
  finish(f);
  return f;
}
