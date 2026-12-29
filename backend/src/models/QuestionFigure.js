const mongoose = require('mongoose');

// One figure per question text, so each question is sent to Gemini only once.
const questionFigureSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  question: { type: String, required: true },
  figure: { type: mongoose.Schema.Types.Mixed, default: null }, // null: the question needs no figure
}, { timestamps: true });

module.exports = mongoose.model('QuestionFigure', questionFigureSchema);
