import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFigure } from '../src/geometry/build.js';
import { bestView, draw, prepare, svgDocument } from '../src/geometry/render.js';
import { EXAMPLES } from '../src/geometry/examples.js';
import { dist, dot, sub } from '../src/geometry/vec.js';

const at = (f, n) => f.points.find(p => p.name === n)?.p;
const len = (f, a, b) => dist(at(f, a), at(f, b));
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, `${x} != ${y}`);
const perp = (f, a, b, c, d) => near(dot(sub(at(f, b), at(f, a)), sub(at(f, d), at(f, c))), 0);

test('every example is understood and drawable from any angle', () => {
  for (const { title, text } of EXAMPLES) {
    const f = buildFigure(text), scene = prepare(f), view = bestView(f);
    assert.deepEqual(f.warnings, [], title);
    assert.ok(f.points.length, title);
    for (const pitch of [-1.5, 0, 0.33, 1.5]) for (const yaw of [0, 1, 4]) assert.doesNotMatch(draw(scene, { ...view, yaw, pitch }), /NaN|undefined|Infinity/, title);
    assert.match(svgDocument(scene, view), /^<svg .*<\/svg>$/s);
  }
});

test('right triangle keeps its measurements and foot of altitude', () => {
  const f = buildFigure('Cho tam giác ABC vuông tại A, AB = 6cm, AC = 8cm. Kẻ đường cao AH.');
  near(len(f, 'B', 'C'), 10); near(len(f, 'A', 'H'), 4.8); perp(f, 'A', 'H', 'B', 'C');
});

test('pyramid height follows the stated angle', () => {
  const f = buildFigure('Cho hình chóp S.ABCD có đáy là hình vuông cạnh a, SA ⊥ (ABCD), góc giữa SC và đáy bằng 45°.');
  assert.ok(f.is3D); near(len(f, 'S', 'A'), len(f, 'A', 'C')); perp(f, 'S', 'A', 'A', 'B');
});

test('section of a cube through three midpoints', () => {
  const f = buildFigure("Cho hình lập phương ABCD.A'B'C'D' cạnh 4. Gọi M, N, P lần lượt là trung điểm của AB, BC, DD'. Dựng thiết diện cắt bởi mặt phẳng (MNP).");
  assert.equal(f.sections[0].pts.length, 5);
});

test('LaTeX, missing accents and questions are accepted', () => {
  const f = buildFigure('Cho $\\triangle ABC$ có $\\widehat{BAC}=60^\\circ$, $AB=\\sqrt{3}$, $AC=\\frac{5}{2}$.');
  near(len(f, 'A', 'B'), Math.sqrt(3)); near(len(f, 'A', 'C'), 2.5);
  near(len(buildFigure('cho tam giac ABC deu canh 5'), 'A', 'B'), 5);
  assert.equal(buildFigure('Tính thể tích hình trụ có bán kính 2, chiều cao 5').solids[0].h, 5);
});

test('unclear or impossible text gives a message instead of a silent wrong picture', () => {
  assert.ok(buildFigure('xin chào').warnings.length);
  assert.ok(buildFigure('Cho tam giác ABC có AB = 2, AC = 3, BC = 9.').warnings.length);
  assert.ok(buildFigure('Cho tam giác ABC. Kẻ XY vuông góc với ZT tại K.').warnings.length);
  for (const t of ['', '(((', 'A'.repeat(4000), 'AB = '.repeat(800), 'AB, '.repeat(1000)]) { const s = performance.now(); buildFigure(t); assert.ok(performance.now() - s < 1500, `slow: ${t.slice(0, 8)}`); }
});

test('names in the picture cannot inject markup', () => {
  const f = buildFigure('Cho tam giác ABC có AB = 3<script>alert(1)</script>');
  assert.doesNotMatch(svgDocument(prepare(f), bestView(f)), /<script/);
});

test('the sample problems are drawn without a missing point', () => {
  const list = readFileSync(new URL('./geometry-corpus.txt', import.meta.url), 'utf8').trim().split(/\r?\n/);
  for (const text of list) {
    const f = buildFigure(text);
    assert.deepEqual(f.warnings, [], text);
    assert.doesNotMatch(draw(prepare(f), bestView(f)), /NaN|undefined|Infinity/, text);
  }
});

test('a named line and a point off it', () => {
  for (const text of ['dựng đường thẳng d điểm D nằm ngoài', 'Cho đường thẳng d và điểm D nằm ngoài đường thẳng d', 'Cho đường thẳng $d$, $D \\notin d$', 'Cho đường thẳng d, D ∉ d']) {
    const f = buildFigure(text), line = f.lines.find(l => l.name === 'd'), v = line && sub(at(f, 'D'), line.p), dir = line && sub(line.q, line.p);
    assert.ok(line, text);
    assert.ok(Math.sqrt(dot(v, v) - dot(v, dir) ** 2 / dot(dir, dir)) > 0.5, text);
  }
});

