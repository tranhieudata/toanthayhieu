const mongoose = require('mongoose');

const weeklyTeachingPlanSchema = new mongoose.Schema({
  weekStart: { type: String, required: true, unique: true },
  entries: [{
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    lesson: { type: mongoose.Schema.Types.ObjectId, ref: 'Lesson', default: null },
    extraLessons: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Lesson' }],
    exam: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', default: null },
    // BTVN chosen for the slot; null means the exercises of its lessons, [] means none.
    homeworkExams: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Exam' }], default: undefined },
    isHoliday: { type: Boolean, default: false },
    topic: { type: String, default: '', maxlength: 500 },
    note: { type: String, default: '', maxlength: 2000 },
  }],
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('WeeklyTeachingPlan', weeklyTeachingPlanSchema);
