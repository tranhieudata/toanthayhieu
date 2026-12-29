import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonSections } from '../src/utils/lessonSections.js';
import {
  addDays, automaticHomework, entryLessonIds, normalizeSearch, withPlanLessons, classPlanGroups, classTeachingCalendar, classWeekPlanEntries, planLessonAutoOpenAt,
  teachingDayStatuses, teachingSessionLink, upcomingPlannedLessons, weekStartFor, weekEntries,
} from '../src/utils/weeklyTeachingPlan.js';

test('week navigation handles Sunday and year boundaries', () => {
  assert.equal(weekStartFor('2026-11-08'), '2026-11-02');
  assert.equal(weekStartFor('2026-11-09'), '2026-11-09');
  assert.equal(weekStartFor('2027-01-01'), '2026-12-28');
  assert.equal(addDays('2026-12-28', 7), '2027-01-04');
});

const classes = [{ _id: 'class', schedules: [
  { dayOfWeek: 1, startTime: '19:00', endTime: '20:30' },
  { dayOfWeek: 1, startTime: '17:00', endTime: '18:30' },
  { dayOfWeek: 0, startTime: '08:00', endTime: '09:30' },
] }];

test('calendar distinguishes actual lessons, plans, holidays and mixed days', () => {
  const states = teachingDayStatuses(classes[0], [
    { date: '2026-11-02T00:00:00.000Z', startTime: '19:00', status: 'completed' },
    { date: '2026-11-08', status: 'planned' },
    { date: '2026-11-15', status: 'partial' },
    { date: '2026-11-22', status: 'rescheduled' },
    { date: '2026-11-29', status: 'skipped' },
  ], [
    { date: '2026-11-02', startTime: '17:00' },
    { date: '2026-11-08', startTime: '08:00' },
  ]);
  assert.deepEqual(states.get('2026-11-02'), ['completed', 'off']);
  assert.deepEqual(states.get('2026-11-08'), ['off']);
  assert.deepEqual(states.get('2026-11-15'), ['partial']);
  assert.deepEqual(states.get('2026-11-22'), ['off']);
  assert.deepEqual(states.get('2026-11-29'), ['off']);
});

test('week entries retain multiple sessions per day and saved plans', () => {
  const entries = weekEntries(classes, '2026-11-02', [{ class: 'class', date: '2026-11-02', startTime: '17:00', endTime: '18:30', topic: 'Lesson', note: 'Prepare' }]);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].topic, 'Lesson');
  assert.equal(entries[1].startTime, '19:00');
  assert.equal(entries[2].date, '2026-11-08');
  assert(weekEntries(classes, '2026-11-09').every(entry => entry.topic === ''));
});

test('class dates and active state bound recurring schedules', () => {
  assert.equal(weekEntries([{ ...classes[0], isActive: false }], '2026-11-02').length, 0);
  assert.equal(weekEntries([{ ...classes[0], startDate: '2026-11-03', endDate: '2026-11-07' }], '2026-11-02').length, 0);
});

test('teaching calendar only includes the class weekdays and respects month and class boundaries', () => {
  const classroom = {
    startDate: '2026-12-03T00:00:00.000Z',
    endDate: '2027-01-04T00:00:00.000Z',
    schedules: [{ dayOfWeek: 4 }, { dayOfWeek: 1 }, { dayOfWeek: 1 }, { dayOfWeek: null }],
  };
  const december = classTeachingCalendar(classroom, '2026-12');
  assert.deepEqual(december.weekdays, [0, 3]);
  assert.deepEqual(december.weeks, [
    [null, '2026-12-03'],
    ['2026-12-07', '2026-12-10'],
    ['2026-12-14', '2026-12-17'],
    ['2026-12-21', '2026-12-24'],
    ['2026-12-28', '2026-12-31'],
  ]);
  assert.deepEqual(classTeachingCalendar(classroom, '2027-01').weeks, [['2027-01-04', null]]);
  assert.deepEqual(classTeachingCalendar({ schedules: [] }, '2026-12'), { weekdays: [], weeks: [] });
});

test('plan options include exams in exam-only courses and preserve lesson and exam order', () => {
  const catalog = {
    a: { lessons: [{ _id: 'a2', order: 2 }, { _id: 'a1', order: 1 }] },
    b: { exams: [{ _id: 'b2' }, { _id: 'b1' }] },
  };
  const groups = classPlanGroups({ courses: [{ _id: 'a', title: 'Course A' }] }, catalog);
  assert.deepEqual(groups.map(group => group.id), ['a']);
  assert.equal(groups[0].title, 'Course A');
  assert.deepEqual(groups[0].lessons.map(lesson => lesson._id), ['a1', 'a2']);
  const [examCourse] = classPlanGroups({ courses: ['b'] }, catalog);
  assert.deepEqual(examCourse.lessons, []);
  assert.deepEqual(examCourse.exams.map(exam => exam._id), ['b2', 'b1']);
  assert.deepEqual(classPlanGroups({ courses: [] }, catalog), []);
});

