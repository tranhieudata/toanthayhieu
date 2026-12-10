const ClassEnrollment = require('../models/ClassEnrollment');
const Class = require('../models/Class');
const User = require('../models/User');
const { localDay } = require('../utils/communityRules');

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function studentParticipationDay(student) {
  return student?.createdAt ? localDay(student.createdAt) : '';
}

function joinedDay(enrollment, student) {
  if (enrollment?.joinedOn) return enrollment.joinedOn;
  if (enrollment?.status === 'approved' && enrollment.reviewedAt) return localDay(enrollment.reviewedAt);
  return studentParticipationDay(student);
}

async function getClassJoinDates(classId, studentIds) {
  if (!studentIds.length) return new Map();
  const [enrollments, students] = await Promise.all([
    ClassEnrollment.find({ class: classId, student: { $in: studentIds } }).select('student joinedOn status reviewedAt').lean(),
    User.find({ _id: { $in: studentIds } }).select('createdAt').lean(),
  ]);
  const byStudent = new Map(enrollments.map(enrollment => [String(enrollment.student), enrollment]));
  return new Map(students.map(student => [String(student._id), joinedDay(byStudent.get(String(student._id)), student)]));
}

async function getStudentClassJoinDates(students) {
  const studentIds = students.map(student => student._id);
  const byStudent = new Map(students.map(student => [String(student._id), student]));
  const rows = new Map(studentIds.map(id => [String(id), []]));
  if (!rows.size) return rows;

  const classes = await Class.find({ students: { $in: studentIds } }).select('name students').sort({ name: 1, _id: 1 }).lean();
  if (!classes.length) return rows;
  const enrollments = await ClassEnrollment.find({ class: { $in: classes.map(group => group._id) }, student: { $in: studentIds } })
    .select('class student joinedOn status reviewedAt').lean();
  const byEnrollment = new Map(enrollments.map(enrollment => [`${enrollment.class}:${enrollment.student}`, enrollment]));

  for (const group of classes) {
    for (const studentId of group.students) {
      rows.get(String(studentId))?.push({
        classId: group._id, className: group.name,
        joinedOn: joinedDay(byEnrollment.get(`${group._id}:${studentId}`), byStudent.get(String(studentId))),
      });
    }
  }
  return rows;
}

async function approveClassEnrollment(classId, student, adminId, alreadyMember = false) {
  const filter = { student: student._id, class: classId };
  const reviewedAt = new Date();
  const approval = { status: 'approved', reviewedBy: adminId, reviewedAt, joinedOn: localDay(reviewedAt), adminNote: 'Thêm trực tiếp bởi admin' };
  const identity = { studentName: student.name || '', studentEmail: student.email || '' };
  const updated = await ClassEnrollment.findOneAndUpdate(
    { ...filter, status: { $ne: 'approved' } }, { $set: { ...approval, ...identity } }, { new: true }
  );
  return updated || ClassEnrollment.findOneAndUpdate(
    filter,
    { $set: identity, $setOnInsert: alreadyMember ? { ...approval, joinedOn: studentParticipationDay(student) || approval.joinedOn } : approval },
    { upsert: true, new: true }
  );
}

module.exports = { isCalendarDate, studentParticipationDay, joinedDay, getClassJoinDates, getStudentClassJoinDates, approveClassEnrollment };
