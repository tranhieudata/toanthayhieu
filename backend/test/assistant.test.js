const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { parseModelJson } = require('../src/services/gemini');
const { studentAliases } = require('../src/services/studentAliases');
const { unknownNumbers } = require('../src/services/assistant/parentReport');

test('LaTeX in the JSON of the model is repaired', () => {
  const raw = String.raw`{"a": "$\Delta = \\frac{1}{2} \frac{b}{2a} \times \neq \notin \{1\}$\nBước 2: \"đúng\"", "b": "\\\\ \u00e1 \/"}`;
  assert.deepEqual(parseModelJson('```json\n' + raw + '\n```'), {
    a: String.raw`$\Delta = \frac{1}{2} \frac{b}{2a} \times \neq \notin \{1\}$` + '\nBước 2: "đúng"', b: String.raw`\\ á /`,
  });
  assert.throws(() => parseModelJson('xin lỗi'));
});

test('student names, emails and phones are hidden and put back', () => {
  const aliases = studentAliases([{ _id: 1, name: 'Nguyễn Văn An' }, { _id: 2, name: 'Trần Bình' }, { _id: 3, name: 'Lê Bình' }]);
  const hidden = aliases.hide('nguyễn văn an và em An, bạn Bình; An toàn, Bình phương; a@b.vn 0912 345 678');
  assert.equal(hidden, '[HS1] và em [HS1], bạn [HS2] hoặc [HS3]; An toàn, Bình phương; [email] [số điện thoại]');
  assert.equal(aliases.show('Em [HS1] và [ HS 2 ], [HS9], HS3, 4HS1, HS99'), 'Em Nguyễn Văn An và Trần Bình, học sinh, Lê Bình, 4HS1, HS99');
  assert.equal(aliases.hide('Nguyễn Văn Anh'), 'Nguyễn Văn Anh');
});

test('scores that are not in the data are reported', () => {
  const source = '- 05/11 Kiểm tra: 7,5/10\nTrung bình: 7,5';
  assert.deepEqual(unknownNumbers('Con được 7.5/10, trung bình 7,5.', source), []);
  assert.deepEqual(unknownNumbers('Con được 8/10, học 12 buổi.', source), ['8/10', '12']);
});

