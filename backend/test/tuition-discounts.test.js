const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const Class = require('../src/models/Class');
const TuitionRecord = require('../src/models/TuitionRecord');
const User = require('../src/models/User');
require('../src/models/Course');
const { getClassById } = require('../src/controllers/classController');
const { getTuitionRecord, getRevenueReport, upsertTuitionRecord } = require('../src/controllers/tuitionController');
const { tuitionSummary } = require('../src/services/telegramData');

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

test('account discounts automatically apply to new tuition records and preserve saved amounts', async () => {
  const database = `tuition_discounts_test_${Date.now()}_${process.pid}`;
  let server;
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const user = await User.create({ name: 'Admin', email: 'admin@example.test', role: 'admin' });
    process.env.JWT_SECRET = 'tuition-discounts-test-only';
    const app = express();
    app.use(express.json());
    app.use('/api/users', require('../src/routes/users'));
    server = await new Promise(resolve => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const token = jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET);
    async function request(method, path, body) {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/users${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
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
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    if (mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
