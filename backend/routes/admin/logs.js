// Администратор: журнал операций (деньги и баллы) и журнал действий администраторов
const express = require('express');
const { Transaction, AdminAction, User } = require('../../models');
const v = require('../../utils/validate');
const { TYPES } = require('../../models/Transaction');

const router = express.Router();

async function transactionsFilter(q) {
  const filter = {};
  const type = v.oneOf(q.type, 'тип', TYPES, { optional: true });
  if (type) filter.type = type;
  const currency = v.oneOf(q.currency, 'валюта', ['rub', 'points'], { optional: true });
  if (currency) filter.currency = currency;
  const email = v.str(q.email, 'email', { max: 254, optional: true });
  if (email) {
    const users = await User.find({ email: new RegExp(v.escapeRegex(email), 'i') }).select('_id').limit(50).lean();
    filter.userId = { $in: users.map((u) => u._id) };
  }
  return filter;
}

// GET /api/admin/logs/transactions
router.get('/transactions', async (req, res) => {
  const filter = await transactionsFilter(req.query);
  const page = v.int(req.query.page, 'страница', { min: 1, max: 10000, optional: true }) || 1;
  const limit = 30;
  const [total, list] = await Promise.all([
    Transaction.countDocuments(filter),
    Transaction.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  const users = await User.find({ _id: { $in: list.map((t) => t.userId) } }).select('email').lean();
  const uMap = new Map(users.map((u) => [String(u._id), u.email]));
  res.json({ items: list.map((t) => ({ ...t, userEmail: uMap.get(String(t.userId)) || '' })), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// GET /api/admin/logs/actions — журнал действий администраторов («было» / «стало»)
router.get('/actions', async (req, res) => {
  const filter = {};
  const entity = v.str(req.query.entity, 'объект', { max: 30, optional: true, pattern: /^[a-zA-Z]+$/ });
  if (entity) filter.entity = entity;
  const action = v.str(req.query.action, 'действие', { max: 30, optional: true, pattern: /^[a-z]+$/ });
  if (action) filter.action = action;
  const page = v.int(req.query.page, 'страница', { min: 1, max: 10000, optional: true }) || 1;
  const limit = 30;
  const [total, list] = await Promise.all([
    AdminAction.countDocuments(filter),
    AdminAction.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  const entities = await AdminAction.distinct('entity');
  res.json({ items: list, total, page, pages: Math.max(1, Math.ceil(total / limit)), entities });
});

module.exports = router;
module.exports.transactionsFilter = transactionsFilter;