test('assistant uses only saved data and never changes the plan', { timeout: 60000 }, async t => {
  const database = `assistant_test_${Date.now()}_${process.pid}`;
  try {
    await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { serverSelectionTimeoutMS: 3000 });
    const model = name => require(`../src/models/${name}`);
    const [User, Class, Course, Lesson, Session, Plan, Exam, Result, Homework, Submission, Enrollment, Draft] =
      ['User', 'Class', 'Course', 'Lesson', 'TeachingSession', 'WeeklyTeachingPlan', 'Exam', 'ExamResult', 'Homework', 'HomeworkSubmission', 'ClassEnrollment', 'AssistantDraft'].map(model);
    const { suggestWeekPlan } = require('../src/services/assistant/weekPlan');
    const { findSlot, writePrep } = require('../src/services/assistant/lessonPrep');
    const { classFacts, writeReport, assertReportable, factLines } = require('../src/services/assistant/parentReport');
    const { answerChat } = require('../src/services/assistant/chat');
    const { assistantOverview } = require('../src/services/assistant/overview');
    const { startDraft, draftView } = require('../src/services/assistant/shared');
    const { localTime, addDateDays } = require('../src/services/telegramApi');
    await Draft.init();

    const today = localTime().date;
    const day = offset => addDateDays(today, offset);
    const [admin, an, binh] = await User.create([
      { name: 'Thầy', email: 't@x.invalid', role: 'admin' }, { name: 'Nguyễn Văn An', email: 'an@x.invalid' }, { name: 'Trần Thị Bình', email: 'binh@x.invalid' },
    ]);
    const course = await Course.create({ title: 'Toán 9', description: 'x', instructor: admin._id });
    const other = await Course.create({ title: 'Toán 8', description: 'x', instructor: admin._id });
    const lessons = await Lesson.create([1, 2, 3, 4, 5].map(order => ({ title: `Bài ${order}`, course: course._id, order, content: `<p>Nội dung ${order}</p>` })));
    await Lesson.create({ title: 'Bài khối 8', course: other._id, order: 1 });
    const cls = await Class.create({ name: 'Lớp 9A', courses: [course._id], students: [an._id, binh._id], schedules: Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, startTime: '17:00', endTime: '18:30' })) });
    await Enrollment.create([{ student: an._id, class: cls._id, status: 'approved', joinedOn: day(-90) }, { student: binh._id, class: cls._id, status: 'approved', joinedOn: day(-2) }]);
    await Session.create([
      { class: cls._id, date: day(-10), startTime: '17:00', endTime: '18:30', status: 'completed', actualLesson: lessons[0]._id, teacherNote: 'Em Nguyễn Văn An hay nhầm dấu' },
      { class: cls._id, date: day(-5), startTime: '17:00', endTime: '18:30', status: 'partial', actualLesson: lessons[1]._id },
      { class: cls._id, date: day(-3), startTime: '17:00', endTime: '18:30', status: 'planned', plannedLesson: lessons[2]._id },
    ]);
    const exam = await Exam.create({ title: 'Kiểm tra 15 phút', classSchedules: [{ class: cls._id, startDate: day(-6), endDate: day(-5) }] });
    await Result.create({ exam: exam._id, student: an._id, class: cls._id, status: 'graded', totalScore: 7.25, maxScore: 10, autoFeedback: 'Nguyễn Văn An cần cẩn thận dấu', submittedAt: new Date(`${day(-5)}T03:00:00Z`) });
    const homework = await Homework.create({ title: 'BTVN Bài 1', class: cls._id, dueDate: new Date(`${day(-4)}T03:00:00Z`), createdBy: admin._id });
    assert.equal(await Submission.countDocuments({ homework: homework._id }), 0);

    const weekStart = '2027-03-01';
    const slot = (date, extra = {}) => ({ class: String(cls._id), date, startTime: '17:00', endTime: '18:30', topic: '', note: '', ...extra });

    await t.test('week plan maps codes to lessons of the class and fills gaps in order', async () => {
      await Plan.create({ weekStart: '2027-03-08', entries: [slot('2027-03-08', { lesson: lessons[4]._id, topic: 'Bài 5' })] });
      const prompts = [];
      const entries = [slot('2027-03-01'), slot('2027-03-02', { lesson: String(lessons[3]._id), topic: 'Bài 4' }), slot('2027-03-03'), slot('2027-03-04')];
      const { slots, notices } = await suggestWeekPlan({ weekStart, entries, request: 'bạn An cần ôn' }, async prompt => {
        prompts.push(prompt);
        return '{"slots":[{"slot":1,"lessons":["B99","b2","B2"],"note":"In đề\\nVẽ hình\\nThừa","reason":"Tiếp nối"},{"slot":2,"lessons":["B2"]}]}';
      });
      assert.deepEqual(slots.map(item => item.lessons.map(lesson => lesson.title)), [['Bài 3'], ['Bài 2']]);
      assert.equal(slots[0].note, 'In đề\nVẽ hình');
      assert.equal(notices.length, 1);
      assert.doesNotMatch(prompts[0], /Nguyễn Văn An|Bài 5|Bài khối 8|Bài 4 /);
      assert.match(prompts[0], /bạn \[HS1\] cần ôn/);
      assert.equal(await Plan.countDocuments(), 1);

      const failed = await suggestWeekPlan({ weekStart, entries }, async () => { throw new Error('down'); });
      assert.deepEqual(failed.slots.map(item => item.lessons[0].title), ['Bài 2', 'Bài 3']);
      assert.match(failed.notices[0], /thứ tự/);
      await assert.rejects(suggestWeekPlan({ weekStart, entries: [entries[1]] }), { status: 400 });
      await assert.rejects(suggestWeekPlan({ weekStart: '2020-03-02', entries: [slot('2020-03-02')] }), { status: 400 });
    });

    await t.test('lesson preparation reads the slot and is stored as a draft', async () => {
      const date = day(1), monday = require('../src/services/telegramApi').weekStart(date);
      await Plan.create({ weekStart: monday, entries: [slot(date, { lesson: lessons[2]._id, topic: 'Bài 3', note: 'Mang thước' })] });
      const options = { classId: String(cls._id), date, startTime: '17:00' };
      const found = await findSlot(options);
      const good = JSON.stringify({ goals: ['g'], timeline: [{ minutes: 90, title: 'Học', detail: 'x' }], examples: [{ level: 'Cơ bản', question: '$x^2$', solution: 'Em [HS1]' }], checklist: ['In đề'] });
      const answers = ['không phải JSON', good];
      const prep = await writePrep(found, options, async prompt => {
        assert.match(prompt, /THỜI LƯỢNG 90 phút/); assert.match(prompt, /Nội dung 3/); assert.match(prompt, /Mang thước/); assert.match(prompt, /học dở/);
        assert.doesNotMatch(prompt, /Nguyễn Văn An/);
        return answers.shift();
      });
      assert.equal(prep.examples[0].solution, 'Em Nguyễn Văn An');
      assert.equal(prep.content, 'Bài 3');
      await assert.rejects(findSlot({ ...options, startTime: '05:00' }), { status: 404 });

      const key = `prep:${options.classId}:${date}:17:00`;
      const fields = { kind: 'prep', key, class: cls._id };
      let release;
      const first = await startDraft(fields, () => new Promise(resolve => { release = resolve; }));
      const second = await startDraft(fields, () => assert.fail('must not run twice'));
      assert.equal(String(second.draft._id), String(first.draft._id));
      release(prep); await first.done;
      assert.equal((await Draft.findOne({ key })).data.content, 'Bài 3');
      const failing = await startDraft(fields, async () => { throw new Error('secret detail'); });
      await failing.done;
      const saved = await Draft.findOne({ key }).lean();
      assert.equal(saved.status, 'failed'); assert.equal(saved.data.content, 'Bài 3'); assert.doesNotMatch(saved.error, /secret/);
      assert.equal(draftView({ ...saved, status: 'running', startedAt: new Date(0) }).status, 'failed');

      const overview = await assistantOverview();
      assert.equal(overview.events.find(event => event.date === date).prepared, true);
      assert.equal(overview.events.find(event => event.date === day(2)).planned, false);
      assert.deepEqual(overview.unconfirmed.map(item => item.date), [day(-3)]);
    });

    await t.test('parent report counts only what is saved', async () => {
      const period = { classId: String(cls._id), from: day(-30), to: today };
      const facts = await classFacts(period);
      const [student, late] = facts.students;
      assert.equal(student.average, 7.3); assert.equal(student.assigned, 2); assert.deepEqual(student.missing, ['BTVN Bài 1']);
      assert.equal(late.assigned, 0); assert.equal(late.average, null);
      assert.equal(facts.sessions.length, 2); assert.equal(facts.tracksHomework, true);
      assert.throws(() => assertReportable(facts, late.id, ''), { status: 422 });
      assert.doesNotThrow(() => assertReportable(facts, late.id, 'Em mới vào lớp'));
      assert.throws(() => assertReportable(facts, String(admin._id), ''), { status: 404 });
      assert.doesNotMatch(factLines(facts, null).join('\n'), /Nguyễn|Trần/);

      const report = await writeReport(facts, { studentId: student.id, request: 'khen em An' }, async prompt => {
        assert.doesNotMatch(prompt, /Nguyễn Văn An|hay nhầm dấu/); assert.match(prompt, /7,25\/10/); assert.match(prompt, /em \[HS1\]/);
        return '**Kính gửi** phụ huynh em [HS1], con được 9/10.';
      });
      assert.equal(report.text, 'Kính gửi phụ huynh em Nguyễn Văn An, con được 9/10.');
      assert.deepEqual(report.check, ['9/10']);

      await Result.deleteMany({});
      assert.equal((await classFacts(period)).tracksHomework, false);
    });

    await t.test('chat hides names both ways', async () => {
      const text = await answerChat([{ role: 'user', text: 'Trần Thị Bình học thế nào?' }], async prompt => {
        assert.doesNotMatch(prompt, /Trần Thị Bình|Nguyễn Văn An|x\.invalid/); assert.match(prompt, /THẦY: \[HS2\] học thế nào/);
        return 'Em [HS2] chưa có bài chấm.';
      });
      assert.equal(text, 'Em Trần Thị Bình chưa có bài chấm.');
    });
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === database) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
