const TuitionRecord = require('../models/TuitionRecord');
const Class = require('../models/Class');
const User = require('../models/User');
const { isValidObjectId } = require('mongoose');
const { billingMonthKey, calculateTuition, scheduledTuitionDates, tuitionBaseSessions } = require('../services/tuitionAmounts');
const { loadTuitionPlanEntries, loadTuitionWeeklyPlan } = require('../services/tuitionWeeklyPlan');
const { getClassJoinDates } = require('../services/classJoinDates');

function validPeriod(month, year) {
  return Number.isInteger(month) && month >= 1 && month <= 12
    && Number.isInteger(year) && year >= 1900 && year <= 9999;
}

const getPlannedTuitionHolidays = async (req, res) => {
  try {
    const { classId } = req.query;
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!isValidObjectId(classId) || !validPeriod(month, year)) {
      return res.status(400).json({ message: 'Lớp hoặc tháng học phí không hợp lệ' });
    }
    const entries = await loadTuitionPlanEntries(classId, billingMonthKey(month, year));
    const holidays = entries.filter(entry => entry.isHoliday)
      .map(({ date, startTime, endTime, note }) => ({ date, startTime, endTime, note }));
    holidays.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
    res.json(holidays);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getPlannedTuitionSchedule = async (req, res) => {
  try {
    const { classId } = req.query;
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!isValidObjectId(classId) || !validPeriod(month, year)) {
      return res.status(400).json({ message: 'Lớp hoặc tháng học phí không hợp lệ' });
    }
    const classroom = await Class.findById(classId).select('schedules startDate endDate isActive').lean();
    if (!classroom) return res.status(404).json({ message: 'Không tìm thấy lớp học' });
    res.json(await loadTuitionWeeklyPlan(classroom, billingMonthKey(month, year)));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/tuition?classId=&month=&year=
const getTuitionRecord = async (req, res) => {
  try {
    const { classId, month, year } = req.query;
    if (!classId || !month || !year) {
      return res.status(400).json({ message: 'Thiếu classId, month hoặc year' });
    }
    const record = await TuitionRecord.findOne({ class: classId, month: Number(month), year: Number(year) }).lean();
    if (record) {
      const studentIds = (record.studentAdjustments || []).map((a) => a.student).filter(Boolean);
      const students = await User.find({ _id: { $in: studentIds } }).select('name email').lean();
      const studentMap = new Map(students.map((student) => [String(student._id), student]));

      record.studentAdjustments = (record.studentAdjustments || []).map((a) => {
        const student = studentMap.get(String(a.student));
        return {
          ...a,
          student: student || a.student,
          studentName: a.studentName || student?.name || '',
          studentEmail: a.studentEmail || student?.email || '',
        };
      });
    }
    res.json(record || null);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/tuition  — create or replace a tuition record for class+month+year
const upsertTuitionRecord = async (req, res) => {
  try {
    const { classId, month, year, totalSessions, holidaySessions, holidayDates, feePerSession, studentAdjustments, note } = req.body;
    const useWeeklyPlan = req.body.useWeeklyPlan === true;
    if (!classId || !month || !year || (!useWeeklyPlan && totalSessions == null) || feePerSession == null) {
      return res.status(400).json({ message: 'Thiếu thông tin bắt buộc' });
    }

    const period = { month: Number(month), year: Number(year) };
    if (!validPeriod(period.month, period.year)) {
      return res.status(400).json({ message: 'Tháng hoặc năm học phí không hợp lệ' });
    }
    const [existingRecord, classroom] = await Promise.all([
      TuitionRecord.findOne({ class: classId, ...period }),
      Class.findById(classId).select('students schedules startDate endDate isActive').lean(),
    ]);
    if (!classroom) return res.status(404).json({ message: 'Không tìm thấy lớp học' });

    let billing;
    let plannedHolidays;
    if (useWeeklyPlan) {
      const { plannedHolidays: holidays, ...schedule } = await loadTuitionWeeklyPlan(classroom, billingMonthKey(period.month, period.year));
      plannedHolidays = holidays;
      billing = { ...period, ...schedule };
    } else {
      const scheduledDates = existingRecord?.scheduledDates ?? scheduledTuitionDates(classroom.schedules || [], period.month, period.year);
      const holidayCount = Number(holidaySessions) || 0;
      const datedHolidays = holidayDates ?? (existingRecord?.holidayDates || []).slice(0, holidayCount);
      const remainingDates = [...scheduledDates];
      if (!Array.isArray(datedHolidays) || datedHolidays.length > holidayCount || datedHolidays.some(date => {
        const index = remainingDates.indexOf(date);
        if (index === -1) return true;
        remainingDates.splice(index, 1);
        return false;
      })) {
        return res.status(400).json({ message: 'Ngày nghỉ phải thuộc lịch của tháng và không vượt số buổi nghỉ' });
      }
      billing = { ...period, scheduledDates, holidayDates: datedHolidays, totalSessions: Number(totalSessions), holidaySessions: holidayCount };
    }
    const roster = new Set((classroom.students || []).map(String));
    const joinDates = await getClassJoinDates(classId, [...roster]);
    const existingAdjustmentByStudent = new Map(
      (existingRecord?.studentAdjustments || []).map((adj) => [
        String(adj.student?._id || adj.student),
        adj,
      ])
    );

    const submittedAdjustments = studentAdjustments || [];
    const newStudentIds = submittedAdjustments
      .map(a => a.student?._id || a.student)
      .filter(id => id && !existingAdjustmentByStudent.has(String(id)));
    const students = newStudentIds.length
      ? await User.find({ _id: { $in: newStudentIds }, role: 'student' }).select('tuitionDiscount').lean()
      : [];
    const discountsByStudent = new Map(students.map(student => [String(student._id), student.tuitionDiscount]));

    const adjustments = submittedAdjustments.map(a => {
      const studentId = a.student?._id || a.student;
      const previous = existingAdjustmentByStudent.get(String(studentId));
      const discount = previous || discountsByStudent.get(String(studentId));
      const inClass = roster.has(String(studentId));
      const joinedOn = inClass ? joinDates.get(String(studentId)) || '' : previous?.joinedOn || '';
      return {
        student: studentId,
        studentName: a.studentName || a.name || a.student?.name || '',
        studentEmail: a.studentEmail || a.email || a.student?.email || '',
        joinedOn,
        baseSessions: inClass ? tuitionBaseSessions(billing, joinedOn) : previous?.baseSessions ?? null,
        absentSessions: Number(a.absentSessions) || 0,
        extraSessions: Number(a.extraSessions) || 0,
        discountType: discount?.discountType ?? 'fixed',
        discountValue: discount?.discountValue ?? 0,
        isPaid: a.isPaid != null ? !!a.isPaid : !!previous?.isPaid,
        paidAt: a.isPaid != null ? (a.isPaid ? (a.paidAt || previous?.paidAt || new Date()) : null) : (previous?.paidAt || null),
        note: a.note || '',
      };
    });

    const record = await TuitionRecord.findOneAndUpdate(
      { class: classId, ...period },
      {
        class: classId,
        ...billing,
        feePerSession: Number(feePerSession),
        studentAdjustments: adjustments,
        note: note || '',
        createdBy: req.user._id,
      },
      { upsert: true, new: true, runValidators: true }
    ).populate('studentAdjustments.student', 'name email');

    res.json(useWeeklyPlan ? { ...record.toObject(), plannedHolidays } : record);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/tuition/list?classId=  — list all records for a class
const listTuitionRecords = async (req, res) => {
  try {
    const { classId } = req.query;
    if (!classId) return res.status(400).json({ message: 'Thiếu classId' });
    const records = await TuitionRecord.find({ class: classId })
      .sort({ year: -1, month: -1 })
      .select('month year totalSessions holidaySessions feePerSession note createdAt');
    res.json(records);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// DELETE /api/tuition/:id
const deleteTuitionRecord = async (req, res) => {
  try {
    await TuitionRecord.findByIdAndDelete(req.params.id);
    res.json({ message: 'Đã xóa bản ghi học phí' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// PATCH /api/tuition/class-fee  — update feePerSession on Class model
const updateClassFee = async (req, res) => {
  try {
    const { classId, feePerSession } = req.body;
    if (!classId || feePerSession == null) return res.status(400).json({ message: 'Thiếu classId hoặc feePerSession' });
    const cls = await Class.findByIdAndUpdate(classId, { feePerSession: Number(feePerSession) }, { new: true });
    if (!cls) return res.status(404).json({ message: 'Không tìm thấy lớp' });
    res.json(cls);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// PATCH /api/tuition/payment - mark one student's tuition row as paid/unpaid
const updateTuitionPayment = async (req, res) => {
  try {
    const { recordId, adjustmentId, classId, className, month, year, studentId, studentName, isPaid } = req.body;
    if ((!recordId || !adjustmentId) && (!month || !year || (!classId && !className) || (!studentId && !studentName))) {
      return res.status(400).json({ message: 'Thiếu thông tin dòng học phí cần cập nhật' });
    }

    let resolvedClassId = classId;
    if (!resolvedClassId && className) {
      const cls = await Class.findOne({ name: className }).select('_id');
      resolvedClassId = cls?._id;
    }

    const record = recordId
      ? await TuitionRecord.findById(recordId).populate('studentAdjustments.student', 'name email')
      : await TuitionRecord.findOne({ class: resolvedClassId, month: Number(month), year: Number(year) }).populate('studentAdjustments.student', 'name email');
    if (!record) return res.status(404).json({ message: 'Không tìm thấy bảng học phí' });

    const adjustment = adjustmentId
      ? record.studentAdjustments.id(adjustmentId)
      : record.studentAdjustments.find((item) => {
          const sameStudentId = studentId && String(item.student?._id || item.student) === String(studentId);
          const sameStudentName = studentName && (item.student?.name === studentName || item.studentName === studentName);
          return sameStudentId || sameStudentName;
        });
    if (!adjustment) return res.status(404).json({ message: 'Không tìm thấy học sinh trong bảng học phí' });

    adjustment.isPaid = !!isPaid;
    adjustment.paidAt = adjustment.isPaid ? (adjustment.paidAt || new Date()) : null;
    await record.save();

    res.json({ recordId, adjustmentId, isPaid: adjustment.isPaid, paidAt: adjustment.paidAt });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/tuition/revenue?fromMonth=1&fromYear=2026&toMonth=6&toYear=2026
const getRevenueReport = async (req, res) => {
  try {
    const { fromMonth, fromYear, toMonth, toYear } = req.query;
    if (!fromMonth || !fromYear || !toMonth || !toYear) {
      return res.status(400).json({ message: 'Thiếu tham số: fromMonth, fromYear, toMonth, toYear' });
    }
    const fm = Number(fromMonth), fy = Number(fromYear);
    const tm = Number(toMonth), ty = Number(toYear);
    if (fy * 12 + fm > ty * 12 + tm) {
      return res.status(400).json({ message: 'Tháng bắt đầu phải trước hoặc bằng tháng kết thúc' });
    }

    const records = await TuitionRecord.find({
      $and: [
        { $or: [{ year: { $gt: fy } }, { year: fy, month: { $gte: fm } }] },
        { $or: [{ year: { $lt: ty } }, { year: ty, month: { $lte: tm } }] },
      ],
    })
      .populate('class', 'name')
      .populate('studentAdjustments.student', 'name email')
      .sort({ year: 1, month: 1 });

    const rows = [];
    let total = 0;
    let paidTotal = 0;
    let unpaidTotal = 0;

    for (const record of records) {
      for (const adj of record.studentAdjustments) {
        const { sessions, netFeePerSession, amount } = calculateTuition(record, adj);
        if (amount > 0) {
          const isPaid = !!adj.isPaid;
          rows.push({
            recordId: record._id,
            adjustmentId: adj._id,
            month: record.month,
            year: record.year,
            classId: record.class?._id || record.class,
            className: record.class?.name || '',
            studentName: adj.student?.name || adj.studentName || '',
            studentEmail: adj.student?.email || adj.studentEmail || '',
            studentId: adj.student?._id || adj.student,
            sessions,
            feePerSession: record.feePerSession,
            netFeePerSession,
            amount,
            isPaid,
            paidAt: adj.paidAt,
          });
          total += amount;
          if (isPaid) paidTotal += amount;
          else unpaidTotal += amount;
        }
      }
    }

    // Sort rows within each month group by className then studentName
    rows.sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      if (a.month !== b.month) return a.month - b.month;
      if (a.className !== b.className) return a.className.localeCompare(b.className, 'vi');
      return a.studentName.localeCompare(b.studentName, 'vi');
    });

    res.json({ rows, total, paidTotal, unpaidTotal });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

module.exports = { getTuitionRecord, upsertTuitionRecord, listTuitionRecords, deleteTuitionRecord, updateClassFee, getRevenueReport, updateTuitionPayment, getPlannedTuitionHolidays, getPlannedTuitionSchedule };
