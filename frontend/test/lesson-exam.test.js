import test from 'node:test';
import assert from 'node:assert/strict';
import { lessonExamLevel } from '../src/utils/classGrade.js';

const levels = [
  { _id: 'old', name: 'Lớp 8', isActive: false },
  { _id: 'eight', name: 'Khối 8' },
  { _id: 'nine', grade: 9 },
];

test('lesson grade overrides a different course level and skips inactive matches', () => {
  assert.equal(lessonExamLevel(levels, levels[2], 8), levels[1]);
});

test('course level works with an ID or populated object when no grade is selected', () => {
  assert.equal(lessonExamLevel(levels, 'nine', null), levels[2]);
  assert.equal(lessonExamLevel(levels, levels[1], null), levels[1]);
});

test('lessons without a course level use the selected grade or leave the choice empty', () => {
  assert.equal(lessonExamLevel(levels, null, 9), levels[2]);
  assert.equal(lessonExamLevel(levels, null, null), undefined);
});
