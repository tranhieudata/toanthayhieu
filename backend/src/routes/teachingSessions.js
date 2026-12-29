const express = require('express');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/auth');
const { todayMaterials } = require('../services/todayMaterials');
const { getWeeklyTeachingPlan, saveWeeklyTeachingPlan } = require('../controllers/weeklyTeachingPlanController');
const {
  getTeachingSessions,
  getTeachingSessionById,
  getTeachingPlanner,
  getHomeworkOptions,
  getLessonProgress,
  generateParentSummary,
  createTeachingSession,
  updateTeachingSession,
  deleteTeachingSession,
} = require('../controllers/teachingSessionController');

router.get('/today', protect, async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store').json(await todayMaterials(req.user));
  } catch (error) {
    console.error('Today materials:', error.message);
    res.status(500).json({ message: 'Không tải được bài học và bài tập hôm nay.' });
  }
});
router.get('/planner', protect, adminOnly, getTeachingPlanner);
router.get('/lesson-progress', protect, adminOnly, getLessonProgress);
router.get('/homework-options', protect, adminOnly, getHomeworkOptions);
router.get('/week-plan', protect, adminOnly, getWeeklyTeachingPlan);
router.put('/week-plan', protect, adminOnly, saveWeeklyTeachingPlan);
router.post('/parent-summary', protect, adminOnly, generateParentSummary);
router.get('/', protect, adminOnly, getTeachingSessions);
router.get('/:id', protect, adminOnly, getTeachingSessionById);
router.post('/', protect, adminOnly, createTeachingSession);
router.put('/:id', protect, adminOnly, updateTeachingSession);
router.delete('/:id', protect, adminOnly, deleteTeachingSession);

module.exports = router;
