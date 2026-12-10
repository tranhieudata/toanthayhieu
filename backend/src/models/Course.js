const mongoose = require('mongoose');

const courseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    thumbnail: { type: String, default: '' },
    level: { type: mongoose.Schema.Types.ObjectId, ref: 'Level' },
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isPublished: { type: Boolean, default: false },
    totalLessons: { type: Number, default: 0 },
    exams: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Exam' }], select: false },
    hiddenExams: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Exam' }], select: false },
    duration: { type: String, default: '' },
    tags: [{ type: String }],
  },
  { timestamps: true }
);

module.exports = mongoose.model('Course', courseSchema);
