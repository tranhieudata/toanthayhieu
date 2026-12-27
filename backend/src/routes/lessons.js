const express = require('express');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/auth');
const { management: review } = require('../controllers/gardenReviewController');
router.get('/:id/review', protect, adminOnly, review.get);
router.put('/:id/review', protect, adminOnly, review.save);
router.post('/:id/review/generate', protect, adminOnly, review.generate);
const { getLessons, getLessonById, getLessonBundle, getLessonAssignments, createLesson, updateLesson, reorderLessons, setLessonSection, deleteLesson, toggleLessonStatus, generateLessonContent, addCriteria, updateCriteria, deleteCriteria } = require('../controllers/lessonController');

router.get('/', protect, getLessons);
router.post('/generate-content', protect, adminOnly, generateLessonContent);
router.patch('/reorder', protect, adminOnly, reorderLessons);
router.patch('/section', protect, adminOnly, setLessonSection);
router.get('/:id/bundle', protect, getLessonBundle);
router.get('/:id/assignments', protect, adminOnly, getLessonAssignments);
router.get('/:id', protect, getLessonById);
router.post('/', protect, adminOnly, createLesson);
router.put('/:id', protect, adminOnly, updateLesson);
router.patch('/:id/toggle', protect, adminOnly, toggleLessonStatus);
router.delete('/:id', protect, adminOnly, deleteLesson);

// Criteria routes
router.post('/:id/criteria', protect, adminOnly, addCriteria);
router.put('/:id/criteria/:criteriaId', protect, adminOnly, updateCriteria);
router.delete('/:id/criteria/:criteriaId', protect, adminOnly, deleteCriteria);

module.exports = router;
