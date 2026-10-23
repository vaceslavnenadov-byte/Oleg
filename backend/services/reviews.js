// Отзывы: право на отзыв, пересчёт рейтинга, сводка посадки по размеру
const { Review, Order, Product } = require('../models');

// Есть ли у пользователя полученный (и не возвращённый) заказ с этим товаром
async function findEligibleOrder(userId, productId) {
  return Order.findOne({ userId, status: 'delivered', type: 'shop', 'items.productId': productId }).sort({ createdAt: -1 }).lean();
}

async function eligibility(userId, productId) {
  if (await Review.exists({ userId, productId })) return { canReview: false, reason: 'Вы уже оставили отзыв на этот товар' };
  const order = await findEligibleOrder(userId, productId);
  if (!order) return { canReview: false, reason: 'Отзыв можно оставить после получения товара' };
  const item = order.items.find((i) => String(i.productId) === String(productId));
  return { canReview: true, orderId: order._id, size: item ? item.size : '' };
}

// Пересчёт среднего рейтинга по опубликованным отзывам
async function recalcRating(productId) {
  const [agg] = await Review.aggregate([
    { $match: { productId, status: 'published' } },
    { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  await Product.updateOne(
    { _id: productId },
    { $set: { ratingAverage: agg ? Math.round(agg.avg * 10) / 10 : 0, ratingCount: agg ? agg.count : 0 } }
  );
}

// Сводка: распределение оценок и посадка «большинство пишет: …»
async function summary(productId) {
  const [ratings, fits] = await Promise.all([
    Review.aggregate([{ $match: { productId, status: 'published' } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]),
    Review.aggregate([{ $match: { productId, status: 'published' } }, { $group: { _id: '$sizeFit', n: { $sum: 1 } } }]),
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of ratings) distribution[r._id] = r.n;
  const counts = { small: 0, true: 0, large: 0 };
  for (const f of fits) counts[f._id] = f.n;
  const total = counts.small + counts.true + counts.large;
  const verdict = total ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : null;
  const count = Object.values(distribution).reduce((s, n) => s + n, 0);
  const average = count ? Math.round((Object.entries(distribution).reduce((s, [k, n]) => s + k * n, 0) / count) * 10) / 10 : 0;
  return { average, count, distribution, sizeFit: total ? { counts, total, verdict } : null };
}

module.exports = { eligibility, recalcRating, summary, findEligibleOrder };
