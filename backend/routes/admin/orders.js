// Администратор: заказы и смена статусов
const express = require('express');
const { Order, User } = require('../../models');
const v = require('../../utils/validate');
const { ORDER_STATUSES } = require('../../config/constants');
const orders = require('../../services/orders');
const adminLog = require('../../services/adminLog');
const { orderView } = require('../orders');

const router = express.Router();

// GET /api/admin/orders?status=&q=&type=&page=
router.get('/', async (req, res) => {
  const filter = {};
  const status = v.oneOf(req.query.status, 'статус', ORDER_STATUSES, { optional: true });
  if (status) filter.status = status;
  const type = v.oneOf(req.query.type, 'тип', ['shop', 'resale'], { optional: true });
  if (type) filter.type = type;
  const q = v.str(req.query.q, 'поиск', { max: 80, optional: true });
  if (q) {
    const users = await User.find({ email: new RegExp(v.escapeRegex(q), 'i') }).select('_id').limit(50).lean();
    filter.$or = [{ number: new RegExp(v.escapeRegex(q), 'i') }, { userId: { $in: users.map((u) => u._id) } }];
  }
  const page = v.int(req.query.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const limit = 20;
  const [total, list] = await Promise.all([
    Order.countDocuments(filter),
    Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  const users = await User.find({ _id: { $in: list.map((o) => o.userId) } }).select('email').lean();
  const uMap = new Map(users.map((u) => [String(u._id), u.email]));
  res.json({
    items: list.map((o) => ({ ...orderView(o), userEmail: uMap.get(String(o.userId)) || '', next: orders.TRANSITIONS[o.status] })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

// PATCH /api/admin/orders/:id/status { status }
router.patch('/:id/status', async (req, res) => {
  const id = v.objectId(req.params.id);
  const to = v.oneOf(v.obj(req.body, 'тело запроса').status, 'статус', ORDER_STATUSES);
  const before = await Order.findById(id).lean();
  const after = await orders.adminSetStatus(id, to);
  await adminLog.log(req, {
    action: 'status',
    entity: 'order',
    entityId: id,
    summary: `Заказ ${after.number}: ${before ? before.status : ''} → ${to}`,
    before: before ? { status: before.status } : null,
    after: { status: after.status },
  });
  res.json({ order: orderView(after) });
});

module.exports = router;
