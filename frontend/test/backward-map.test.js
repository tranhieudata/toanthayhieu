import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchPaths, toggleBranch } from '../src/utils/backwardMap.js';

const known = { text: 'x', from: 'Đề cho' };
const goal = { text: 'g', needs: [known, { text: 'y', needs: [{ text: 'z', needs: [known] }] }] };

test('only nodes that need something can be opened', () => {
  assert.deepEqual(branchPaths(goal, '0'), ['0', '0.1', '0.1.0']);
  assert.deepEqual(branchPaths(known, '1'), []);
});

test('closing a branch closes what is under it and nothing else', () => {
  assert.deepEqual([...toggleBranch(new Set(['0']), '0.1')], ['0', '0.1']);
  assert.deepEqual([...toggleBranch(new Set(['0', '0.1', '0.1.0', '0.10']), '0.1')], ['0', '0.10']);
});
