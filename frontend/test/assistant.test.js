import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPlanSuggestions, planPayload, prepText, reportPeriods, withSlotNote } from '../src/utils/assistant.js';

const slot = (date, extra = {}) => ({ class: 'c1', date, startTime: '17:00', endTime: '18:30', topic: '', note: '', ...extra });

test('suggestions fill only slots that are still empty', () => {
  const draft = [slot('2027-03-01', { note: 'Của thầy' }), slot('2027-03-02', { lesson: 'mine', topic: 'Bài thầy chọn' }), slot('2027-03-03', { isHoliday: true }), slot('2027-03-04')];
  const lessons = [{ _id: 'a', title: 'A' }, { _id: 'b', title: 'B' }];
  const { entries, filled } = applyPlanSuggestions(draft, [
    ...draft.slice(0, 3).map(entry => ({ ...entry, lessons, topic: '', note: 'In đề', reason: 'r' })),
    { ...draft[3], lessons: [], topic: 'Ôn tập', note: 'In đề', reason: 'r' },
  ]);
  assert.equal(filled, 2);
  assert.deepEqual([entries[0].lesson, entries[0].extraLessons, entries[0].topic, entries[0].note], ['a', ['b'], 'A + B', 'Của thầy']);
  assert.equal(entries[1], draft[1]); assert.equal(entries[2], draft[2]);
  assert.deepEqual([entries[3].lesson, entries[3].topic, entries[3].note], [null, 'Ôn tập', 'In đề']);
  assert.equal('suggestion' in planPayload(entries)[0], false);
});

test('adding a note keeps every other slot of the week', () => {
  const classes = [{ _id: 'c1', schedules: [{ dayOfWeek: 1, startTime: '17:00', endTime: '18:30' }, { dayOfWeek: 3, startTime: '17:00', endTime: '18:30' }] }];
  const saved = [slot('2027-03-01', { lesson: 'a', extraLessons: ['b'], topic: 'A + B', homeworkExams: [], note: 'In đề' })];
  const target = { classId: 'c1', date: '2027-03-01', startTime: '17:00' };
  const [first, second] = withSlotNote(classes, '2027-03-01', saved, target, ['In đề', 'Vẽ $ABC$']);
  assert.deepEqual([first.note, first.lesson, first.extraLessons, first.homeworkExams], ['In đề\nVẽ ABC', 'a', ['b'], []]);
  assert.equal(second.date, '2027-03-03');
  assert.throws(() => withSlotNote(classes, '2027-03-01', saved, { ...target, startTime: '08:00' }, ['x']));
  assert.throws(() => withSlotNote(classes, '2027-03-01', saved, target, ['x'.repeat(2000)]));
});

test('copied preparation and report periods', () => {
  const text = prepText({ goals: ['G'], timeline: [{ minutes: 10, title: 'T', detail: 'D' }], examples: [{ level: '', question: 'Q', solution: 'S' }], mistakes: [], questions: [], homework: [], checklist: [] }, 'Lớp 9A');
  assert.equal(text, 'Lớp 9A\n\nMỤC TIÊU\n- G\n\nTIẾN TRÌNH\n- 10 phút · T: D\n\nVÍ DỤ\n1. Q\nLời giải: S');
  assert.deepEqual(reportPeriods('2027-03-05').map(period => period.from), ['2027-02-27', '2027-02-04', '2027-03-01']);
});
