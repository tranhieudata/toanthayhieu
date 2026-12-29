// Lays a figure from the server out in pixels: points, labels and curves.
const PADDING = 26;

export function functionValue(item, x) {
  const poly = coefficients => coefficients.reduceRight((sum, value) => sum * x + value, 0);
  if (item.kind === 'poly') return poly(item.coefficients);
  if (item.kind === 'rational') { const below = poly(item.denominator); return Math.abs(below) < 1e-9 ? NaN : poly(item.numerator) / below; }
  const run = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, log: Math.log, sqrt: Math.sqrt, abs: Math.abs }[item.kind];
  return run ? item.a * run(item.b * x + item.c) + item.d : NaN;
}

export function figureExtent(figure) {
  if (figure.range) { const [xMin, xMax, yMin, yMax] = figure.range; return { xMin, xMax, yMin, yMax }; }
  const xs = [], ys = [];
  const take = ([x, y]) => { xs.push(x); ys.push(y); };
  figure.points.forEach(point => take([point.x, point.y]));
  figure.segments.forEach(segment => { take(segment.a); take(segment.b); });
  figure.circles.forEach(({ center: [x, y], r, arc, flat }) => {
    if (arc) arc.forEach(take); else { take([x - r, y - r * flat]); take([x + r, y + r * flat]); }
    if (arc) {
      const [from, to] = arc.map(point => Math.atan2(point[1] - y, point[0] - x));
      const sweep = (to - from + Math.PI * 2) % (Math.PI * 2) || Math.PI * 2;
      for (let i = 1; i < 16; i += 1) { const angle = from + sweep * i / 16; take([x + r * Math.cos(angle), y + r * Math.sin(angle)]); }
    }
  });
  return { xMin: Math.min(...xs), xMax: Math.max(...xs), yMin: Math.min(...ys), yMax: Math.max(...ys) };
}

export function figureSize(figure, maxWidth) {
  const { xMin, xMax, yMin, yMax } = figureExtent(figure);
  const w = Math.min(320, maxWidth);
  const scale = (w - PADDING * 2) / Math.max(xMax - xMin, 1e-6);
  const free = figure.range && !figure.circles.length;
  return { w, h: Math.round(Math.max(150, Math.min(free ? 260 : 300, (yMax - yMin) * scale + PADDING * 2))) };
}

export function figureProjector(figure, w, h) {
  const { xMin, xMax, yMin, yMax } = figureExtent(figure);
  const width = Math.max(xMax - xMin, 1e-6), height = Math.max(yMax - yMin, 1e-6);
  let sx = (w - PADDING * 2) / width, sy = (h - PADDING * 2) / height;
  // Only plain graphs may be stretched; anything with a circle or an angle keeps its proportions.
  if (!figure.range || figure.circles.length || figure.angles.length || figure.rightAngles.length) sx = sy = Math.min(sx, sy);
  const left = (w - width * sx) / 2, top = (h - height * sy) / 2;
  return { sx, sy, project: ([x, y]) => [left + (x - xMin) * sx, top + (yMax - y) * sy], extent: { xMin, xMax, yMin, yMax } };
}

export function functionPath(item, { project, extent }) {
  const { xMin, xMax, yMin, yMax } = extent, steps = 240, margin = (yMax - yMin) * 0.04;
  let path = '', previous = null;
  for (let i = 0; i <= steps; i += 1) {
    const x = xMin + (xMax - xMin) * i / steps, y = functionValue(item, x);
    const visible = Number.isFinite(y) && y >= yMin - margin && y <= yMax + margin;
    // A jump across the whole view is an asymptote, not part of the curve.
    const joined = visible && previous !== null && Math.abs(y - previous) < (yMax - yMin) * 0.7;
    if (visible) { const [px, py] = project([x, y]); path += `${joined ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`; }
    previous = visible ? y : null;
  }
  return path;
}

// Puts the name of a point on the side where no line leaves it.
export function labelOffset(point, figure) {
  const same = ([x, y]) => Math.abs(x - point.x) < 1e-3 && Math.abs(y - point.y) < 1e-3;
  const directions = [];
  const away = ([x, y]) => directions.push(Math.atan2(y - point.y, x - point.x));
  for (const { a, b } of figure.segments) {
    if (same(a)) away(b); else if (same(b)) away(a);
    else {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const off = Math.abs((b[0] - a[0]) * (point.y - a[1]) - (b[1] - a[1]) * (point.x - a[0])) / (length || 1);
      const inside = (point.x - a[0]) * (point.x - b[0]) + (point.y - a[1]) * (point.y - b[1]) < 0;
      if (off < length * 0.004 && inside) { away(a); away(b); }
    }
  }
  // The little square of a right angle takes up room too.
  for (const [a, vertex, b] of figure.rightAngles) {
    if (!same(vertex)) continue;
    const side = ([x, y]) => { const angle = Math.atan2(y - point.y, x - point.x); return [Math.cos(angle), Math.sin(angle)]; };
    const [[ax, ay], [bx, by]] = [side(a), side(b)];
    directions.push(Math.atan2(ay + by, ax + bx));
  }
  for (const { center, r } of figure.circles) {
    const [dx, dy] = [center[0] - point.x, center[1] - point.y];
    if (Math.abs(Math.hypot(dx, dy) - r) < r * 0.01) { const angle = Math.atan2(dy, dx); directions.push(angle, angle + Math.PI / 2.2, angle - Math.PI / 2.2); }
  }
  if (!directions.length) return [0.7, 0.7];
  const sorted = directions.map(angle => (angle + Math.PI * 2) % (Math.PI * 2)).sort((a, b) => a - b);
  let best = { gap: -1, angle: 0 };
  sorted.forEach((angle, index) => {
    const next = index + 1 < sorted.length ? sorted[index + 1] : sorted[0] + Math.PI * 2;
    if (next - angle > best.gap + 1e-6) best = { gap: next - angle, angle: (angle + next) / 2 };
  });
  return [Math.cos(best.angle), Math.sin(best.angle)];
}
