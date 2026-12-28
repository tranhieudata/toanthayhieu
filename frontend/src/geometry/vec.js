export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => norm(sub(a, b));
export const unit = a => { const n = norm(a); return n < 1e-12 ? [0, 0, 0] : mul(a, 1 / n); };
export const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
export const mean = list => mul(list.reduce(add, [0, 0, 0]), 1 / list.length);
export const rad = deg => deg * Math.PI / 180;

/** Parameter of the foot of p on the line a + t.d */
export const footT = (p, a, d) => dot(sub(p, a), d) / dot(d, d);
export const foot = (p, a, d) => add(a, mul(d, footT(p, a, d)));

/** Intersection of two lines in space; null when parallel or skew. */
export function meet(p, d, q, e) {
  const n = cross(d, e), nn = dot(n, n);
  if (nn < 1e-10 * dot(d, d) * dot(e, e)) return null;
  const w = sub(q, p);
  const x = add(p, mul(d, dot(cross(w, e), n) / nn)), y = add(q, mul(e, dot(cross(w, d), n) / nn));
  return dist(x, y) < 1e-6 * (1 + norm(w)) ? x : null;
}

export function circumcenter(a, b, c) {
  const u = sub(b, a), v = sub(c, a), n = cross(u, v), nn = dot(n, n);
  if (nn < 1e-12) return null;
  return add(a, mul(add(mul(cross(v, n), dot(u, u)), mul(cross(n, u), dot(v, v))), 1 / (2 * nn)));
}

export function incenter(a, b, c) {
  const x = dist(b, c), y = dist(c, a), z = dist(a, b);
  return mul(add(add(mul(a, x), mul(b, y)), mul(c, z)), 1 / (x + y + z));
}

/** Centre equidistant from every point, or null when no such sphere exists. */
export function circumsphere(points) {
  const [a, b] = points;
  for (let i = 2; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
    const c = points[i], d = points[j], center = circumcenter(a, b, c);
    if (!center) continue;
    const n = cross(sub(b, a), sub(c, a)), side = dot(sub(d, a), n);
    if (Math.abs(side) < 1e-9) continue;
    // |center + t.n - a|^2 = |center + t.n - d|^2
    const t = (dot(sub(center, d), sub(center, d)) - dot(sub(center, a), sub(center, a))) / (2 * dot(sub(d, a), n));
    const o = add(center, mul(n, t)), r = dist(o, a);
    return points.every(p => Math.abs(dist(o, p) - r) < 1e-6 * r) ? { c: o, r } : null;
  }
  return null;
}
