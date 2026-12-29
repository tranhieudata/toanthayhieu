const express = require('express');
const router = express.Router();
const { optionalProtect } = require('../middleware/auth');
const { getQuestionFigure } = require('../controllers/figureController');

router.post('/', optionalProtect, getQuestionFigure);

module.exports = router;
