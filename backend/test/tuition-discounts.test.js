const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const Class = require('../src/models/Class');
const TuitionRecord = require('../src/models/TuitionRecord');
const User = require('../src/models/User');
const ClassEnrollment = require('../src/models/ClassEnrollment');
const WeeklyTeachingPlan = require('../src/models/WeeklyTeachingPlan');
require('../src/models/Course');
const { getClassById } = require('../src/controllers/classController');
const { getTuitionRecord, getRevenueReport, upsertTuitionRecord } = require('../src/controllers/tuitionController');
const { tuitionSummary } = require('../src/services/telegramData');
const { localDay } = require('../src/utils/communityRules');

async function callController(controller, request) {
  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
    },
  };
  await controller(request, response);
  return response;
}

test('tuition tracks account discounts, join dates and saved monthly amounts', async () => {
  const database = `tuition_discounts_test_${Date.now()}_${process.pid}`;
  let server;
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const user = await User.create({ name: 'Admin', email: 'admin@example.test', role: 'admin' });
    process.env.JWT_SECRET = 'tuition-discounts-test-only';
    const app = express();
    app.use(express.json());
    app.use('/api/users', require('../src/routes/users'));
    app.use('/api/classes', require('../src/routes/classes'));
    app.use('/api/class-enrollments', require('../src/routes/classEnrollments'));
    app.use('/api/tuition', require('../src/routes/tuition'));
    server = await new Promise(resolve => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const token = jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET);
    async function request(method, path, body, resource = 'users', authToken = token) {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/${resource}${path}`, {
        method,
        headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { statusCode: res.status, body: await res.json() };
    }
    const percent = { discountType: 'percent', discountValue: 12.5 };
    const created = await request('POST', '', {
      name: 'Phần trăm', email: 'percent@example.test', tuitionDiscount: percent,
    });
    assert.equal(created.statusCode, 201);
    const percentageStudent = created.body.user._id;
    const updateDiscount = (id, tuitionDiscount) => request('PUT', `/${id}`, { tuitionDiscount });
    const [fixed, legacy, waived] = await User.create([
      { name: 'Số tiền', email: 'fixed@example.test' },
      { name: 'Cũ', email: 'legacy@example.test' },
      { name: 'Miễn phí', email: 'waived@example.test', tuitionDiscount: { discountType: 'fixed', discountValue: 120000 } },
    ]);
    await User.collection.updateMany(
      { role: 'student' }, { $set: { createdAt: new Date('2026-11-01T03:00:00Z') } }
    );
    const fixedDiscount = { discountType: 'fixed', discountValue: 20000 };
    const updatedProfile = await updateDiscount(fixed._id, fixedDiscount);
    assert.equal(updatedProfile.statusCode, 200);
    assert.deepEqual(updatedProfile.body.tuitionDiscount, fixedDiscount);
    const studentList = await request('GET', '/?role=student');
    assert.equal(studentList.statusCode, 200);
    assert.deepEqual(studentList.body.users.find(student => student._id === String(fixed._id)).tuitionDiscount, fixedDiscount);
    assert.equal((await updateDiscount(percentageStudent, { discountType: 'percent', discountValue: 101 })).statusCode, 400);

    const cls = await Class.create({ name: 'Lớp Toán', students: [percentageStudent, fixed._id, legacy._id, waived._id] });
    const classDetail = await callController(getClassById, { user, params: { id: cls._id } });
    assert.equal(classDetail.statusCode, 200, classDetail.body.message);
    assert.equal(classDetail.body.students[0].tuitionDiscount.discountValue, 12.5);
    const period = { classId: cls._id, month: 12, year: 2026 };
    const base = { ...period, totalSessions: 8, holidaySessions: 1, feePerSession: 100000 };
    const adjustments = [
      { student: percentageStudent, studentName: 'Phần trăm', absentSessions: 2, extraSessions: 1 },
      { student: fixed._id, studentName: 'Số tiền', isPaid: true },
      { student: legacy._id, studentName: 'Cũ' },
      { student: waived._id, studentName: 'Miễn phí' },
    ];
    const save = (studentAdjustments, nextPeriod = {}) => callController(upsertTuitionRecord, {
      user, body: { ...base, ...nextPeriod, studentAdjustments },
    });
    assert.equal((await save(adjustments)).statusCode, 200);
    await TuitionRecord.updateOne({ class: cls._id }, {
      $unset: { 'studentAdjustments.$[legacy].discountType': '', 'studentAdjustments.$[legacy].discountValue': '' },
    }, { arrayFilters: [{ 'legacy.student': adjustments[2].student }] });

    const saved = await callController(getTuitionRecord, { query: period });
    assert.equal(saved.body.studentAdjustments[0].discountValue, 12.5);
    assert.equal(saved.body.studentAdjustments[1].discountType, 'fixed');
    assert.equal(saved.body.studentAdjustments[2].discountValue, undefined);
    assert.equal((await callController(getTuitionRecord, { query: { ...period, month: 11 } })).body, null);

    const { body: revenue } = await callController(getRevenueReport, {
      query: { fromMonth: 12, fromYear: 2026, toMonth: 12, toYear: 2026 },
    });
    const amounts = Object.fromEntries(revenue.rows.map(row => [row.studentName, row.amount]));
    assert.deepEqual(amounts, { 'Phần trăm': 525000, 'Số tiền': 560000, 'Cũ': 700000 });
    assert.equal(revenue.paidTotal, 560000);
    assert.equal(revenue.unpaidTotal, 1225000);
    assert.equal(revenue.rows.find(row => row.studentName === 'Phần trăm').netFeePerSession, 87500);
    const reminder = await tuitionSummary(new Date('2026-12-07T03:00:00Z'));
    assert.match(reminder, /2 khoản chưa thanh toán/);
    assert.match(reminder, /Phần trăm: 525\.000đ/);

    assert.equal((await updateDiscount(percentageStudent, { discountType: 'percent', discountValue: 25 })).statusCode, 200);
    assert.equal((await updateDiscount(fixed._id, { discountType: 'fixed', discountValue: 0 })).statusCode, 200);
    assert.equal((await updateDiscount(legacy._id, { discountType: 'fixed', discountValue: 10000 })).statusCode, 200);
    const updated = await save([
      { ...adjustments[0], discountType: 'fixed', discountValue: 1 },
      { student: fixed._id, studentName: fixed.name },
      ...adjustments.slice(2),
    ]);
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.body.studentAdjustments[0].discountValue, 12.5);
    assert.equal(updated.body.studentAdjustments[1].discountValue, 20000);
    assert.equal(updated.body.studentAdjustments[1].isPaid, true);
    assert.equal(updated.body.studentAdjustments[2].discountValue, 0);

    const next = await save(adjustments, { month: 1, year: 2027 });
    assert.equal(next.statusCode, 200);
    assert.deepEqual(next.body.studentAdjustments.map(row => row.discountValue), [25, 0, 10000, 120000]);

    const fallbackStudent = await User.create({ name: 'Mặc định ngày tham gia', email: 'fallback@example.test', createdAt: new Date('2026-12-21T03:00:00Z') });
    const decemberClass = await Class.create({
      name: 'Lớp học sáng thứ Hai', students: [fixed._id, legacy._id, waived._id, fallbackStudent._id],
      schedules: [{ dayOfWeek: 1, startTime: '08:00', endTime: '09:00' }],
    });
    await ClassEnrollment.create({
      student: legacy._id, class: decemberClass._id, status: 'approved', reviewedAt: new Date('2026-11-30T16:59:00Z'),
    });
    const joinDatePath = studentId => `/${decemberClass._id}/students/${studentId}/joined-on`;
    const studentToken = jwt.sign({ id: String(fixed._id) }, process.env.JWT_SECRET);
    assert.equal((await request('PATCH', joinDatePath(fixed._id), { joinedOn: '2026-12-14' }, 'classes', studentToken)).statusCode, 403);
    assert.equal((await request('PATCH', joinDatePath(fixed._id), { joinedOn: '2026-02-30' }, 'classes')).statusCode, 400);
    assert.equal((await request('PATCH', joinDatePath(fixed._id), { joinedOn: '2026-12-14' }, 'classes')).statusCode, 200);
    assert.equal((await request('PATCH', joinDatePath(waived._id), { joinedOn: '2027-01-01' }, 'classes')).statusCode, 200);
    const readded = await request('POST', '/admin-add', { classId: decemberClass._id, studentId: fixed._id }, 'class-enrollments');
    assert.equal(readded.body.joinedOn, '2026-12-14');
    const details = await request('GET', `/${decemberClass._id}`, undefined, 'classes');
    assert.equal(details.body.students.find(student => student._id === String(legacy._id)).joinedOn, '2026-11-30');
    assert.equal(details.body.students.find(student => student._id === String(fallbackStudent._id)).joinedOn, '2026-12-21');
    const studentsWithDates = await request('GET', '/?role=student&includeClassJoinDates=true');
    assert.equal(studentsWithDates.statusCode, 200);
    const fixedDates = studentsWithDates.body.users.find(student => student._id === String(fixed._id)).classJoinDates;
    assert.deepEqual(Object.fromEntries(fixedDates.map(row => [row.classId, row.joinedOn])), {
      [String(cls._id)]: '2026-11-01', [String(decemberClass._id)]: '2026-12-14',
    });
    assert.equal(studentsWithDates.body.users.find(student => student._id === String(fixed._id)).participatedOn, '2026-11-01');
    assert.equal(studentsWithDates.body.users.find(student => student._id === String(legacy._id))
      .classJoinDates.find(row => row.classId === String(decemberClass._id)).joinedOn, '2026-11-30');

    const monthBody = { classId: decemberClass._id, month: 12, year: 2026, totalSessions: 4, holidaySessions: 1 };
    const rows = [
      { student: fixed._id, absentSessions: 1, extraSessions: 1, baseSessions: 99 },
      { student: legacy._id },
      { student: waived._id },
      { student: fallbackStudent._id },
    ];
    assert.equal((await save(rows, { ...monthBody, holidayDates: ['2026-12-08'] })).statusCode, 400);
    const prorated = await save(rows, { ...monthBody, holidayDates: ['2026-12-07'] });
    assert.equal(prorated.statusCode, 200);
    assert.deepEqual(prorated.body.studentAdjustments.map(row => row.baseSessions), [3, null, 0, 2]);
    const report = await callController(getRevenueReport, { query: { fromMonth: 12, fromYear: 2026, toMonth: 12, toYear: 2026 } });
    assert.equal(report.body.rows.find(row => String(row.classId) === String(decemberClass._id) && row.studentName === fixed.name).amount, 300000);

    await request('PATCH', joinDatePath(fixed._id), { joinedOn: '2026-12-21' }, 'classes');
    const stored = await callController(getTuitionRecord, { query: monthBody });
    assert.equal(stored.body.studentAdjustments[0].baseSessions, 3);
    const recalculated = await save(rows, { ...monthBody, holidayDates: ['2026-12-28'] });
    assert.deepEqual(recalculated.body.studentAdjustments.map(row => row.baseSessions), [1, null, 0, 1]);

    await request('POST', '/admin-remove', { classId: decemberClass._id, studentId: fixed._id }, 'class-enrollments');
    const archived = await save(rows, { ...monthBody, holidayDates: ['2026-12-28'] });
    assert.equal(archived.body.studentAdjustments[0].joinedOn, '2026-12-21');
    assert.equal(archived.body.studentAdjustments[0].baseSessions, 1);

    const plannedEntries = [
      { date: '2026-12-07', startTime: '08:00', endTime: '09:00', isHoliday: true },
      { date: '2026-12-21', startTime: '10:00', endTime: '11:00', isHoliday: true },
      { date: '2026-12-21', startTime: '11:00', endTime: '12:00', isHoliday: true },
      { date: '2026-12-22', startTime: '08:00', endTime: '09:00' },
    ].map(entry => ({ ...entry, class: decemberClass._id }));
    await WeeklyTeachingPlan.create([
      { weekStart: '2026-12-07', entries: plannedEntries.slice(0, 1) },
      { weekStart: '2026-12-21', entries: plannedEntries.slice(1) },
    ]);
    const schedulePath = `/planned-schedule?classId=${decemberClass._id}&month=12&year=2026`;
    const preview = await request('GET', schedulePath, undefined, 'tuition');
    assert.equal(preview.statusCode, 200, preview.body.message);
    assert.deepEqual(preview.body.scheduledDates, [
      '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-22', '2026-12-28',
    ]);
    assert.deepEqual(preview.body.holidayDates, ['2026-12-07', '2026-12-21', '2026-12-21']);
    const planBilling = await request('POST', '', {
      ...monthBody, totalSessions: 99, holidayDates: [], useWeeklyPlan: true, feePerSession: 100000, studentAdjustments: rows,
    }, 'tuition');
    assert.equal(planBilling.statusCode, 200, planBilling.body.message);
    assert.equal(planBilling.body.totalSessions, 7);
    assert.equal(planBilling.body.holidaySessions, 3);
    assert.deepEqual(planBilling.body.holidayDates, preview.body.holidayDates);
    assert.deepEqual(planBilling.body.studentAdjustments.map(row => row.baseSessions), [1, null, 0, 3]);

    const newGroup = await Class.create({ name: 'Lớp mới' });
    const added = await request('POST', '/admin-add', { classId: newGroup._id, studentId: fixed._id }, 'class-enrollments');
    assert.equal(added.statusCode, 201);
    assert.equal(added.body.joinedOn, localDay(new Date(added.body.reviewedAt)));
    assert.equal((await request('POST', `/${newGroup._id}/students`, { studentId: legacy._id }, 'classes')).statusCode, 200);
    const directEnrollment = await ClassEnrollment.findOne({ class: newGroup._id, student: legacy._id });
    assert.equal(directEnrollment.joinedOn, localDay(directEnrollment.reviewedAt));
    assert.equal((await request('DELETE', `/${newGroup._id}/students/${legacy._id}`, undefined, 'classes')).statusCode, 200);
    assert.equal(await ClassEnrollment.findById(directEnrollment._id), null);
    assert.equal((await ClassEnrollment.findOne({ class: decemberClass._id, student: legacy._id })).status, 'approved');
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
