// Администратор: модерация отзывов
const express = require('express');
const { Review, User, Product } = require('../../models');
const v = require('../../utils/validate');
const { notFound } = require('../../utils/httpError');
const reviews = require('../../services/reviews');
const adminLog = require('../../services/adminLog');

const router = express.Router();

router.get('/', async (req, res) => {
  const status = v.oneOf(req.query.status, 'статус', ['published', 'hidden'], { optional: true });
  const filter = status ? { status } : {};
  const page = v.int(req.query.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const limit = 20;
  const [total, list] = await Promise.all([
    Review.countDocuments(filter),
    Review.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  const [users, products] = await Promise.all([
    User.find({ _id: { $in: list.map((r) => r.userId) } }).select('email').lean(),
    Product.find({ _id: { $in: list.map((r) => r.productId) } }).select('title').lean(),
  ]);
  const uMap = new Map(users.map((u) => [String(u._id), u.email]));
  const pMap = new Map(products.map((p) => [String(p._id), p.title]));
  res.json({
    items: list.map((r) => ({
      id: r._id,
      productId: r.productId,
      productTitle: pMap.get(String(r.productId)) || '—',
      userEmail: uMap.get(String(r.userId)) || '',
      rating: r.rating,
      sizeFit: r.sizeFit,
      size: r.size,
      comment: r.comment,
      images: r.images,
      status: r.status,
      moderationComment: r.moderationComment,
      createdAt: r.createdAt,
    })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

// PATCH /api/admin/reviews/:id { status: published|hidden, moderationComment }
router.patch('/:id', async (req, res) => {
  const b = v.obj(req.body, 'тело запроса');
  const status = v.oneOf(b.status, 'статус', ['published', 'hidden']);
  const moderationComment = v.str(b.moderationComment, 'комментарий', { max: 300, optional: true });
  const before = await Review.findById(v.objectId(req.params.id)).lean();
  if (!before) throw notFound('Отзыв не найден');
  const after = await Review.findByIdAndUpdate(before._id, { $set: { status, moderationComment } }, { new: true }).lean();
  await reviews.recalcRating(after.productId);
  await adminLog.log(req, { action: status === 'hidden' ? 'hide' : 'publish', entity: 'review', entityId: after._id, summary: `Отзыв ${status === 'hidden' ? 'скрыт' : 'опубликован'}`, before, after });
  res.json({ ok: true });
});

module.exports = router;
