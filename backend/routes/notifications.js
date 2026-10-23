// Уведомления: список, непрочитанные, отметка прочтения, поток событий в реальном времени
const express = require('express');
const { Notification } = require('../models');
const v = require('../utils/validate');
const { verifyToken } = require('../middleware/auth');
const notify = require('../services/notify');

const router = express.Router();
router.use(verifyToken);

// GET /api/notifications/stream — Server-Sent Events
router.get('/stream', (req, res) => {
  notify.subscribe(req, res);
});

// GET /api/notifications?page=
router.get('/', async (req, res) => {
  const page = v.int(req.query.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const limit = 15;
  const filter = { userId: req.user._id };
  const [total, unread, items] = await Promise.all([
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, isRead: false }),
    Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  res.json({
    items: items.map((n) => ({ id: n._id, type: n.type, title: n.title, text: n.text, link: n.link, isRead: n.isRead, createdAt: n.createdAt })),
    total,
    unread,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

// GET /api/notifications/unread-count
router.get('/unread-count', async (req, res) => {
  res.json({ count: await Notification.countDocuments({ userId: req.user._id, isRead: false }) });
});

// POST /api/notifications/read-all
router.post('/read-all', async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, isRead: false }, { $set: { isRead: true } });
  res.json({ ok: true });
});

// POST /api/notifications/:id/read — только своё уведомление
router.post('/:id/read', async (req, res) => {
  await Notification.updateOne({ _id: v.objectId(req.params.id), userId: req.user._id }, { $set: { isRead: true } });
  res.json({ ok: true });
});

module.exports = router;
