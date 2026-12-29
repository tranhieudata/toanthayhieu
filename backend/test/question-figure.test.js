const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveFigure } = require('../src/services/geometryFigure');
const { createFigure, QuestionFigure } = require('../src/services/questionFigure');
const { getQuestionFigure } = require('../src/controllers/figureController');

const triangle = [{ name: 'A', x: 0, y: 3 }, { name: 'B', x: 0, y: 0 }, { name: 'C', x: 4, y: 0 }];
const build = (points, rest = {}) => resolveFigure({ points: [...triangle, ...points], segments: [{ a: 'A', b: 'B' }], ...rest });
const at = (figure, name) => { const { x, y } = figure.points.find(point => point.name === name); return [x, y]; };
const near = (actual, expected) => actual.forEach((value, index) => assert(Math.abs(value - expected[index]) < 1e-3, `${actual} != ${expected}`));

test('points are built exactly from the construction', () => {
  const { figure, issues } = build([
    { name: 'H', op: 'foot', args: ['B', 'A', 'C'] }, { name: 'M', op: 'midpoint', args: ['A', 'C'] },
    { name: 'O', op: 'circumcenter', args: ['A', 'B', 'C'] }, { name: 'I', op: 'incenter', args: ['A', 'B', 'C'] },
    { name: 'D', op: 'bisector', args: ['B', 'A', 'C'] }, { name: 'K', op: 'orthocenter', args: ['A', 'B', 'C'] },
    { name: 'E', op: 'parallelogram', args: ['A', 'B', 'C'] }, { name: 'S', op: 'lineCircle', args: ['B', 'M', 'O', 'A'], k: 1 },
    { name: 'P', x: 10, y: 1.5 }, { name: 'T', op: 'tangent', args: ['P', 'M', 'A'] },
    { name: 'X', op: 'circleCircle', args: ['B', 'A', 'C', 'M'] },
  ], { rightAngles: [['A', 'B', 'C'], ['B', 'H', 'A'], ['M', 'T', 'P']], equalSegments: [[['M', 'A'], ['M', 'B'], ['M', 'T']]] });
  assert.deepEqual(issues, []);
  near(at(figure, 'H'), [1.44, 1.92]); near(at(figure, 'O'), [2, 1.5]); near(at(figure, 'I'), [1, 1]);
  near(at(figure, 'D'), [12 / 7, 12 / 7]); near(at(figure, 'K'), [0, 0]); near(at(figure, 'E'), [4, 3]); near(at(figure, 'S'), [4, 3]);
  near([Math.hypot(...at(figure, 'X'))], [3]);
});

test('marks that the drawing does not satisfy are reported', () => {
  assert.equal(build([], { rightAngles: [['A', 'C', 'B']] }).issues.length, 1);
  assert.equal(build([], { equalSegments: [[['A', 'B'], ['B', 'C']]] }).issues.length, 1);
  assert.equal(build([], { angles: [{ points: ['A', 'C', 'B'], label: '60°' }] }).issues.length, 1);
  assert.equal(build([], { angles: [{ points: ['A', 'C', 'B'], label: '37°' }] }).issues.length, 0);
  assert.equal(build([], { solid: true, rightAngles: [['A', 'C', 'B']] }).issues.length, 0);
});

test('invalid constructions are rejected', () => {
  for (const points of [
    [{ name: 'A', x: 1, y: 1 }], [{ name: 'M', op: 'midpoint', args: ['A', 'Z'] }], [{ name: 'M', op: 'constructor', args: [] }],
    [{ name: 'M', x: '1', y: 0 }], [{ name: 'M', op: 'intersect', args: ['A', 'B', 'A', 'B'] }], [{ name: 'M', op: 'tangent', args: ['B', 'B', 'A'] }],
  ]) assert.throws(() => build(points));
  assert.throws(() => resolveFigure({ points: triangle }));
  assert.throws(() => resolveFigure({ functions: [{ kind: 'eval', a: 1 }] }));
  assert.equal(resolveFigure({ functions: [{ kind: 'poly', coefficients: [0, 0, 1] }] }).figure.range.length, 4);
});

test('a wrong figure is corrected once and never returned as is', async () => {
  const good = JSON.stringify({ points: triangle, segments: [{ a: 'A', b: 'B' }], rightAngles: [['A', 'B', 'C']] });
  const bad = JSON.stringify({ points: triangle, segments: [{ a: 'A', b: 'B' }], rightAngles: [['A', 'C', 'B']] });
  const prompts = [];
  const ask = answers => async prompt => { prompts.push(prompt); return answers.shift(); };
  assert.equal((await createFigure('Đề', ask([bad, good]))).points.length, 3);
  assert.match(prompts[1], /góc ACB phải vuông/);
  await assert.rejects(createFigure('Đề', ask([bad, 'không phải JSON'])), { status: 422 });
  assert.equal(await createFigure('Đề', ask(['```json\n{"drawable": false}\n```'])), null);
});

test('saved figures are public but new ones need an account', async t => {
  let saved = { figure: { points: [] } };
  t.mock.method(QuestionFigure, 'findOne', () => ({ lean: async () => saved }));
  const send = async (body, user) => { const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } }; await getQuestionFigure({ body, user }, res); return res; };
  assert.deepEqual((await send({ question: 'Cho tam giác ABC' })).data, saved);
  saved = null;
  assert.equal((await send({ question: 'Cho tam giác ABC' })).code, 403);
  for (const question of [undefined, 'ngắn', { $ne: '' }, 'a'.repeat(3001)]) assert.equal((await send({ question })).code, 400);
});
