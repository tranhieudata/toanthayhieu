const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');

const User = require('../src/models/User');
const Class = require('../src/models/Class');
const ClassEnrollment = require('../src/models/ClassEnrollment');
const Lesson = require('../src/models/Lesson');
const Level = require('../src/models/Level');

test('only explicitly selected exams appear in a course and their content follows class access', { timeout: 60000 }, async () => {
  process.env.JWT_SECRET = 'course-exams-test-only';
  const database = `course_exams_test_${Date.now()}_${process.pid}`;
  let server;

  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const [admin, student, pending] = await User.create([
      { name: 'Admin', email: 'admin@course-exams.invalid', role: 'admin' },
      { name: 'Student', email: 'student@course-exams.invalid' },
      { name: 'Pending enrollment', email: 'pending@course-exams.invalid' },
    ]);

    const app = express();
    app.use(express.json());
    app.use('/api/courses', require('../src/routes/courses'));
    app.use('/api/exams', require('../src/routes/exams'));
    app.use('/api/lessons', require('../src/routes/lessons'));
    app.use('/api/teaching-sessions', require('../src/routes/teachingSessions'));
    server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });

    async function request(user, url, body, method = body ? 'POST' : 'GET') {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/api${url}`, {
        method,
        headers: {
          Authorization: `Bearer ${jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET)}`,
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: response.status, data: response.status === 204 ? null : await response.json() };
    }

    const created = await request(admin, '/courses', { title: 'Luyện đề Toán 9', description: 'Đề luyện tập', level: null });
    assert.equal(created.status, 201);
    const courseId = created.data._id;
    assert.equal(await Lesson.countDocuments({ course: courseId }), 0);

    const [courseClass, otherClass] = await Class.create([
      { name: '9A', courses: [courseId] },
      { name: '9B' },
    ]);
    await ClassEnrollment.create([
      { student: student._id, class: courseClass._id, status: 'approved' },
      { student: student._id, class: otherClass._id, status: 'approved' },
      { student: pending._id, class: courseClass._id, status: 'pending' },
      { student: pending._id, class: otherClass._id, status: 'approved' },
    ]);

    const future = new Date(Date.now() + 3600000).toISOString();
    const level = await Level.create({ name: 'Lớp 9', grade: 9 });
    const sharedExam = await request(admin, '/exams', {
      title: 'Đề số 1', course: courseId, lesson: null, level: level._id,
      content: '<p>Câu hỏi</p>', solutionContent: '<p>Đáp án</p>',
      classSchedules: [{ class: otherClass._id, startDate: future }, { class: courseClass._id }],
    });
    assert.equal(sharedExam.status, 201);
    assert.equal(sharedExam.data.lesson, null);
    const examId = sharedExam.data._id;
    const unassigned = await request(admin, '/exams', { title: 'Đề chưa giao', course: courseId });
    const otherExam = await request(admin, '/exams', { title: 'Đề lớp khác', course: courseId, classSchedules: [{ class: otherClass._id }] });
    await request(admin, '/exams', { title: 'Đề ngoài khóa học', classSchedules: [{ class: courseClass._id }] });

    const bankExam = await request(admin, '/exams', {
      title: 'Đề trong ngân hàng', isTemplate: true, content: '<p>Câu hỏi tự luyện</p>', solutionContent: '<p>Đáp án riêng</p>',
      examPackage: { meta: { grade: 8 }, questions: { essay: [{ number: 1, question: 'Câu tự luận', solution: 'Đáp án tự luận' }] } },
    });
    const bankId = bankExam.data._id;

    const listPath = `/exams?courseId=${courseId}&summary=true`;
    const studentPath = `/exams/student?courseId=${courseId}`;
    assert.deepEqual((await request(admin, listPath)).data, []);
    assert.deepEqual((await request(student, studentPath)).data, []);
    const attach = exam => `/courses/${courseId}/exams/${exam}`;
    assert.equal((await request(student, attach(examId), undefined, 'PUT')).status, 403);
    for (const selected of [examId, bankId, otherExam.data._id, examId]) {
      assert.equal((await request(admin, attach(selected), undefined, 'PUT')).status, 200);
    }

    const weekStart = '2026-11-02';
    const weekPlan = '/teaching-sessions/week-plan';
    const slot = { class: String(courseClass._id), date: weekStart, startTime: '19:00', endTime: '20:00', exam: bankId };
    const planned = await request(admin, weekPlan, { weekStart, entries: [slot] }, 'PUT');
    assert.equal(planned.status, 200, JSON.stringify(planned.data));
    const reopened = await request(admin, `${weekPlan}?weekStart=${weekStart}`);
    assert.equal(reopened.data.entries[0].exam, bankId);
    assert.equal(reopened.data.entries[0].lesson, null);
    assert.equal(reopened.data.entries[0].topic, 'Đề trong ngân hàng');
    const planner = await request(admin, `/teaching-sessions/planner?classId=${courseClass._id}&date=${weekStart}&startTime=19:00`);
    assert.equal(planner.status, 200, JSON.stringify(planner.data));
    assert.equal(planner.data.exam._id, bankId);
    assert.equal(planner.data.currentSession.plannedExam._id, bankId);
    const journal = await request(admin, `/teaching-sessions/${planner.data.currentSession._id}`, { status: 'completed' }, 'PUT');
    assert.equal(journal.status, 200);
    assert.equal(journal.data.plannedExam._id, bankId);
    assert.equal((await request(admin, weekPlan, { weekStart, entries: [{ ...slot, class: String(otherClass._id) }] }, 'PUT')).status, 400);

    const lesson = await Lesson.create({ title: 'Bài học cũ', course: courseId });
    await request(admin, '/exams', { title: 'Đề theo bài học', lesson: lesson._id, classSchedules: [{ class: courseClass._id }] });
    const picker = await request(admin, '/exams?picker=true');
    assert.equal(picker.data.find(exam => exam._id === bankId).isTemplate, true);
    assert.equal('content' in picker.data.find(exam => exam._id === bankId), false);
    assert.equal(picker.data.find(exam => exam._id === examId).level.grade, 9);
    assert.deepEqual(picker.data.find(exam => exam._id === bankId).examPackage, { meta: { grade: 8 } });

    const adminList = await request(admin, listPath);
    assert.equal(adminList.status, 200);
    const previousOrder = [examId, bankId, otherExam.data._id];
    assert.deepEqual(adminList.data.map(exam => exam._id), previousOrder);
    assert.equal('content' in adminList.data.find(exam => exam._id === examId), false);
    assert.equal((await request(pending, studentPath)).status, 403);

    const orderPath = `/courses/${courseId}/exams/order`;
    const nextOrder = [bankId, otherExam.data._id, examId];
    assert.equal((await request(student, orderPath, { previousOrder, examIds: nextOrder }, 'PUT')).status, 403);
    assert.equal((await request(admin, orderPath, { previousOrder, examIds: [bankId, examId, examId] }, 'PUT')).status, 400);
    assert.equal((await request(admin, orderPath, { previousOrder, examIds: [bankId, examId, unassigned.data._id] }, 'PUT')).status, 400);
    assert.deepEqual(await request(admin, orderPath, { previousOrder, examIds: nextOrder }, 'PUT'), { status: 200, data: { examIds: nextOrder } });
    assert.equal((await request(admin, orderPath, { previousOrder, examIds: nextOrder }, 'PUT')).status, 409);
    assert.deepEqual((await request(admin, listPath)).data.map(exam => exam._id), nextOrder);

    const studentList = await request(student, studentPath);
    assert.equal(studentList.status, 200);
    assert.deepEqual(studentList.data.map(exam => exam._id), [bankId, examId]);
    const listedExam = studentList.data.find(exam => exam._id === examId);
    assert.equal(listedExam.class._id, String(courseClass._id));
    assert.equal(listedExam.startDate, null);
    for (const field of ['content', 'solutionContent', 'examPackage', 'classSchedules']) assert.equal(field in listedExam, false);
    assert.equal(studentList.data.find(exam => exam._id === bankId).practiceOnly, true);
    assert.equal((await request(student, `/exams/student/${unassigned.data._id}`)).status, 403);
    assert.equal((await request(pending, `/exams/student/${examId}?classId=${courseClass._id}`)).status, 403);
    assert.equal((await request(student, `/exams/student/${examId}?classId=${otherClass._id}`)).status, 403);

    const courseScope = `courseId=${courseId}&classId=${courseClass._id}`;
    const bankPreview = `/exams/student/${bankId}?${courseScope}&preview=true`;
    assert.equal((await request(pending, bankPreview)).status, 403);
    const preview = await request(student, bankPreview);
    assert.equal(preview.status, 200);
    assert.equal(preview.data.description, '<p>Câu hỏi tự luyện</p>');
    assert.equal('solutionContent' in preview.data, false);
    assert.equal('solution' in preview.data.examPackage.questions.essay[0], false);
    assert.equal((await request(student, `/exams/student/${bankId}`)).status, 403);
    assert.equal((await request(student, `/exams/student/${bankId}/submit?${courseScope}`, { imageUrls: ['/test.jpg'] })).status, 403);

    const detail = await request(student, `/exams/student/${examId}?${courseScope}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.data.class._id, String(courseClass._id));
    assert.equal('solutionContent' in detail.data, false);
    assert.equal((await request(student, `/exams/student/${examId}/submit?classId=${otherClass._id}`, { imageUrls: ['/test.jpg'] })).status, 403);
    const submission = await request(student, `/exams/student/${examId}/submit?${courseScope}`, { imageUrls: ['/test.jpg'] });
    assert.equal(submission.status, 200);
    assert.equal(submission.data.class, String(courseClass._id));
    const afterSubmission = await request(student, studentPath);
    assert.equal(afterSubmission.data.find(exam => exam._id === examId).myResult.status, 'pending');

    const visibilityPath = `${attach(examId)}/visibility`;
    assert.equal((await request(student, visibilityPath, { isVisible: false }, 'PUT')).status, 403);
    assert.equal((await request(admin, `${attach(unassigned.data._id)}/visibility`, { isVisible: false }, 'PUT')).status, 404);
    assert.deepEqual((await request(admin, visibilityPath, { isVisible: false }, 'PUT')).data, { isVisible: false });
    assert.equal((await request(admin, listPath)).data.find(exam => exam._id === examId).isVisible, false);
    assert.deepEqual((await request(student, studentPath)).data.map(exam => exam._id), [bankId]);
    assert.equal((await request(student, `/exams/student/${examId}?${courseScope}&preview=true`)).status, 403);
    assert.equal((await request(student, `/exams/student/${examId}/submit?${courseScope}`, { imageUrls: ['/test.jpg'] })).status, 403);
    assert.equal((await request(admin, attach(examId), undefined, 'PUT')).data.isVisible, false);
    assert.equal((await request(admin, visibilityPath, { isVisible: true }, 'PUT')).data.isVisible, true);
    assert.equal((await request(student, `/exams/student/${examId}?${courseScope}&preview=true`)).status, 200);

    assert.equal((await request(admin, attach(bankId), undefined, 'DELETE')).status, 204);
    assert.equal((await request(student, bankPreview)).status, 403);
    assert.deepEqual((await request(student, studentPath)).data.map(exam => exam._id), [examId]);
    assert.equal((await request(admin, `/exams/${bankId}`)).status, 200);
    const previewExercise = await request(admin, '/exams', {
      title: 'Bài tập từ xem trước', course: courseId, lesson: lesson._id, level: level._id,
    });
    const attached = await request(admin, attach(previewExercise.data._id), undefined, 'PUT');
    assert.equal(attached.data.lesson, String(lesson._id));
    const refreshed = await request(admin, listPath);
    assert.deepEqual(refreshed.data.filter(item => item.lesson === String(lesson._id)).map(item => item._id), [previewExercise.data._id]);
    const holiday = { ...slot, date: '2026-11-09', exam: null, isHoliday: true };
    const savedWeek = await request(admin, weekPlan, { weekStart: holiday.date, entries: [holiday] }, 'PUT');
    assert.equal(savedWeek.status, 200);
    const calendarPath = '/teaching-sessions?includeHolidays=true&classId=';
    const calendar = await request(admin, calendarPath + courseClass._id);
    assert.deepEqual(calendar.data.holidays, [{ date: holiday.date, startTime: holiday.startTime }]);
    assert.ok(calendar.data.sessions.some(session => session.status === 'completed'));
    assert.deepEqual((await request(admin, calendarPath + otherClass._id)).data.holidays, []);
    const Homework = require('../src/models/Homework');
    await Homework.create([courseClass, otherClass].map(group => ({
      title: 'Bài tập ' + group.name, class: group._id, createdBy: admin._id,
      lesson: lesson._id, sourceExam: previewExercise.data._id,
    })));
    const assignmentsPath = `/lessons/${lesson._id}/assignments`;
    const all = await request(admin, assignmentsPath);
    assert.equal(all.status, 200);
    assert.ok(all.data.exams.some(item => item.title === 'Đề theo bài học'));
    assert.ok(all.data.exams.some(item => item._id === previewExercise.data._id));
    assert.ok(!all.data.exams.some(item => item._id === examId));
    assert.ok(all.data.homeworks.some(item => item.title === 'Bài tập 9B'));
    const scoped = await request(admin, assignmentsPath + '?classId=' + courseClass._id);
    assert.ok(scoped.data.homeworks.some(item => item.sourceExam === previewExercise.data._id));
    assert.ok(scoped.data.homeworks.every(item => item.class._id === String(courseClass._id)));
    assert.equal((await request(student, assignmentsPath)).status, 403);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
