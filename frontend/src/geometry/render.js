// Turns a figure into an SVG string. No WebGL and no 3D library: hidden lines are found by
// casting a ray through each (convex) solid, which costs well under a millisecond per frame.
import { add, sub, mul, dot, cross, norm, dist, unit, lerp, mean } from './vec.js';

const W = 800, H = 600;
const { sin, cos, sqrt, PI, abs, min, max, hypot } = Math;
export const THEMES = {
  light: { bg: '#ffffff', line: '#1f2a44', aux: '#4a5b80', accent: '#d9480f', face: [91, 141, 239], shade: [35, 74, 158], section: '#ff8a3d', label: '#111827', value: '#b3261e', mark: '#c2410c', halo: '#ffffff', circle: '#0f766e' },
  dark: { bg: '#19191c', line: '#e8ecf6', aux: '#a9b7d6', accent: '#ffb057', face: [104, 151, 245], shade: [45, 74, 140], section: '#ff9b54', label: '#ffffff', value: '#ffda45', mark: '#ffb057', halo: '#19191c', circle: '#5eead4' },
};
const num = x => (Math.round(x * 10) / 10).toString();
const escape = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function camera({ yaw, pitch }) {
  const v = [cos(pitch) * sin(yaw), -cos(pitch) * cos(yaw), sin(pitch)], r = [cos(yaw), sin(yaw), 0];
  return { v, r, u: cross(v, r) };
}

/** Points that must stay inside the picture. */
function extent(fig) {
  const out = [...fig.points.map(p => p.p), ...(fig.lines || []).flatMap(l => [l.p, l.q]), ...(fig.planes || []).flatMap(q => q.pts)];
  const ring = (c, r) => { for (let i = 0; i < 8; i++) out.push(add(c, [r * cos(i * PI / 4), r * sin(i * PI / 4), 0])); };
  fig.circles.forEach(c => ring(c.c, c.r));
  fig.solids.forEach(s => { if (s.type === 'sphere') { ring(s.c, s.r); out.push(add(s.c, [0, 0, s.r]), sub(s.c, [0, 0, s.r])); } });
  return out.length ? out : [[0, 0, 0]];
}

/** Work that does not depend on the viewing angle; done once for each figure. */
export function prepare(fig) {
  const pts = extent(fig), lo = [0, 1, 2].map(i => min(...pts.map(p => p[i]))), hi = [0, 1, 2].map(i => max(...pts.map(p => p[i])));
  const center = mul(add(lo, hi), 0.5), radius = max(1e-6, ...pts.map(p => dist(p, center)));
  const scale = fig.is3D ? 258 / radius : min((W - 130) / max(1e-6, hi[0] - lo[0]), (H - 120) / max(1e-6, hi[1] - lo[1]));
  const eps = radius * 1e-3;
  const solids = [...fig.solids, ...(fig.planes || [])].map(s => {
    if (s.type !== 'poly') return s;
    const inside = mean(s.faces.flat());
    const planes = s.faces.map(f => { let n = unit(cross(sub(f[1], f[0]), sub(f[2], f[0]))); if (dot(n, sub(inside, f[0])) > 0) n = mul(n, -1); return { n, d: dot(n, f[0]), pts: f }; });
    return { ...s, planes };
  });
  return { fig, center, radius, scale, eps, solids };
}

