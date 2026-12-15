const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const TeachingSession = require('../src/models/TeachingSession');
const WeeklyTeachingPlan = require('../src/models/WeeklyTeachingPlan');
const { completeEndedSessions } = require('../src/services/teachingSummaryWorker');

test('weekly lessons and exams finish at the local end time, excluding holidays and manual statuses', async () => {
  const database = `completion_test_${Date.now()}_${process.pid}`;
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const weekStart = '2026-12-14';
    const classId = new mongoose.Types.ObjectId();
    const contentId = new mongoose.Types.ObjectId();
    const statuses = ['planned', 'planned', 'planned', 'partial', 'skipped', 'rescheduled', 'planned'];
    const entries = statuses.map((status, i) => ({
      class: classId, date: weekStart, startTime: `${12 + i}:00`, endTime: '19:30',
      isHoliday: i === 2, lesson: i === 1 || i === 2 ? null : contentId, exam: i === 1 ? contentId : null,
    }));
    await WeeklyTeachingPlan.create({ weekStart, entries });
    await TeachingSession.create(entries.map((slot, i) => ({
      weeklyPlanKey: `${weekStart}:${classId}:${slot.date}:${slot.startTime}`,
      class: classId, createdBy: classId, date: slot.date, startTime: slot.startTime, endTime: i === 6 ? '19:00' : slot.endTime,
      plannedLesson: slot.lesson, plannedExam: slot.exam, status: statuses[i], summary: 'Đã ghi',
    })));
    const read = async () => (await TeachingSession.find().sort({ startTime: 1 })).map(item => item.status);
    await completeEndedSessions(new Date('2026-12-14T12:29:59Z'));
    assert.deepEqual(await read(), statuses);
    await completeEndedSessions(new Date('2026-12-14T12:30:00Z'));
    assert.deepEqual(await read(), ['completed', 'completed', ...statuses.slice(2)]);
    await completeEndedSessions(new Date('2026-12-15T00:00:00Z'));
    assert.deepEqual(await read(), ['completed', 'completed', ...statuses.slice(2)]);
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
