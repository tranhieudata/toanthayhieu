const express = require('express');
const router = express.Router();
const { protect, adminOnly } = require('../middleware/auth');
const assistant = require('../controllers/assistantController');

router.use(protect, adminOnly);
router.get('/overview', assistant.getOverview);
router.post('/week-plan', assistant.suggestPlan);
router.get('/prep', assistant.getPrep);
router.post('/prep', assistant.createPrep);
router.get('/reports', assistant.getReports);
router.post('/reports', assistant.createReport);
router.get('/drafts/:id', assistant.getDraft);
router.put('/drafts/:id', assistant.saveReport);
router.post('/chat', assistant.chat);

module.exports = router;
