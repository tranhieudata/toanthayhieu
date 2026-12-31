const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkBackwardMap, createBackwardMap, BackwardMap } = require('../src/services/backwardMap');
const { getBackwardMap } = require('../src/controllers/figureController');

const given = { text: '$AB = AC$', from: 'Đề cho' };
const goal = { label: 'a)', text: '$AM \\perp BC$', why: 'Tính chất tam giác cân', needs: [given], extra: 1 };

test('a map keeps only known fields and must end in what is known', () => {
  assert.deepEqual(checkBackwardMap({ goals: [goal] }), { goals: [{ label: 'a', text: goal.text, why: goal.why, needs: [given] }] });
  assert.equal(checkBackwardMap({ solvable: false }), null);
  for (const goals of [undefined, [], [null], [{ text: 'x' }], [{ ...goal, needs: [] , from: 'Đề cho' }], [{ ...goal, needs: [{ text: 'M là trung điểm' }] }],
    [{ ...goal, needs: [{ text: goal.text, from: 'Đề cho' }] }], [{ ...goal, needs: Array(5).fill(given) }], [{ ...goal, needs: [{ text: 5, from: 'Đề cho' }] }]]) {
    assert.throws(() => checkBackwardMap({ goals }));
  }
  let deep = given;
  for (let i = 0; i < 8; i++) deep = { text: `bước ${i}`, needs: [deep] };
  assert.throws(() => checkBackwardMap({ goals: [deep] }), /nhiều tầng/);
});

test('a formula without dollar signs is repaired or refused', () => {
  const textFor = text => checkBackwardMap({ goals: [{ ...goal, text }] }).goals[0].text;
  assert.equal(textFor('\\Delta ABE \\sim \\Delta ACF'), '$\\Delta ABE \\sim \\Delta ACF$');
  assert.equal(textFor('Tính $\\frac{1}{2}BC$'), 'Tính $\\frac{1}{2}BC$');
  assert.throws(() => textFor('Chứng minh \\Delta ABE cân'), /dấu \$/);
});

test('a wrong map is corrected once; single backslashes in LaTeX survive', async () => {
  const good = String.raw`{"goals":[{"label":"","text":"$\triangle ABM = \triangle ACM$","why":"c.c.c","needs":[{"text":"$\frac{AB}{AC} = 1$","from":"Đề cho"}]}]}`;
  const prompts = [];
  const ask = answers => async prompt => { prompts.push(prompt); return answers.shift(); };
  const map = await createBackwardMap('Đề', ask(['{"goals":[{"text":"x"}]}', good]));
  assert.equal(map.goals[0].text, '$\\triangle ABM = \\triangle ACM$');
  assert.equal(map.goals[0].needs[0].text, '$\\frac{AB}{AC} = 1$');
  assert.match(prompts[1], /chưa đi tới dữ kiện/);
  await assert.rejects(createBackwardMap('Đề', ask(['không phải JSON', '{}'])), { status: 422 });
});

test('saved maps are public but new ones need an account', async t => {
  let saved = { map: { goals: [] } };
  t.mock.method(BackwardMap, 'findOne', () => ({ lean: async () => saved }));
  const send = async (body, user) => { const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } }; await getBackwardMap({ body, user }, res); return res; };
  assert.deepEqual((await send({ question: 'Cho tam giác ABC' })).data, saved);
  saved = null;
  assert.equal((await send({ question: 'Cho tam giác ABC' })).code, 403);
  assert.equal((await send({ question: { $ne: '' } })).code, 400);
});
