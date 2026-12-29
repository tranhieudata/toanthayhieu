const mongoose = require('mongoose');

// One active key per admin. Rotating replaces the digest atomically.
const articleKeySchema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  digest: { type: String, required: true, unique: true, select: false },
  canPublish: { type: Boolean, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model('ArticleKey', articleKeySchema);
