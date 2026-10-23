// Заказы покупателя: расчёт, оформление, список, просмотр, отмена, возврат
const express = require('express');
const { Order } = require('../models');
const v = require('../utils/validate');
const { notFound } = require('../utils/httpError');
const { verifyToken } = require('../middleware/auth');
const { limiters } = require('../middleware/security');
const orders = require('../services/orders');

const router = express.Router();
router.use(verifyToken);

// Ограничитель частоты применяется, только когда вводится промокод (перебор кодов)
const promoLimiter = (req, res, next) => (req.body && req.body.promoCode ? limiters.promo(req, res, next) : next());

// Представление заказа для клиента
function orderView(o) {
  return {
    id: o._id,
    number: o.number,
    type: o.type,
    items: o.items.map((i) => ({
      id: i._id,
      productId: i.productId,
      listingId: i.listingId,
      teamId: i.teamId,
      title: i.title,
      category: i.category,
      size: i.size,
      image: i.image,
      price: i.price,
      quantity: i.quantity,
      kitDiscount: i.kitDiscount,
      promoDiscount: i.promoDiscount,
      personalization: i.personalization,
    })),
    subtotal: o.subtotal,
    discount: o.discount,
    kitDiscount: o.kitDiscount,
    promoDiscount: o.promoDiscount,
    promoCode: o.promoCode,
    bonusUsed: o.bonusUsed,
    bonusEarned: o.bonusEarned,
    deliveryCost: o.deliveryCost,
    total: o.total,
    address: o.address,
    status: o.status,
    statusHistory: o.statusHistory,
    hasPersonalization: o.items.some((i) => i.personalization),
    createdAt: o.createdAt,
  };
}

// POST /api/orders/preview — расчёт суммы с промокодом и баллами
router.post('/preview', promoLimiter, async (req, res) => {
  const body = v.obj(req.body || {}, 'тело запроса');
  const promoCode = v.str(body.promoCode, 'промокод', { max: 30, optional: true });
  const data = await orders.preview(req.user, { promoCode, bonus: body.bonus });
  res.json({
    items: data.items,
    summary: data.summary,
    hasIssues: data.hasIssues,
    promo: data.promo ? { code: data.promo.code, type: data.promo.type, amount: data.promo.amount, teamId: data.promo.teamId } : null,
    bonusAvailable: req.user.bonusPoints,
    balance: req.user.balance,
    lastAddress: req.user.lastAddress,
  });
});

// POST /api/orders — оформить заказ из корзины (оплата с баланса)
router.post('/', promoLimiter, async (req, res) => {
  const { order } = await orders.checkout(req.user, req.body);
  res.status(201).json({ order: orderView(order) });
});

// GET /api/orders — мои заказы
router.get('/', async (req, res) => {
  const page = v.int(req.query.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const limit = 10;
  const filter = { userId: req.user._id };
  const [total, list] = await Promise.all([
    Order.countDocuments(filter),
    Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  res.json({ items: list.map(orderView), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// GET /api/orders/:id — только свой заказ
router.get('/:id', async (req, res) => {
  const order = await Order.findOne({ _id: v.objectId(req.params.id), userId: req.user._id }).lean();
  if (!order) throw notFound('Заказ не найден');
  res.json({ order: orderView(order) });
});

// POST /api/orders/:id/cancel — отмена до отправки
router.post('/:id/cancel', async (req, res) => {
  const order = await orders.cancel(v.objectId(req.params.id), { userId: req.user._id });
  res.json({ order: orderView(order) });
});

// POST /api/orders/:id/return — возврат после получения
router.post('/:id/return', async (req, res) => {
  const order = await orders.requestReturn(v.objectId(req.params.id), req.user._id);
  res.json({ order: orderView(order) });
});

module.exports = router;
module.exports.orderView = orderView;
