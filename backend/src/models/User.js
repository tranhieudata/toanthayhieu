const mongoose = require('mongoose');

const tuitionDiscountSchema = new mongoose.Schema({
  discountType: { type: String, enum: ['percent', 'fixed'], required: true },
  discountValue: { type: Number, min: 0, required: true },
}, { _id: false });

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    password: { type: String, select: false },
    avatar: { type: String, default: '' },
    dateOfBirth: { type: String, default: '' },
    theme: { type: String, enum: ['light', 'dark'], default: 'light' },
    role: { type: String, enum: ['student', 'admin'], default: 'student' },
    tuitionDiscount: { type: tuitionDiscountSchema },
    googleId: { type: String },
    facebookId: { type: String },
    phone: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    awaitingApproval: { type: Boolean, default: false },
    lastLoginAt: { type: Date },
    loginCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
