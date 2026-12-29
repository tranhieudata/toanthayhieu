// Turns a construction ("H is the foot from A to BC") into coordinates. The AI only
// describes the construction; positions are computed here so that they are exact.
const EPS = 1e-9;
const LIMITS = { points: 40, segments: 80, circles: 12, marks: 30, functions: 6 };

const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
const mul = (p, k) => [p[0] * k, p[1] * k];
const dot = (p, q) => p[0] * q[0] + p[1] * q[1];
const cross = (p, q) => p[0] * q[1] - p[1] * q[0];
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const fail = message => { throw new Error(message); };

function foot(p, a, b) {
  const d = sub(b, a);
  if (dot(d, d) < EPS) fail('đường thẳng có hai điểm trùng nhau');
  return add(a, mul(d, dot(sub(p, a), d) / dot(d, d)));
}

function intersect(a, b, c, d) {
  const u = sub(b, a), v = sub(d, c), det = cross(u, v);
  if (Math.abs(det) < EPS) fail('hai đường thẳng song song không cắt nhau');
  return add(a, mul(u, cross(sub(c, a), v) / det));
}

function circumcenter(a, b, c) {
  const u = sub(b, a), v = sub(c, a), det = 2 * cross(u, v);
  if (Math.abs(det) < EPS) fail('ba điểm thẳng hàng');
  const uu = dot(u, u), vv = dot(v, v);
  return add(a, [(v[1] * uu - u[1] * vv) / det, (u[0] * vv - v[0] * uu) / det]);
}

function incenter(a, b, c) {
  const [x, y, z] = [dist(b, c), dist(c, a), dist(a, b)];
  return mul(add(add(mul(a, x), mul(b, y)), mul(c, z)), 1 / (x + y + z));
}

function rotate(p, o, degrees) {
  const angle = degrees * Math.PI / 180, d = sub(p, o);
  return add(o, [d[0] * Math.cos(angle) - d[1] * Math.sin(angle), d[0] * Math.sin(angle) + d[1] * Math.cos(angle)]);
}

function lineCircle(a, b, o, t, k) {
  const h = foot(o, a, b), r = dist(o, t), rest = r * r - dot(sub(h, o), sub(h, o));
  if (rest < -EPS) fail('đường thẳng không cắt đường tròn');
  const d = sub(b, a), step = mul(d, Math.sqrt(Math.max(rest, 0)) / Math.hypot(...d));
  const found = [sub(h, step), add(h, step)].sort((p, q) => dist(p, a) - dist(q, a));
  // When A is already on the circle, the point asked for is the other one.
  return dist(found[0], a) < 1e-6 ? found[1] : found[k];
}

function circleCircle(o, t, q, s, k) {
  const r = dist(o, t), R = dist(q, s), d = dist(o, q);
  if (d < EPS || d > r + R + EPS || d < Math.abs(r - R) - EPS) fail('hai đường tròn không cắt nhau');
  const along = (r * r - R * R + d * d) / (2 * d), height = Math.sqrt(Math.max(r * r - along * along, 0));
  const u = mul(sub(q, o), 1 / d);
  return add(add(o, mul(u, along)), mul([-u[1], u[0]], k ? -height : height));
}