/** True when the solid lies between p and the viewer. */
function covers(s, p, v, eps) {
  if (s.type === 'plate') {
    const k = dot(s.n, v), t = abs(k) < 1e-9 ? 0 : dot(sub(s.pts[0], p), s.n) / k;
    if (t <= eps * 2) return false;
    const q = sub(add(p, mul(v, t)), s.pts[0]), a = dot(q, s.u), b = dot(q, s.v);
    return a > 0 && b > 0 && a < dist(s.pts[0], s.pts[1]) && b < dist(s.pts[0], s.pts[3]);
  }
  let lo = eps * 0.5, hi = Infinity;
  if (s.type === 'poly') {
    for (const { n, d } of s.planes) {
      const a = dot(n, v), b = d - eps - dot(n, p);
      if (abs(a) < 1e-9) { if (b <= 0) return false; } else if (a > 0) hi = min(hi, b / a); else lo = max(lo, b / a);
      if (lo >= hi) return false;
    }
    return hi - lo > eps * 0.5;
  }
  const q = sub(p, s.c);
  if (s.type === 'sphere') {
    const r = s.r - eps, b = dot(q, v), c = dot(q, q) - r * r, D = b * b - c;
    return D > 0 && -b + sqrt(D) > eps;
  }
  const k = (s.r2 - s.r1) / s.h, r0 = s.r1 - eps;
  if (abs(v[2]) < 1e-9) { if (q[2] <= eps || q[2] >= s.h - eps) return false; }
  else { const x = (eps - q[2]) / v[2], y = (s.h - eps - q[2]) / v[2]; lo = max(lo, min(x, y)); hi = min(hi, max(x, y)); }
  if (lo >= hi) return false;
  const m = r0 + k * q[2], a = v[0] ** 2 + v[1] ** 2 - (k * v[2]) ** 2, b = q[0] * v[0] + q[1] * v[1] - m * k * v[2], c = q[0] ** 2 + q[1] ** 2 - m * m;
  hi = min(hi, 1e6);
  const cuts = [lo, hi], D = b * b - a * c;
  if (abs(a) > 1e-9 && D > 0) for (const t of [(-b - sqrt(D)) / a, (-b + sqrt(D)) / a]) if (t > lo && t < hi) cuts.push(t);
  else if (abs(a) <= 1e-9 && abs(b) > 1e-9) { const x = -c / (2 * b); if (x > lo && x < hi) cuts.push(x); }
  cuts.sort((x, y) => x - y);
  for (let i = 1; i < cuts.length; i++) { const t = (cuts[i] + cuts[i - 1]) / 2; if (cuts[i] - cuts[i - 1] > eps * 0.5 && a * t * t + 2 * b * t + c < 0) return true; }
  return false;
}

/** Splits a curve [0,1] -> space into visible and hidden stretches. */
function runs(curve, hidden, n) {
  const out = [];
  let from = 0, state = hidden(curve(0.5 / n));
  for (let i = 1; i < n; i++) {
    const s = hidden(curve((i + 0.5) / n));
    if (s === state) continue;
    let a = (i - 0.5) / n, b = (i + 0.5) / n;
    for (let j = 0; j < 7; j++) { const m = (a + b) / 2; if (hidden(curve(m)) === state) a = m; else b = m; }
    out.push([from, (a + b) / 2, state]); from = (a + b) / 2; state = s;
  }
  out.push([from, 1, state]);
  return out;
}

/** Picks an angle where points and edges do not sit on top of each other. */
export function bestView(fig) {
  if (!fig.is3D) return { yaw: 0, pitch: PI / 2 };
  const pitch = fig.planes?.length ? 0.42 : 0.33, solid = fig.solids.find(s => s.type === 'poly');
  if (!solid) return { yaw: 0.45, pitch };
  const names = new Map(fig.points.map(p => [p.name, p.p]));
  const verts = [...names.values()], size = max(...verts.map(p => dist(p, verts[0]))) || 1;
  let best = null;
  for (let i = 0; i < 48; i++) {
    const yaw = i * PI / 24 + 0.03, { r, u, v } = camera({ yaw, pitch }), P = verts.map(p => [dot(p, r), dot(p, u)]);
    let gap = Infinity, tight = 0;
    const note = d => { d /= size; gap = min(gap, d); tight += max(0, 0.07 - d); };
    P.forEach((a, x) => P.forEach((b, y) => { if (x < y) note(hypot(a[0] - b[0], a[1] - b[1])); }));
    for (const s of fig.segments) {
      const a = [dot(s.p, r), dot(s.p, u)], b = [dot(s.q, r), dot(s.q, u)], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
      verts.forEach((p, k) => {
        const along = dot(sub(p, s.p), sub(s.q, s.p)) / dot(sub(s.q, s.p), sub(s.q, s.p));
        if (norm(sub(p, lerp(s.p, s.q, along))) < 1e-6 * size) return;
        const t = max(0, min(1, ((P[k][0] - a[0]) * dx + (P[k][1] - a[1]) * dy) / l2));
        note(hypot(P[k][0] - a[0] - t * dx, P[k][1] - a[1] - t * dy));
      });
    }
    const near = cos(yaw - 0.45) * 0.03;
    // Section faces and vertical planes read best when they are not seen edge-on.
    const open = fig.sections.reduce((z, s) => z + abs(dot(unit(cross(sub(s.pts[1], s.pts[0]), sub(s.pts[2], s.pts[0]))), v)) * 0.12, 0);
    const wide = P.map(p => p[0]), spread = (max(...wide) - min(...wide)) / size * 0.07;
    const score = spread + min(gap, 0.07) * 1.2 - tight * 0.25 + near + open;
    if (!best || score > best.score) best = { yaw, score };
  }
  return { yaw: best.yaw, pitch };
}

