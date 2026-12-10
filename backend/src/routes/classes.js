const express = require('express');
const router = express.Router();
const { protect, adminOnly, optionalProtect } = require('../middleware/auth');
const {
  getClasses, getClassById, createClass, updateClass, deleteClass,
  addStudentToClass, removeStudentFromClass, toggleClassLesson, getClassStats, updateStudentJoinDate,
} = require('../controllers/classController');

router.get('/', optionalProtect, getClasses);
router.get('/:id/stats', protect, adminOnly, getClassStats);
router.get('/:id', optionalProtect, getClassById);
router.post('/', protect, adminOnly, createClass);
router.put('/:id', protect, adminOnly, updateClass);
router.delete('/:id', protect, adminOnly, deleteClass);
router.post('/:id/students', protect, adminOnly, addStudentToClass);
router.delete('/:id/students/:studentId', protect, adminOnly, removeStudentFromClass);
router.patch('/:id/students/:studentId/joined-on', protect, adminOnly, updateStudentJoinDate);
router.patch('/:id/lessons/:lessonId/toggle', protect, adminOnly, toggleClassLesson);

module.exports = router;