const OPS = {
  midpoint: [2, ([a, b]) => mul(add(a, b), 0.5)],
  ratio: [2, ([a, b], { t }) => add(a, mul(sub(b, a), t))],
  foot: [3, ([p, a, b]) => foot(p, a, b)],
  intersect: [4, ([a, b, c, d]) => intersect(a, b, c, d)],
  bisector: [3, ([a, b, c]) => add(b, mul(sub(c, b), dist(a, b) / (dist(a, b) + dist(a, c))))],
  centroid: [3, ([a, b, c]) => mul(add(add(a, b), c), 1 / 3)],
  circumcenter: [3, ([a, b, c]) => circumcenter(a, b, c)],
  incenter: [3, ([a, b, c]) => incenter(a, b, c)],
  orthocenter: [3, ([a, b, c]) => intersect(a, foot(a, b, c), b, foot(b, a, c))],
  reflectPoint: [2, ([p, o]) => sub(mul(o, 2), p)],
  reflectLine: [3, ([p, a, b]) => sub(mul(foot(p, a, b), 2), p)],
  parallelogram: [3, ([a, b, c]) => sub(add(a, c), b)],
  rotate: [2, ([p, o], { angle }) => rotate(p, o, angle)],
  tangent: [3, ([p, o, t], { k }) => {
    const r = dist(o, t), d = dist(o, p);
    if (d <= r + EPS) fail('điểm nằm trong đường tròn nên không có tiếp tuyến');
    const angle = Math.acos(r / d) * 180 / Math.PI;
    return add(o, mul(sub(rotate(p, o, k ? -angle : angle), o), r / d));
  }],
  lineCircle: [4, ([a, b, o, t], { k }) => lineCircle(a, b, o, t, k)],
  circleCircle: [4, ([o, t, q, s], { k }) => circleCircle(o, t, q, s, k)],
};

const list = (value, limit, name) => {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > limit) fail(`danh sách ${name} không hợp lệ`);
  return value;
};
const number = (value, name, limit = 1e4) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limit) fail(`${name} phải là một số`);
  return value;
};
const text = value => (typeof value === 'string' ? value.replace(/\$/g, '').trim().slice(0, 24) : '');
const round = value => Math.round(value * 1e4) / 1e4;
const angleAt = (a, v, b) => {
  const p = sub(a, v), q = sub(b, v), size = Math.hypot(...p) * Math.hypot(...q);
  if (size < EPS) fail('góc có hai điểm trùng nhau');
  return Math.acos(Math.max(-1, Math.min(1, dot(p, q) / size))) * 180 / Math.PI;
};

function resolveFunction(item) {
  const numbers = (value, name) => {
    const values = list(value, 8, name);
    if (!values.length) fail(`thiếu ${name}`);
    return values.map(entry => number(entry, name));
  };
  const base = { label: text(item.label), dashed: item.dashed === true };
  if (item.kind === 'poly') return { ...base, kind: 'poly', coefficients: numbers(item.coefficients, 'hệ số') };
  if (item.kind === 'rational') return { ...base, kind: 'rational', numerator: numbers(item.numerator, 'tử số'), denominator: numbers(item.denominator, 'mẫu số') };
  if (['sin', 'cos', 'tan', 'exp', 'log', 'sqrt', 'abs'].includes(item.kind)) {
    const [a = 1, b = 1, c = 0, d = 0] = [item.a, item.b, item.c, item.d].map(value => value == null ? undefined : number(value, 'hệ số hàm số'));
    return { ...base, kind: item.kind, a, b, c, d };
  }
  return fail('loại hàm số không hỗ trợ');
}