test('class lesson schedules use the saved week and exact planned time', () => {
  const slot = { class: 'class', date: '2026-12-10', startTime: '18:00', lesson: 'planned-lesson' };
  const past = { ...slot, date: '2026-12-07' };
  const repeated = { ...slot, startTime: '20:00' };
  const holiday = { ...slot, startTime: '19:00', lesson: null, isHoliday: true };
  const notes = { ...slot, startTime: '21:00', lesson: null, note: 'Chuẩn bị bài' };
  const empty = { ...slot, startTime: '22:00', lesson: null };
  const exam = { ...empty, exam: 'exam-a' };
  const otherClass = { ...slot, class: 'other-class' };
  const entries = classWeekPlanEntries([repeated, notes, otherClass, empty, holiday, slot, past, exam], 'class');
  assert.deepEqual(entries, [past, slot, holiday, repeated, notes, exam]);
  assert.deepEqual(upcomingPlannedLessons(entries, new Date('2026-12-10T00:00:00Z')), [slot]);
  assert.equal(planLessonAutoOpenAt(slot).toISOString(), '2026-12-10T10:00:00.000Z');
});

test('calendar links preserve the exact class, date, lesson and time for each slot', () => {
  const first = { class: 'class-a', date: '2026-11-04', startTime: '19:00', lesson: 'lesson-a' };
  const second = { ...first, class: 'class-b', startTime: '20:00', lesson: 'lesson-b' };
  for (const entry of [first, second]) {
    const link = new URL(teachingSessionLink(entry), 'http://localhost');
    assert.equal(link.pathname, '/admin/teaching-sessions');
    assert.equal(link.searchParams.get('classId'), entry.class);
    assert.equal(link.searchParams.get('date'), entry.date);
    assert.equal(link.searchParams.get('lessonId'), entry.lesson);
    assert.equal(link.searchParams.get('startTime'), entry.startTime);
    assert.equal(link.searchParams.get('fromSchedule'), '1');
  }
  const empty = new URL(teachingSessionLink({ ...first, lesson: null }), 'http://localhost');
  assert.equal(empty.searchParams.has('lessonId'), false);
});

test('a slot can hold several lessons and each one can be scheduled', () => {
  const titles = { a: 'Bài A', b: 'Bài B' };
  const entry = { class: 'class', date: '2026-12-10', startTime: '18:00', exam: 'exam', note: 'Ghi chú' };
  const planned = withPlanLessons(entry, ['a', 'b'], id => titles[id]);
  assert.equal(planned.lesson, 'a');
  assert.deepEqual(planned.extraLessons, ['b']);
  assert.equal(planned.exam, null);
  assert.equal(planned.topic, 'Bài A + Bài B');
  assert.equal(planned.note, 'Ghi chú');
  assert.deepEqual(entryLessonIds(planned), ['a', 'b']);
  assert.deepEqual(upcomingPlannedLessons([planned], new Date('2026-12-10T00:00:00Z')).map(item => item.lesson), ['a', 'b']);
  assert.equal(withPlanLessons(planned, []).lesson, null);
  assert.equal(normalizeSearch(' Đường Tròn '), 'duong tron');
});

test('lessons are always split into algebra and geometry', () => {
  const sections = lessonSections([{ _id: 1 }, { _id: 2, section: 'geometry' }, { _id: 3, section: 'algebra' }]);
  assert.deepEqual(sections.map(section => [section.label, section.lessons.map(lesson => lesson._id)]), [['Đại số', [1, 3]], ['Hình học', [2]]]);
  assert.equal(lessonSections([]).length, 2);
});

test('weekly plan can open before homework options arrive and recover when loaded', () => {
  const entry = { class: 'class', lesson: 'a', homeworkExams: null };
  assert.deepEqual(automaticHomework(entry, null), []);
  assert.deepEqual(automaticHomework(entry, { exams: null, homeworks: null }), []);
  const exam = { _id: 'exercise', lesson: 'a', classes: [] };
  assert.deepEqual(automaticHomework(entry, { exams: [exam] }), [exam]);
});

test('homework follows the chosen lessons and the class', () => {
  const options = {
    exams: [
      { _id: 'free', lesson: 'a', classes: [] }, { _id: 'test', lesson: 'a', classes: [], isTest: true },
      { _id: 'other', lesson: 'a', classes: ['other'] }, { _id: 'mine', lesson: 'b', classes: ['class'], isTest: true },
    ],
    homeworks: [{ _id: 'written', lesson: 'b', class: 'class' }, { _id: 'elsewhere', lesson: 'b', class: 'other' }],
  };
  const ids = entry => automaticHomework({ class: 'class', ...entry }, options).map(item => item._id);
  assert.deepEqual(ids({ lesson: 'a', extraLessons: ['b'] }), ['free', 'mine', 'written']);
  assert.deepEqual(ids({ exam: 'x' }), []);
  assert.deepEqual(automaticHomework({ class: 'class', lesson: 'a' }), []);
});
