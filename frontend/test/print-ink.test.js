import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_INK, addSpace, eraseAt, hitItem, inkReducer, itemBounds, itemsInLasso, moveItem, recognizeShape, scaleItem, strokePath } from '../src/utils/ink.js';
import { figureProjector, figureSize, functionPath, labelOffset } from '../src/utils/figureLayout.js';

const stroke = (points, more) => ({ id: 's', type: 'stroke', tool: 'pen', color: 'currentColor', size: 2, points: points.map(([x, y]) => [x, y, 0.5]), ...more });
const line = stroke([[0, 0], [50, 0], [100, 0]]);

test('the eraser cuts a stroke in two or removes it whole, and leaves figures alone', () => {
  const pieces = eraseAt([line], 50, 0, 10, false);
  assert.equal(pieces.length, 2);
  assert.notEqual(pieces[0].id, pieces[1].id);
  assert.ok(pieces[0].points.at(-1)[0] < 41 && pieces[1].points[0][0] > 59);
  assert.deepEqual(eraseAt([line], 50, 0, 10, true), []);
  const untouched = [line, { id: 'f', type: 'figure', x: 0, y: 40, w: 100, h: 100 }];
  assert.equal(eraseAt(untouched, 50, 90, 10, false), untouched);
});

test('a lasso takes what is mostly inside it, and items can be moved and scaled', () => {
  const far = moveItem(line, 0, 200);
  assert.deepEqual(itemsInLasso([line, far], [[-10, -10], [110, -10], [110, 10], [-10, 10]]), [line]);
  assert.deepEqual(itemBounds(far), { x: 0, y: 200, w: 100, h: 0 });
  assert.equal(itemBounds(scaleItem(line, 0, 0, 2)).w, 200);
  assert.ok(hitItem(line, 25, 3, 5) && !hitItem(line, 25, 30, 5));
});

test('holding the pen straightens lines and circles but not handwriting', () => {
  const circle = Array.from({ length: 30 }, (_, i) => [100 + 41 * Math.cos(i * Math.PI / 15), 100 + 38 * Math.sin(i * Math.PI / 15)]);
  assert.equal(recognizeShape([[0, 0], [30, 1], [60, -1], [100, 2]]).shape, 'line');
  const round = recognizeShape(circle);
  assert.equal(round.shape, 'ellipse');
  assert.ok(Math.abs((round.x2 - round.x1) - (round.y2 - round.y1)) < 0.01);
  assert.equal(recognizeShape([[0, 0], [20, 40], [40, 0], [60, 40], [80, 0]]), null);
});

test('undo and redo restore each step, and blank room moves only what is below it', () => {
  let state = { past: [], present: EMPTY_INK, future: [] };
  const first = { ...EMPTY_INK, items: [line, moveItem(line, 0, 300)] };
  state = inkReducer(state, { type: 'commit', ink: first });
  const spaced = addSpace(first, 2, 100, 120);
  assert.deepEqual(spaced.items.map(item => item.points[0][1]), [0, 420]);
  assert.deepEqual(addSpace(spaced, 2, 100, 30).spaces, { 2: 150 });
  state = inkReducer(state, { type: 'commit', ink: spaced });
  state = inkReducer(state, { type: 'undo' });
  assert.equal(state.present, first);
  assert.equal(inkReducer(state, { type: 'redo' }).present, spaced);
});

test('a single tap still leaves a dot', () => {
  assert.match(strokePath(stroke([[5, 5]])), /^M.*Z$/);
});

test('figures keep their proportions, fit their frame, and labels avoid the lines', () => {
  const figure = {
    points: [{ name: 'A', x: 0, y: 0 }, { name: 'B', x: 3, y: 0 }, { name: 'C', x: 0, y: 4 }], circles: [], angles: [], rightAngles: [], functions: [], range: null,
    segments: [{ a: [0, 0], b: [3, 0] }, { a: [0, 0], b: [0, 4] }, { a: [3, 0], b: [0, 4] }],
  };
  const { w, h } = figureSize(figure, 600);
  const { sx, sy, project } = figureProjector(figure, w, h);
  assert.equal(sx, sy);
  figure.points.forEach(({ x, y }) => { const [px, py] = project([x, y]); assert.ok(px > 0 && px < w && py > 0 && py < h); });
  const [dx, dy] = labelOffset(figure.points[0], figure);
  assert.ok(dx < 0 && dy < 0);
});

test('a curve is broken at its asymptote', () => {
  const graph = { points: [], circles: [], angles: [], rightAngles: [], segments: [], range: [-4, 4, -4, 4] };
  const path = functionPath({ kind: 'rational', numerator: [1], denominator: [0, 1] }, figureProjector(graph, 320, 260));
  assert.equal(path.match(/M/g).length, 2);
});
