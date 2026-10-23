// Администратор: пользователи — поиск, блокировка, роль
const express = require('express');
const { User, Order } = require('../../models');
const v = require('../../utils/validate');
const { badRequest, notFound } = require('../../utils/httpError');
const adminLog = require('../../services/adminLog');

const router = express.Router();

router.get('/', async (req, res) => {
  const filter = {};
  const q = v.str(req.query.q, 'поиск', { max: 80, optional: true });
  if (q) filter.$or = [{ email: new RegExp(v.escapeRegex(q), 'i') }, { name: new RegExp(v.escapeRegex(q), 'i') }];
  const role = v.oneOf(req.query.role, 'роль', ['user', 'admin'], { optional: true });
  if (role) filter.role = role;
  if (v.bool(req.query.blocked, 'заблокирован', { optional: true })) filter.isBlocked = true;
  const page = v.int(req.query.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const limit = 20;
  const [total, list] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  const counts = await Order.aggregate([
    { $match: { userId: { $in: list.map((u) => u._id) }, status: { $nin: ['cancelled', 'returned'] } } },
    { $group: { _id: '$userId', n: { $sum: 1 }, sum: { $sum: '$total' } } },
  ]);
  const cMap = new Map(counts.map((c) => [String(c._id), c]));
  res.json({
    items: list.map((u) => ({
      id: u._id,
      email: u.email,
      name: u.name,
      role: u.role,
      balance: u.balance,
      bonusPoints: u.bonusPoints,
      isBlocked: u.isBlocked,
      ordersCount: cMap.has(String(u._id)) ? cMap.get(String(u._id)).n : 0,
      ordersSum: cMap.has(String(u._id)) ? cMap.get(String(u._id)).sum : 0,
      createdAt: u.createdAt,
    })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

// PATCH /api/admin/users/:id { isBlocked?, role? }
router.patch('/:id', async (req, res) => {
  const id = v.objectId(req.params.id);
  if (String(id) === String(req.user._id)) throw badRequest('Нельзя заблокировать себя или снять с себя роль администратора');
  const b = v.obj(req.body, 'тело запроса');
  const set = {};
  if (b.isBlocked !== undefined) set.isBlocked = v.bool(b.isBlocked, 'блокировка');
  if (b.role !== undefined) set.role = v.oneOf(b.role, 'роль', ['user', 'admin']);
  if (!Object.keys(set).length) throw badRequest('Нечего менять');
  const before = await User.findById(id).lean();
  if (!before) throw notFound('Пользователь не найден');
  // Блокировка и смена роли завершают сессии пользователя (версия токена увеличивается)
  const after = await User.findByIdAndUpdate(id, { $set: set, $inc: { tokenVersion: 1 } }, { new: true }).lean();
  const what = set.isBlocked !== undefined ? (set.isBlocked ? 'заблокирован' : 'разблокирован') : `роль: ${set.role}`;
  await adminLog.log(req, { action: set.isBlocked !== undefined ? (set.isBlocked ? 'block' : 'unblock') : 'role', entity: 'user', entityId: id, summary: `${after.email} ${what}`, before, after });
  res.json({ ok: true });
});

module.exports = router;