test('KaTeX altitudes are drawn perpendicular', () => {
  const f = buildFigure('Cho $\\triangle ABC$ nhọn. Kẻ $BD \\perp AC$ tại $D$, $CE \\perp AB$ tại $E$.');
  assert.deepEqual(f.warnings, []);
  perp(f, 'B', 'D', 'A', 'C'); perp(f, 'C', 'E', 'A', 'B');
});

test('a stated ratio of two sides is respected', () => {
  for (const kind of ['chữ nhật', 'bình hành']) { const f = buildFigure(`Cho hình ${kind} ABCD có AB = 2BC.`); near(len(f, 'A', 'B'), 2 * len(f, 'B', 'C')); }
  const f = buildFigure('Cho tam giác ABC. Các tia phân giác của các góc A, B, C cắt nhau tại I.');
  assert.equal(f.segments.filter(s => s.a === 'I' || s.b === 'I').length, 3);
});

test('a bisector ray needs no angle name, and parallels through it are drawn', () => {
  for (const text of ['Cho góc xOy, Oz là tia phân giác. Lấy A thuộc Ox. Đường thẳng qua A song song với Oy cắt Oz tại M. Đường thẳng qua M song song với Ox cắt Oy tại B.', 'Cho $\\widehat{xOy}$, tia phân giác $Oz$. Trên $Ox$ lấy $A$. Qua $A$ kẻ đường thẳng song song với $Oy$ cắt $Oz$ tại $M$. Qua $M$ kẻ đường thẳng song song với $Ox$ cắt $Oy$ tại $B$.']) {
    const f = buildFigure(text);
    assert.deepEqual(f.warnings, []);
    near(len(f, 'O', 'A'), len(f, 'A', 'M')); near(len(f, 'O', 'B'), len(f, 'O', 'A')); // a rhombus
  }
});

test('three bisectors, altitudes, medians or perpendicular bisectors meet at the right point', () => {
  const away = (f, p, a, b) => { const u = sub(at(f, b), at(f, a)), v = sub(at(f, p), at(f, a)); return Math.abs(u[0] * v[1] - u[1] * v[0]) / Math.hypot(...u); };
  let f = buildFigure('Cho $\\triangle ABC$ có $I$ là giao điểm ba đường phân giác. Qua $I$ vẽ đường thẳng song song với $BC$, cắt $AB$ tại $M$, cắt $AC$ tại $N$');
  assert.deepEqual(f.warnings, []);
  near(away(f, 'I', 'A', 'B'), away(f, 'I', 'B', 'C')); near(away(f, 'I', 'A', 'C'), away(f, 'I', 'B', 'C')); near(away(f, 'M', 'B', 'C'), away(f, 'N', 'B', 'C'));
  f = buildFigure('Cho tam giác ABC, H là giao điểm ba đường cao.'); perp(f, 'A', 'H', 'B', 'C'); perp(f, 'B', 'H', 'A', 'C'); assert.equal(f.lines.length, 3);
  for (const text of ['O là giao điểm ba đường trung trực', 'các đường trung trực của AB và AC cắt nhau tại O', 'đường trung trực của AB và đường trung trực của AC cắt nhau tại O']) {
    f = buildFigure(`Cho tam giác ABC, ${text}.`); near(len(f, 'O', 'A'), len(f, 'O', 'B')); near(len(f, 'O', 'A'), len(f, 'O', 'C')); assert.ok(f.lines.length >= 2, text);
  }
});

test('a perpendicular bisector is always visible', () => {
  for (const [text, a, b] of [['Vẽ đường trung trực của đoạn thẳng AB', 'A', 'B'], ['Cho tam giác ABC. Đường trung trực của BC cắt AC tại D.', 'B', 'C'], ['Đường thẳng d là trung trực của đoạn thẳng AB.', 'A', 'B'], ['Cho tam giác ABC, kẻ đường trung trực của BC', 'B', 'C']]) {
    const f = buildFigure(text), mid = at(f, a).map((x, i) => (x + at(f, b)[i]) / 2);
    assert.deepEqual(f.warnings, [], text);
    assert.ok(f.lines.some(l => { const d = sub(l.q, l.p), v = sub(mid, l.p); return Math.abs(dot(d, sub(at(f, b), at(f, a)))) < 1e-6 && Math.abs(d[0] * v[1] - d[1] * v[0]) < 1e-6; }), text);
  }
});

test('equal distances on two rays', () => {
  const f = buildFigure('Cho góc xOy. Trên tia Ox lấy điểm A, trên tia Oy lấy điểm B sao cho OA = OB.');
  assert.deepEqual(f.warnings, []); near(len(f, 'O', 'A'), len(f, 'O', 'B'));
});

test('two points equally far from the foot of a perpendicular', () => {
  const f = buildFigure('Cho đường thẳng d và một điểm O không nằm trên đường thẳng d. Từ O hạ OH ⊥ d. Trên d lấy hai điểm A, B sao cho HA = HB.');
  near(len(f, 'H', 'A'), len(f, 'H', 'B')); near(len(f, 'O', 'A'), len(f, 'O', 'B'));
});
