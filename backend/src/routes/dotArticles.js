const { createHash, randomBytes } = require('node:crypto');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const multer = require('multer');
const router = require('express').Router();
const { protect, adminOnly } = require('../middleware/auth');
const ArticleKey = require('../models/ArticleKey');
const User = require('../models/User');
const Article = require('../models/Article');
const { articleInput, save } = require('../controllers/articleController');
const { prepareArticle } = require('../utils/dotArticle');

const digest = token => createHash('sha256').update(token).digest('hex');
const handle = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(() =>
  res.status(500).json({ message: 'Không thể xử lý yêu cầu đăng bài. Vui lòng thử lại.' }));

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.route('/key').all(protect, adminOnly, (req, res, next) => {
  if (!req.user.isActive) return res.sendStatus(403);
  next();
}).get(handle(async (req, res) => {
  const key = await ArticleKey.findOne({ _id: req.user._id, expiresAt: { $gt: new Date() } });
  res.json(key ? { active: true, canPublish: key.canPublish, expiresAt: key.expiresAt } : { active: false });
})).post(handle(async (req, res) => {
  if (typeof req.body?.canPublish !== 'boolean') return res.status(400).json({ message: 'Cần chọn quyền đăng bài.' });
  const token = 'tth_' + randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 90 * 86400000);
  const { canPublish } = req.body;
  await ArticleKey.updateOne({ _id: req.user._id }, { $set: { digest: digest(token), expiresAt, canPublish } }, { upsert: true });
  res.status(201).json({ token, expiresAt, canPublish, active: true });
})).delete(handle(async (req, res) => {
  await ArticleKey.deleteOne({ _id: req.user._id });
  res.status(204).end();
}));

const authenticate = handle(async (req, res, next) => {
  const token = /^Bearer (tth_[a-f0-9]{64})$/.exec(req.get('Authorization') || '')?.[1];
  const key = token && await ArticleKey.findOne({ digest: digest(token), expiresAt: { $gt: new Date() } });
  const admin = key && await User.findOne({ _id: key._id, role: 'admin', isActive: true }).select('_id');
  if (!admin) return res.status(401).json({ message: 'Khóa đăng bài không hợp lệ hoặc đã hết hạn.' });
  req.user = admin;
  req.canPublishArticle = key.canPublish;
  next();
});

router.post('/verify', authenticate, (req, res) => res.json({ canPublish: req.canPublishArticle }));

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
}).single('file');

function imageType(bytes) {
  if (bytes.length < 12) return null;
  const prefix = bytes.subarray(0, 12).toString('hex');
  if (prefix.startsWith('ffd8ff')) return 'jpg';
  if (prefix.startsWith('89504e470d0a1a0a')) return 'png';
  if (/^47494638(37|39)61/.test(prefix)) return 'gif';
  if (/^52494646.{8}57454250$/.test(prefix)) return 'webp';
  return null;
}

router.post('/images', authenticate, (req, res, next) => {
  uploadImage(req, res, error => {
    if (error?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Ảnh vượt quá 5 MB.' });
    if (error || !req.file) return res.status(400).json({ message: 'Gửi một ảnh trong trường file.' });
    next();
  });
}, handle(async (req, res) => {
  const ext = imageType(req.file.buffer);
  const mime = ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
  if (!ext || req.file.mimetype !== mime) {
    return res.status(415).json({ message: 'Cần ảnh JPG, PNG, GIF hoặc WebP đúng định dạng.' });
  }
  const name = 'article-' + randomBytes(20).toString('hex') + '.' + ext;
  const directory = path.join(__dirname, '../../uploads');
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, name), req.file.buffer, { flag: 'wx' });
  res.status(201).json({ url: '/uploads/' + name });
}));

function validate(req, res, next) {
  if (!req.is('application/json')) return res.status(415).json({ message: 'Yêu cầu Content-Type: application/json.' });
  try {
    req.body = articleInput(prepareArticle(req.body));
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
  if (req.body.status === 'published' && !req.canPublishArticle) {
    return res.status(403).json({ message: 'Khóa này chỉ có quyền lưu nháp.' });
  }
  next();
}

router.post('/preview', authenticate, validate, handle(async (req, res) => {
  if (await Article.exists({ slug: req.body.slug })) return res.status(409).json({ message: 'Đường dẫn đã được sử dụng.' });
  res.json(req.body);
}));

router.post('/', authenticate, validate, save);
module.exports = router;
