const express = require('express');
const router = express.Router();
const { optionalProtect } = require('../middleware/auth');
const { getQuestionFigure, getBackwardMap } = require('../controllers/figureController');

router.post('/', optionalProtect, getQuestionFigure);
router.post('/backward', optionalProtect, getBackwardMap);

module.exports = router;
