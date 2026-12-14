import { test } from 'node:test';
import assert from 'node:assert/strict';
import { examGradeLabel, examGradeNumber, examClassNames, filterAndSortExams, groupExamsByGrade, gradePage } from '../src/utils/examList.js';

test('each grade keeps its own page when another grade changes', () => {
  const six = { label: 'Khối 6', exams: [1, 2, 3] };
  const seven = { label: 'Khối 7', exams: [4, 5, 6, 7, 8] };
  const pages = { 'Khối 6': 2 };
  assert.deepEqual(gradePage(six, pages, 2).exams, [3]);
  assert.deepEqual(gradePage(seven, pages, 2).exams, [4, 5]);
  pages['Khối 7'] = 3;
  assert.deepEqual(gradePage(seven, pages, 2).exams, [8]);
  assert.deepEqual(gradePage(six, pages, 2).exams, [3]);
  six.exams.pop();
  assert.equal(gradePage(six, pages, 2).page, 1);
});

test('saved exam opens its page until the user chooses another page', () => {
  const group = { label: 'Khối 9', exams: [{ _id: 'a' }, { _id: 'b' }] };
  assert.equal(gradePage(group, {}, 1, 'b').page, 2);
  assert.equal(gradePage(group, { 'Khối 9': 1 }, 1, 'b').page, 1);
});

test('grade groups keep sorted papers together and put unclassified papers last', () => {
  const groups = groupExamsByGrade([
    { title: 'Đề lớp 7' },
    { title: 'A', level: { grade: 10 } },
    { title: 'B', level: { name: 'Lớp 6' } },
    { title: 'C', examPackage: { meta: { grade: '6' } } },
  ]);
  assert.deepEqual(groups.map(g => g.label), ['Khối 6', 'Khối 10', 'Chưa phân khối']);
  assert.deepEqual(groups[0].exams.map(e => e.title), ['B', 'C']);
});

const exams = [
  { _id: 'both', title: 'Đề ôn tập', createdAt: '2026-11-01', updatedAt: '2026-11-14', classSchedules: [{ class: { _id: 'a', name: '6A' } }], homeworkClasses: [{ _id: 'a', name: '6A' }, { _id: 'b', name: '6B' }] },
  { _id: 'homework', title: 'Bài tập cuối kỳ', createdAt: '2026-11-12', homeworkClasses: [{ _id: 'a', name: '6A' }] },
  { _id: 'unused', title: 'Đề mới', createdAt: '2026-11-14', classSchedules: [] },
];

test('assignment filters support both uses and do not classify unused papers as exams', () => {
  assert.deepEqual(filterAndSortExams(exams, '', 'homework', 'created').map(e => e._id), ['homework', 'both']);
  assert.deepEqual(filterAndSortExams(exams, '', 'exam', 'created').map(e => e._id), ['both']);
  assert.deepEqual(examClassNames(exams[0]), ['6A', '6B']);
});

test('search ignores Vietnamese accents and creation order stays independent of edits', () => {
  assert.deepEqual(filterAndSortExams(exams, '  DE ON  ', '', 'created').map(e => e._id), ['both']);
  assert.equal(filterAndSortExams(exams, '', '', 'created')[0]._id, 'unused');
  assert.equal(filterAndSortExams(exams, '', '', 'updated')[0]._id, 'both');
  assert.equal(exams[0]._id, 'both');
});

test('grade labels use explicit level or paper metadata without guessing from titles', () => {
  assert.equal(examGradeLabel({ level: { name: 'Lớp 6' } }), 'Khối 6');
  assert.equal(examGradeLabel({ level: { name: 'Khối 7' } }), 'Khối 7');
  assert.equal(examGradeLabel({ examPackage: { meta: { grade: 8 } } }), 'Khối 8');
  assert.equal(examGradeLabel({ title: 'Toán 6' }), '');
});

test('exam picker groups configured and older grade values under the same number', () => {
  assert.equal(examGradeNumber({ level: { grade: 9, name: 'Ôn thi vào 10' }, examPackage: { meta: { grade: 10 } } }), 9);
  assert.equal(examGradeNumber({ level: { name: 'Lớp 9' } }), 9);
  assert.equal(examGradeNumber({ examPackage: { meta: { grade: 'Khối 9' } } }), 9);
  assert.equal(examGradeNumber({ level: { name: 'Toán nâng cao' }, examPackage: { meta: { grade: 9 } } }), 9);
  assert.equal(examGradeNumber({ title: 'Đề Toán lớp 9' }), null);
});
