// Отзывы о товарах: просмотр, право на отзыв, создание с фото
const express = require('express');
const { Review, User, Product } = require('../models');
const v = require('../utils/validate');
const { badRequest, conflict, notFound } = require('../utils/httpError');
const { verifyToken } = require('../middleware/auth');
const { imagesUpload, saveImages, removeImages } = require('../middleware/upload');
const { maskEmail } = require('../utils/mask');
const { SIZE_FIT, RULES } = require('../config/constants');
const reviews = require('../services/reviews');

const router = express.Router();

const SORTS = { new: { createdAt: -1 }, rating_high: { rating: -1, createdAt: -1 }, rating_low: { rating: 1, createdAt: -1 } };

// GET /api/products/:id/reviews — опубликованные отзывы и сводка
router.get('/products/:id/reviews', async (req, res) => {
  const productId = v.objectId(req.params.id, 'товар');
  const page = v.int(req.query.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const sort = v.oneOf(req.query.sort, 'сортировка', Object.keys(SORTS), { optional: true }) || 'new';
  const withPhotos = v.bool(req.query.photos, 'с фото', { optional: true });
  const filter = { productId, status: 'published' };
  if (withPhotos) filter['images.0'] = { $exists: true };
  const limit = 5;
  const [total, list, summary] = await Promise.all([
    Review.countDocuments(filter),
    Review.find(filter).sort(SORTS[sort]).skip((page - 1) * limit).limit(limit).lean(),
    reviews.summary(productId),
  ]);
  const users = await User.find({ _id: { $in: list.map((r) => r.userId) } }).select('email name').lean();
  const uMap = new Map(users.map((u) => [String(u._id), u]));
  res.json({
    items: list.map((r) => {
      const u = uMap.get(String(r.userId));
      return {
        id: r._id,
        // Email автора показывается только в скрытом виде
        author: u ? (u.name ? `${u.name} (${maskEmail(u.email)})` : maskEmail(u.email)) : 'Покупатель',
        rating: r.rating,
        sizeFit: r.sizeFit,
        size: r.size,
        comment: r.comment,
        images: r.images,
        createdAt: r.createdAt,
      };
    }),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    summary,
  });
});

// GET /api/reviews/eligibility/:productId — может ли пользователь оставить отзыв
router.get('/reviews/eligibility/:productId', verifyToken, async (req, res) => {
  const productId = v.objectId(req.params.productId, 'товар');
  res.json(await reviews.eligibility(req.user._id, productId));
});

// POST /api/reviews — multipart: productId, rating, sizeFit, comment, images[] (до 5 фото)
router.post('/reviews', verifyToken, imagesUpload('images', RULES.REVIEW_MAX_IMAGES), async (req, res) => {
  const body = req.body || {};
  const productId = v.objectId(body.productId, 'товар');
  const rating = v.int(body.rating, 'оценка', { min: 1, max: 5 });
  const sizeFit = v.oneOf(body.sizeFit, 'посадка', Object.keys(SIZE_FIT));
  const comment = v.str(body.comment, 'комментарий', { max: RULES.REVIEW_MAX_LENGTH, optional: true });

  if (!(await Product.exists({ _id: productId }))) throw notFound('Товар не найден');
  const check = await reviews.eligibility(req.user._id, productId);
  if (!check.canReview) throw badRequest(check.reason);

  // Фото сохраняются только после всех проверок; при ошибке записи — удаляются
  const images = await saveImages(req.files, 'reviews');
  try {
    const review = await Review.create({ userId: req.user._id, productId, orderId: check.orderId, rating, sizeFit, size: check.size, comment, images });
    await reviews.recalcRating(productId);
    res.status(201).json({ review: { id: review._id } });
  } catch (err) {
    await removeImages(images);
    if (err.code === 11000) throw conflict('Вы уже оставили отзыв на этот товар');
    throw err;
  }
});

module.exports = router;