/**
 * view: { yaw, pitch, zoom, progress, faces, values, hidden }, progress counts construction steps.
 * Returns the inside of an <svg viewBox="0 0 800 600">.
 */
export function draw(scene, view, themeName = 'light') {
  const { fig, center, scale, eps, solids } = scene, C = THEMES[themeName] || THEMES.light;
  const { v, r, u } = camera(fig.is3D ? view : { yaw: 0, pitch: PI / 2 });
  const k = scale * (view.zoom || 1), px = p => { const q = sub(p, center); return [W / 2 + dot(q, r) * k, H / 2 - dot(q, u) * k]; };
  const ts = view.textScale || 1; // larger lettering when the picture is shown small
  const progress = view.progress ?? Infinity, shown = step => max(0, min(1, progress - (step ?? 1) + 1));
  const fade = step => { const s = shown(step); return s >= 1 ? '' : ` opacity="${s.toFixed(2)}"`; };
  const poly = pts => pts.map(p => px(p).map(num).join(',')).join(' ');
  const blockers = solids.filter(s => !s.ghost && shown(s.step) > 0.5);
  const isHidden = p => blockers.some(s => covers(s, p, v, eps));
  const back = [], front = [], fills = [], top = [];
  const lightDir = unit(add(add(mul(v, 0.55), mul(r, -0.55)), mul(u, 0.75)));
  const tone = n => { const t = max(0, min(1, 0.5 + 0.5 * dot(n, lightDir))); return `rgb(${C.face.map((x, i) => Math.round(C.shade[i] + (x - C.shade[i]) * t)).join(',')})`; };

  const stroke = (curve, n, { color, width, step, dash }) => {
    const s = shown(step);
    if (s <= 0) return;
    const parts = blockers.length ? runs(curve, isHidden, n) : [[0, 1, false]];
    for (let [a, b, hid] of parts) {
      if (a >= s) break;
      b = min(b, s);
      const count = n <= 40 ? 1 : max(2, Math.ceil((b - a) * n)), pts = [];
      for (let i = 0; i <= count; i++) pts.push(px(curve(a + (b - a) * i / count)).map(num).join(','));
      if (hid && view.hidden === false) continue;
      (hid ? back : front).push(`<polyline points="${pts.join(' ')}" stroke="${color}" stroke-width="${hid ? width * 0.72 : width}"${hid ? ' stroke-dasharray="7 6" opacity=".8"' : dash ? ' stroke-dasharray="7 6"' : ''}/>`);
    }
  };
  const circle = (c, rad, opt, a0 = 0, a1 = 2 * PI) => stroke(t => add(c, [rad * cos(a0 + (a1 - a0) * t), rad * sin(a0 + (a1 - a0) * t), 0]), 96, opt);

  /* Surfaces */
  const defs = [];
  solids.forEach((s, index) => {
    const f = fade(s.step);
    if (shown(s.step) <= 0) return;
    if (s.type === 'plate') {
      if (view.faces !== false) fills.push([0, `<polygon points="${poly(s.pts)}" fill="${tone(dot(s.n, v) > 0 ? s.n : mul(s.n, -1))}" fill-opacity=".28"${f}/>`]);
      s.pts.forEach((p, i) => { const q = s.pts[(i + 1) % 4]; stroke(t => lerp(p, q, t), 32, { color: C.line, width: 1.6, step: s.step }); });
      return;
    }
    if (s.type === 'poly') {
      if (view.faces !== false) for (const p of s.planes) fills.push([dot(p.n, v) > 0 ? 1 : 0, `<polygon points="${poly(p.pts)}" fill="${tone(p.n)}" fill-opacity="${dot(p.n, v) > 0 ? 0.3 : 0.14}"${f}/>`]);
      return;
    }
    const id = `g${themeName}${index}`, [rf, gf, bf] = C.face, hex = (a, b) => `rgb(${[rf, gf, bf].map((x, i) => Math.round(x * a + C.shade[i] * (1 - a) + b)).join(',')})`;
    if (s.type === 'sphere') {
      const [x, y] = px(s.c), R = s.r * k, o = s.ghost ? 0.4 : 1;
      defs.push(`<radialGradient id="${id}" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="${hex(1, 60)}" stop-opacity="${0.25 * o}"/><stop offset=".6" stop-color="${hex(0.9, 0)}" stop-opacity="${0.35 * o}"/><stop offset="1" stop-color="${hex(0.1, 0)}" stop-opacity="${0.6 * o}"/></radialGradient>`);
      if (view.faces !== false) fills.push([1, `<circle cx="${num(x)}" cy="${num(y)}" r="${num(R)}" fill="url(#${id})"${f}/>`]);
      front.push(`<circle cx="${num(x)}" cy="${num(y)}" r="${num(R)}" stroke="${C.circle}" stroke-width="2"${f}/>`);
      // The equator hides only behind its own sphere.
      const st = shown(s.step), pt = t => add(s.c, [s.r * cos(t), s.r * sin(t), 0]);
      if (st >= 1) for (const near of [true, false]) {
        const mid = Math.atan2(v[1], v[0]) + (near ? 0 : PI), line = Array.from({ length: 49 }, (_, i) => pt(mid - PI / 2 + PI * i / 48));
        (near ? front : back).push(`<polyline points="${poly(line)}" stroke="${C.circle}" stroke-width="${near ? 1.6 : 1.2}"${near ? '' : ' stroke-dasharray="7 6" opacity=".8"'}/>`);
      }
      return;
    }
    // Cylinder, cone and frustum: outline generators where the surface normal is square to the view.
    const flat = hypot(v[0], v[1]), phi = Math.atan2(v[1], v[0]), c = -(s.r1 - s.r2) * v[2] / (s.h * max(flat, 1e-9));
    const at = (a, z, q) => add(s.c, [q * cos(a), q * sin(a), z]);
    const ring = (z, q) => Array.from({ length: 48 }, (_, i) => at(i * PI / 24, z, q));
    const outline = hull([...ring(0, s.r1), ...(s.r2 ? ring(s.h, s.r2) : [at(0, s.h, 0)])].map(px));
    const xs = outline.map(p => p[0]);
    defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(min(...xs))}" x2="${num(max(...xs))}" y1="0" y2="0"><stop offset="0" stop-color="${hex(0.35, 0)}" stop-opacity=".5"/><stop offset=".32" stop-color="${hex(1, 55)}" stop-opacity=".24"/><stop offset="1" stop-color="${hex(0, 0)}" stop-opacity=".58"/></linearGradient>`);
    if (view.faces !== false) {
      fills.push([1, `<polygon points="${outline.map(p => p.map(num).join(',')).join(' ')}" fill="url(#${id})"${f}/>`]);
      const capZ = v[2] > 0 ? [s.h, s.r2] : [0, s.r1];
      if (capZ[1]) fills.push([1, `<polygon points="${poly(ring(...capZ))}" fill="${tone([0, 0, Math.sign(v[2])])}" fill-opacity=".28"${f}/>`]);
    }
    if (abs(c) < 1) for (const a of [phi + Math.acos(c), phi - Math.acos(c)]) {
      const p = at(a, 0, s.r1), q = at(a, s.h, s.r2);
      const [x1, y1] = px(p), [x2, y2] = px(q);
      front.push(`<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="${C.line}" stroke-width="2.4"${f}/>`);
    }
  });
  fig.polygons.forEach(q => { if (!fig.is3D && view.faces !== false && shown(q.step) > 0) fills.push([0, `<polygon points="${poly(q.pts)}" fill="rgb(${C.face.join(',')})" fill-opacity=".13"${fade(q.step)}/>`]); });
  fig.sections.forEach(s => {
    if (shown(s.step) <= 0) return;
    fills.push([0.5, `<polygon points="${poly(s.pts)}" fill="${C.section}" fill-opacity=".5"${fade(s.step)}/>`]);
    if (s.outline) s.pts.forEach((p, i) => { const q = s.pts[(i + 1) % s.pts.length]; stroke(t => lerp(p, q, t), 32, { color: C.accent, width: 3, step: s.step }); });
  });

  /* Lines */
  fig.circles.forEach(c => {
    const opt = { color: c.rim ? C.line : C.circle, width: 2.2, step: c.step };
    if (c.half) { const a = Math.atan2(c.half[1][1] - c.c[1], c.half[1][0] - c.c[0]); circle(c.c, c.r, opt, a, a + PI); } else circle(c.c, c.r, opt);
  });
  (fig.lines || []).forEach(l => stroke(t => lerp(l.p, l.q, t), 32, { color: C.line, width: 2.3, step: l.step }));
  fig.segments.forEach(s => stroke(t => lerp(s.p, s.q, t), 32, { color: s.style === 'accent' ? C.accent : s.style === 'aux' ? C.aux : C.line, width: s.style === 'aux' ? 1.8 : 2.5, step: s.step, dash: s.style === 'aux' && !fig.is3D }));

  /* Signs */
  const markSize = 15 * ts / k;
  fig.marks.forEach(m => {
    if (shown(m.step) < 1) return;
    const line = (pts, w = 1.5) => top.push(`<polyline points="${pts}" stroke="${C.mark}" stroke-width="${w}"/>`);
    if (m.type === 'right') {
      const a = mul(unit(sub(m.p, m.o)), min(markSize, dist(m.p, m.o) / 3)), b = mul(unit(sub(m.q, m.o)), min(markSize, dist(m.q, m.o) / 3));
      line(poly([add(m.o, a), add(add(m.o, a), b), add(m.o, b)]));
    } else if (m.type === 'angle') {
      const a = unit(sub(m.p, m.o)), b = unit(sub(m.q, m.o)), w = Math.acos(max(-1, min(1, dot(a, b))));
      if (w < 0.01 || w > 3.13) return;
      const dir = t => add(mul(a, sin((1 - t) * w) / sin(w)), mul(b, sin(t * w) / sin(w))), rad = markSize * 1.7;
      line(poly(Array.from({ length: 13 }, (_, i) => add(m.o, mul(dir(i / 12), rad)))));
      if (m.text && view.values !== false) { const [x, y] = px(add(m.o, mul(dir(0.5), rad + 19 * ts / k))); top.push(text(x, y, m.text, 16, C.value, false)); }
    } else if (!fig.is3D) {
      const [x1, y1] = px(m.p), [x2, y2] = px(m.q), l = hypot(x2 - x1, y2 - y1) || 1, dx = (x2 - x1) / l, dy = (y2 - y1) / l;
      for (let i = 0; i < m.n; i++) { const o = (i - (m.n - 1) / 2) * 5, x = (x1 + x2) / 2 + dx * o, y = (y1 + y2) / 2 + dy * o; line(`${num(x - dy * 6)},${num(y + dx * 6)} ${num(x + dy * 6)},${num(y - dx * 6)}`); }
    }
  });
  function text(x, y, value, size, color, italic = true) {
    return `<text x="${num(x)}" y="${num(y)}" font-size="${num(size * ts)}" fill="${color}" stroke="${C.halo}" stroke-width="4" paint-order="stroke" stroke-linejoin="round"${italic ? ' font-style="italic"' : ''} font-weight="600" text-anchor="middle" dominant-baseline="central">${escape(value)}</text>`;
  }

  /* Names and measures */
  const P = fig.points.map(p => px(p.p)), mid = px(center);
  const segs = [...fig.segments, ...(fig.lines || [])].filter(s => shown(s.step) > 0).map(s => [px(s.p), px(s.q)]);
  fig.points.forEach((p, i) => {
    if (shown(p.step) <= 0) return;
    const [x, y] = P[i], dirs = [];
    for (const [a, b] of segs) {
      const l = hypot(b[0] - a[0], b[1] - a[1]) || 1, t = ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l / l;
      if (t < -0.01 || t > 1.01 || abs((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) / l > 3) continue;
      if (t * l > 8) dirs.push([(a[0] - b[0]) / l, (a[1] - b[1]) / l]);
      if ((1 - t) * l > 8) dirs.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]);
    }
    const ox = x - mid[0], oy = y - mid[1], ol = hypot(ox, oy) || 1;
    let dx, dy;
    if (fig.is3D) {
      // Smooth while turning: lean away from the attached edges and from the centre.
      dx = ox / ol * 0.8 - dirs.reduce((z, d) => z + d[0], 0); dy = oy / ol * 0.8 - dirs.reduce((z, d) => z + d[1], 0) + 0.05;
      const l = hypot(dx, dy) || 1; dx /= l; dy /= l;
    } else {
      let best = -Infinity;
      for (let a = 0; a < 24; a++) {
        const cx = cos(a * PI / 12), cy = sin(a * PI / 12), clear = min(1.2, ...dirs.map(d => Math.acos(max(-1, min(1, d[0] * cx + d[1] * cy)))));
        const score = clear + 0.25 * (cx * ox + cy * oy) / ol;
        if (score > best) { best = score; dx = cx; dy = cy; }
      }
    }
    if (!p.ray) top.push(`<circle cx="${num(x)}" cy="${num(y)}" r="3.6" fill="${C.line}" stroke="${C.halo}" stroke-width="1"${fade(p.step)}/>`);
    if (shown(p.step) > 0.4 && !p.silent) top.push(text(x + dx * 19 * ts, y + dy * 19 * ts, p.name, 23, C.label));
  });
  (fig.lines || []).forEach(l => {
    if (shown(l.step) <= 0.4) return;
    const a = px(l.p), b = px(l.q), w = hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = -(b[1] - a[1]) / w, ny = (b[0] - a[0]) / w;
    if (ny > 0) { nx = -nx; ny = -ny; }
    const x = b[0] - (b[0] - a[0]) / w * 14, y = b[1] - (b[1] - a[1]) / w * 14;
    // xy and xx' carry one letter at each end, d and a a single one.
    const two = /^([a-z])([a-z]'?)$/.exec(l.name) || /^([a-z]')([a-z]')$/.exec(l.name);
    top.push(text(x + nx * 17 * ts, y + ny * 17 * ts, two ? two[2] : l.name, 22, C.label));
    if (two) top.push(text(a[0] + (b[0] - a[0]) / w * 14 + nx * 17 * ts, a[1] + (b[1] - a[1]) / w * 14 + ny * 17 * ts, two[1], 22, C.label));
  });
  (fig.planes || []).forEach(q => { if (q.name && shown(q.step) > 0.4) { const [x, y] = px(q.labelAt); top.push(text(x, y, q.name, 22, C.label)); } });
  if (view.values !== false) fig.labels.forEach(l => {
    if (progress < fig.steps.length) return;
    const a = px(l.p), b = px(l.q), w = hypot(b[0] - a[0], b[1] - a[1]);
    if (w < 34) return;
    // Step aside when a named point already occupies the middle.
    const at = [0.5, 0.3, 0.7].find(t => P.every(q => hypot(q[0] - a[0] - (b[0] - a[0]) * t, q[1] - a[1] - (b[1] - a[1]) * t) > 24 * ts)) ?? 0.5;
    const x = a[0] + (b[0] - a[0]) * at, y = a[1] + (b[1] - a[1]) * at; let nx = -(b[1] - a[1]) / w, ny = (b[0] - a[0]) / w;
    if (nx * (x - mid[0]) + ny * (y - mid[1]) < 0) { nx = -nx; ny = -ny; }
    top.push(text(x + nx * 19 * ts, y + ny * 17 * ts, l.text, 17, C.value, false));
  });

  fills.sort((a, b) => a[0] - b[0]);
  const lowFills = fills.filter(f => f[0] < 1).map(f => f[1]).join(''), highFills = fills.filter(f => f[0] >= 1).map(f => f[1]).join('');
  return `<defs>${defs.join('')}</defs><g stroke="none">${lowFills}</g><g fill="none" stroke-linecap="round" stroke-linejoin="round">${back.join('')}</g><g>${highFills}</g><g fill="none" stroke-linecap="round" stroke-linejoin="round">${front.join('')}</g><g fill="none" font-family="Cambria, 'Times New Roman', serif">${top.join('')}</g>`;
}

function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => { const h = []; for (const q of list) { while (h.length > 1 && turn(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}

export const svgDocument = (scene, view, theme = 'light') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${THEMES[theme].bg}"/>${draw(scene, { ...view, progress: undefined, textScale: 1 }, theme)}</svg>`;