// Returns { figure, issues }; issues list marks that the construction does not satisfy.
function resolveFigure(spec) {
  if (!spec || typeof spec !== 'object') fail('mô tả hình không hợp lệ');
  const points = new Map();
  const at = name => points.get(name) || fail(`chưa dựng điểm ${String(name).slice(0, 12)}`);
  const shown = [];
  for (const item of list(spec.points, LIMITS.points, 'điểm')) {
    const name = text(item?.name);
    if (!name || points.has(name)) fail(`tên điểm "${name}" trống hoặc bị trùng`);
    let position;
    if (item.op) {
      const [count, build] = Object.hasOwn(OPS, item.op) ? OPS[item.op] : fail(`phép dựng ${text(item.op)} không hỗ trợ`);
      if (!Array.isArray(item.args) || item.args.length !== count) fail(`phép dựng ${item.op} cần ${count} điểm`);
      position = build(item.args.map(at), {
        t: item.op === 'ratio' ? number(item.t, 't') : 0,
        angle: item.op === 'rotate' ? number(item.angle, 'angle') : 0,
        k: item.k === 1 ? 1 : 0,
      });
    } else position = [number(item.x, `x của ${name}`), number(item.y, `y của ${name}`)];
    if (!position.every(value => Number.isFinite(value) && Math.abs(value) < 1e6)) fail(`không dựng được điểm ${name}`);
    points.set(name, position);
    if (item.hidden !== true) shown.push({ name, x: round(position[0]), y: round(position[1]) });
  }
  const issues = [];
  const xy = name => at(name).map(round);
  const pair = (value, name) => {
    if (!Array.isArray(value) || value.length !== 2 || dist(at(value[0]), at(value[1])) < EPS) fail(`${name} không hợp lệ`);
    return value;
  };

  const segments = list(spec.segments, LIMITS.segments, 'đoạn thẳng').map(item => {
    const [a, b] = pair([item?.a, item?.b], 'đoạn thẳng');
    return { a: xy(a), b: xy(b), dashed: item.dashed === true, extend: ['line', 'ray'].includes(item.extend) ? item.extend : '', label: text(item.label) };
  });
  const circles = list(spec.circles, LIMITS.circles, 'đường tròn').map(item => {
    const radius = item?.through ? dist(at(item.center), at(item.through)) : number(item?.r, 'bán kính');
    if (radius < EPS) fail('bán kính phải lớn hơn 0');
    const arc = Array.isArray(item.arc) && item.arc.length === 2 ? item.arc.map(xy) : null;
    const flat = item.flat == null ? 1 : Math.min(1, Math.max(0.1, number(item.flat, 'flat')));
    return { center: xy(item.center), r: round(radius), arc, flat, dashed: item.dashed === true };
  });
  const rightAngles = list(spec.rightAngles, LIMITS.marks, 'góc vuông').map(names => {
    if (!Array.isArray(names) || names.length !== 3) fail('góc vuông cần 3 điểm');
    // In a drawing of a solid the angle is not 90° on paper.
    const angle = angleAt(...names.map(at));
    if (spec.solid !== true && Math.abs(angle - 90) > 1) issues.push(`góc ${names.join('')} phải vuông nhưng đang là ${angle.toFixed(1)}°`);
    return names.map(xy);
  });
  const angles = list(spec.angles, LIMITS.marks, 'góc').map(item => {
    if (!Array.isArray(item?.points) || item.points.length !== 3) fail('góc cần 3 điểm');
    const label = text(item.label), given = /^(\d+(?:[.,]\d+)?)\s*°$/.exec(label);
    const actual = angleAt(...item.points.map(at));
    if (given && spec.solid !== true && Math.abs(actual - Number(given[1].replace(',', '.'))) > 3) {
      issues.push(`góc ${item.points.join('')} ghi ${label} nhưng đang là ${actual.toFixed(1)}°`);
    }
    return { points: item.points.map(xy), label };
  });
  const equalSegments = list(spec.equalSegments, LIMITS.marks, 'đoạn bằng nhau').map(group => {
    const pairs = list(group, 8, 'đoạn bằng nhau').map(value => pair(value, 'đoạn bằng nhau'));
    const lengths = pairs.map(([a, b]) => dist(at(a), at(b)));
    if (spec.solid !== true && Math.max(...lengths) > Math.min(...lengths) * 1.02) issues.push(`các đoạn ${pairs.map(value => value.join('')).join(', ')} phải bằng nhau`);
    return pairs.map(value => value.map(xy));
  });
  const functions = list(spec.functions, LIMITS.functions, 'hàm số').map(resolveFunction);
  let range = null;
  if (functions.length || spec.axes === true) {
    const given = spec.range || {};
    range = ['xMin', 'xMax', 'yMin', 'yMax'].map((key, index) => number(given[key] ?? [-5, 5, -5, 5][index], key, 200));
    if (range[1] - range[0] < 0.5 || range[3] - range[2] < 0.5) fail('khoảng hiển thị của hệ trục không hợp lệ');
  }
  if (!segments.length && !circles.length && !functions.length && !(range && shown.length)) fail('hình chưa có nét vẽ nào');
  return { figure: { points: shown, segments, circles, rightAngles, angles, equalSegments, functions, range }, issues };
}

module.exports = { resolveFigure };
