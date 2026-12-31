const mongoose = require('mongoose');

// One backward-reasoning map per question text, so each question is sent to Gemini only once.
const backwardMapSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  question: { type: String, required: true },
  map: { type: mongoose.Schema.Types.Mixed, default: null }, // null: the text is not a problem to solve
}, { timestamps: true });

module.exports = mongoose.model('BackwardMap', backwardMapSchema);
