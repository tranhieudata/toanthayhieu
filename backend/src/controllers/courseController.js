const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const Exam = require('../models/Exam');
const { isValidObjectId } = require('mongoose');

// GET /api/courses
const getCourses = async (req, res) => {
  try {
    const { level, search, page = 1, limit = 12 } = req.query;
    const filter = { isPublished: true };
    if (level) filter.level = level;
    if (search) filter.title = { $regex: search, $options: 'i' };

    const total = await Course.countDocuments(filter);
    const courses = await Course.find(filter)
      .populate('instructor', 'name avatar')
      .populate('level', 'name bgColor textColor')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    res.json({ courses, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/courses/:id
const getCourseById = async (req, res) => {
  try {
    const course = await Course.findById(req.params.id)
      .populate('instructor', 'name avatar')
      .populate('level', 'name bgColor textColor');
    if (!course) return res.status(404).json({ message: 'Không tìm thấy khóa học' });
    res.json(course);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/courses (admin)
const createCourse = async (req, res) => {
  try {
    const course = await Course.create({ ...req.body, instructor: req.user._id });
    res.status(201).json(course);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// PUT /api/courses/:id (admin)
const updateCourse = async (req, res) => {
  try {
    const course = await Course.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!course) return res.status(404).json({ message: 'Không tìm thấy khóa học' });
    res.json(course);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// DELETE /api/courses/:id (admin)
const deleteCourse = async (req, res) => {
  try {
    await Course.findByIdAndDelete(req.params.id);
    res.json({ message: 'Xóa khóa học thành công' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// POST /api/courses/:id/enroll
const enrollCourse = async (req, res) => {
  try {
    const existing = await Enrollment.findOne({ user: req.user._id, course: req.params.id });
    if (existing) return res.status(400).json({ message: 'Bạn đã đăng ký khóa học này' });
    const enrollment = await Enrollment.create({ user: req.user._id, course: req.params.id });
    res.status(201).json(enrollment);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// GET /api/courses/all (admin - includes unpublished)
const getAllCoursesAdmin = async (req, res) => {
  try {
    const courses = await Course.find()
      .populate('instructor', 'name')
      .populate('level', 'name bgColor textColor')
      .sort({ createdAt: -1 });
    res.json(courses);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateCourseExam = async (req, res) => {
  try {
    const { id, examId } = req.params;
    if (![id, examId].every(value => isValidObjectId(value))) {
      return res.status(400).json({ message: 'Mã khóa học hoặc mã đề không hợp lệ' });
    }
    if (req.method === 'DELETE') {
      const result = await Course.updateOne({ _id: id }, { $pull: { exams: examId, hiddenExams: examId } });
      if (!result.matchedCount) return res.status(404).json({ message: 'Không tìm thấy khóa học' });
      return res.sendStatus(204);
    }
    const exam = await Exam.findById(examId).select('title lesson isTemplate classSchedules').populate('classSchedules.class', 'name');
    if (!exam) return res.status(404).json({ message: 'Không tìm thấy đề kiểm tra' });
    const appended = await Course.findOneAndUpdate(
      { _id: id, exams: { $ne: examId } },
      { $push: { exams: examId } },
      { new: true }
    ).select('hiddenExams');
    const course = appended || await Course.findOne({ _id: id, exams: examId }).select('hiddenExams');
    if (!course) return res.status(404).json({ message: 'Không tìm thấy khóa học' });
    return res.json({ ...exam.toObject(), isVisible: !course.hiddenExams.some(hiddenId => hiddenId.equals(exam._id)) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const setCourseExamVisibility = async (req, res) => {
  try {
    const { id, examId } = req.params;
    const { isVisible } = req.body || {};
    if (![id, examId].every(value => isValidObjectId(value)) || typeof isVisible !== 'boolean') {
      return res.status(400).json({ message: 'Thông tin hiển thị đề không hợp lệ' });
    }
    const update = isVisible ? { $pull: { hiddenExams: examId } } : { $addToSet: { hiddenExams: examId } };
    const result = await Course.updateOne({ _id: id, exams: examId }, update);
    if (!result.matchedCount) return res.status(404).json({ message: 'Đề không có trong khóa học' });
    return res.json({ isVisible });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const reorderCourseExams = async (req, res) => {
  try {
    const { id } = req.params;
    const { previousOrder, examIds } = req.body || {};
    if (!isValidObjectId(id) || !Array.isArray(previousOrder) || !Array.isArray(examIds) ||
        ![...previousOrder, ...examIds].every(value => typeof value === 'string' && isValidObjectId(value))) {
      return res.status(400).json({ message: 'Danh sách thứ tự đề không hợp lệ' });
    }
    const previousIds = previousOrder.map(value => value.toLowerCase());
    const nextIds = examIds.map(value => value.toLowerCase());
    const previousSet = new Set(previousIds);
    if (previousSet.size !== previousIds.length || previousSet.size !== new Set(nextIds).size ||
        previousIds.length !== nextIds.length || !nextIds.every(examId => previousSet.has(examId))) {
      return res.status(400).json({ message: 'Thứ tự mới phải gồm đúng các đề đang có trong khóa học' });
    }
    const result = await Course.updateOne({ _id: id, exams: previousIds }, { $set: { exams: nextIds } });
    if (!result.matchedCount) return res.status(409).json({ message: 'Danh sách đề đã thay đổi. Vui lòng chọn lại thứ tự.' });
    return res.json({ examIds: nextIds });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

module.exports = { getCourses, getCourseById, createCourse, updateCourse, deleteCourse, enrollCourse, getAllCoursesAdmin, updateCourseExam, setCourseExamVisibility, reorderCourseExams };
