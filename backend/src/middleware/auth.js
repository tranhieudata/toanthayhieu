const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { studentAccountRestriction } = require('../utils/studentAccount');

const authenticate = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies?.token) {
    token = req.cookies.token;
  }

  if (!token) {
    return res.status(401).json({ message: 'Chưa đăng nhập' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id);
    if (!req.user) return res.status(401).json({ message: 'Token không hợp lệ' });
    next();
  } catch {
    return res.status(401).json({ message: 'Token không hợp lệ hoặc đã hết hạn' });
  }
};

const requireActiveStudent = (req, res, next) => {
  const code = studentAccountRestriction(req.user);
  if (!code) return next();
  return res.status(403).json({
    code,
    message: code === 'ACCOUNT_PENDING_APPROVAL' ? 'Tài khoản đang chờ duyệt' : 'Tài khoản đã bị khóa',
  });
};

const protect = (req, res, next) => authenticate(req, res, () => requireActiveStudent(req, res, next));

const adminOnly = (req, res, next) => {
  if (req.user && req.user.role === 'admin') return next();
  return res.status(403).json({ message: 'Chỉ admin mới có quyền truy cập' });
};

// Optional auth: load req.user if token present, but don't fail if not
const optionalProtect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies?.token) {
    token = req.cookies.token;
  }
  if (!token) return requireActiveStudent(req, res, next);
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id);
  } catch {
    // Invalid token - treat as unauthenticated
  }
  return requireActiveStudent(req, res, next);
};

module.exports = { authenticate, protect, adminOnly, optionalProtect };
