// Личный кабинет: данные, запомненные размеры, баланс и пополнение, история операций
const express = require('express');
const { User, Transaction } = require('../models');
const v = require('../utils/validate');
const { badRequest } = require('../utils/httpError');
const { verifyToken } = require('../middleware/auth');
const { RULES, APPAREL_SIZES, AUTHENTIC_SIZES, ONE_SIZE, SHOE_SIZES_US } = require('../config/constants');
const wallet = require('../services/wallet');

const router = express.Router();
router.use(verifyToken);

// Верхняя граница баланса — защита от переполнения и ошибок ввода
const MAX_BALANCE = 10 * RULES.TOPUP_MAX;

// GET /api/profile
router.get('/', (req, res) => {
  res.json({ user: req.user.toPublic() });
});

// PATCH /api/profile — имя и запомненные размеры
router.patch('/', async (req, res) => {
  const body = v.obj(req.body, 'тело запроса');
  const set = {};
  if (body.name !== undefined) set.name = v.str(body.name, 'имя', { max: 60, optional: true });
  if (body.savedSizes !== undefined) {
    const s = v.obj(body.savedSizes, 'размеры');
    if (s.apparel !== undefined) {
      set['savedSizes.apparel'] = v.oneOf(s.apparel, 'размер одежды', [...APPAREL_SIZES, ...AUTHENTIC_SIZES, ONE_SIZE], { optional: true }) || '';
    }
    if (s.shoesUS !== undefined) set['savedSizes.shoesUS'] = v.oneOf(s.shoesUS, 'размер обуви', SHOE_SIZES_US, { optional: true }) || '';
  }
  // role, balance и прочие поля из запроса игнорируются
  const user = await User.findByIdAndUpdate(req.user._id, { $set: set }, { new: true });
  res.json({ user: user.toPublic() });
});

// POST /api/profile/topup — пополнение баланса виртуальными деньгами
router.post('/topup', async (req, res) => {
  const amount = v.int(v.obj(req.body, 'тело запроса').amount, 'сумма', { min: 1, max: RULES.TOPUP_MAX });
  // Условное обновление: баланс не превысит верхнюю границу даже при параллельных запросах
  const user = await User.findOneAndUpdate(
    { _id: req.user._id, balance: { $lte: MAX_BALANCE - amount } },
    { $inc: { balance: amount } },
    { new: true }
  );
  if (!user) throw badRequest(`Баланс не может превышать ${MAX_BALANCE.toLocaleString('ru-RU')} ₽`);
  await wallet.record(user._id, 'topup', amount, { balanceAfter: user.balance, description: 'Пополнение баланса' });
  res.json({ user: user.toPublic() });
});

// GET /api/profile/transactions?currency=rub|points&page=1 — история операций
router.get('/transactions', async (req, res) => {
  const page = v.int(req.query.page, 'страница', { min: 1, max: 10000, optional: true }) || 1;
  const currency = v.oneOf(req.query.currency, 'валюта', ['rub', 'points'], { optional: true });
  const filter = { userId: req.user._id };
  if (currency) filter.currency = currency;
  const limit = 15;
  const [total, items] = await Promise.all([
    Transaction.countDocuments(filter),
    Transaction.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  res.json({
    items: items.map((t) => ({
      id: t._id,
      type: t.type,
      currency: t.currency,
      amount: t.amount,
      balanceAfter: t.balanceAfter,
      orderId: t.orderId,
      description: t.description,
      createdAt: t.createdAt,
    })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

module.exports = router;
