const mongoose = require('mongoose');

// Texts written by the AI assistant: lesson preparations and parent reports.
// Writing takes up to a minute or two, so the page polls `status`.
const assistantDraftSchema = new mongoose.Schema({
  kind: { type: String, enum: ['prep', 'report'], required: true },
  key: { type: String, required: true, unique: true },
  class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  status: { type: String, enum: ['running', 'ready', 'failed'], default: 'running' },
  run: { type: String, default: '' },
  startedAt: { type: Date, default: Date.now },
  error: { type: String, default: '' },
  request: { type: String, default: '' },
  data: { type: mongoose.Schema.Types.Mixed, default: null },
}, { timestamps: true, minimize: false });

module.exports = mongoose.model('AssistantDraft', assistantDraftSchema);
