// Администратор: статистика продаж и экспорт CSV
const express = require('express');
const { Order, User, Variant, Product, Team, Player, ResaleListing, Drop, Transaction } = require('../../models');
const v = require('../../utils/validate');
const { CATEGORIES } = require('../../config/constants');
const { transactionsFilter } = require('./logs');

const router = express.Router();
const PAID = ['paid', 'assembling', 'shipped', 'delivered'];
const DAY = 24 * 60 * 60 * 1000;

function periodStart(q) {
  const days = v.int(q.days, 'период', { min: 1, max: 3650, optional: true }) || 30;
  return { days, since: new Date(Date.now() - days * DAY) };
}

// Выручка строки заказа: цена × количество минус скидки
const LINE_REVENUE = { $subtract: [{ $multiply: ['$items.price', '$items.quantity'] }, { $add: [{ $ifNull: ['$items.kitDiscount', 0] }, { $ifNull: ['$items.promoDiscount', 0] }] }] };

// GET /api/admin/stats?days=30
router.get('/stats', async (req, res) => {
  const { days, since } = periodStart(req.query);
  const match = { status: { $in: PAID }, createdAt: { $gte: since } };

  const [summary] = await Order.aggregate([
    { $match: match },
    { $group: { _id: null, revenue: { $sum: '$total' }, orders: { $sum: 1 }, resaleFees: { $sum: { $cond: [{ $eq: ['$type', 'resale'] }, { $subtract: ['$subtotal', '$sellerPayout'] }, 0] } } } },
  ]);
  const byDay = await Order.aggregate([
    { $match: match },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
  const byCategory = await Order.aggregate([
    { $match: { ...match, type: 'shop' } },
    { $unwind: '$items' },
    { $group: { _id: '$items.category', revenue: { $sum: LINE_REVENUE }, units: { $sum: '$items.quantity' } } },
    { $sort: { revenue: -1 } },
  ]);
  const byTeam = await Order.aggregate([
    { $match: { ...match, type: 'shop' } },
    { $unwind: '$items' },
    { $match: { 'items.teamId': { $ne: null } } },
    { $group: { _id: '$items.teamId', revenue: { $sum: LINE_REVENUE }, units: { $sum: '$items.quantity' } } },
    { $sort: { revenue: -1 } },
    { $limit: 10 },
  ]);
  const byPlayer = await Order.aggregate([
    { $match: { ...match, type: 'shop' } },
    { $unwind: '$items' },
    { $match: { 'items.playerId': { $ne: null } } },
    { $group: { _id: '$items.playerId', revenue: { $sum: LINE_REVENUE }, units: { $sum: '$items.quantity' } } },
    { $sort: { units: -1, revenue: -1 } },
    { $limit: 10 },
  ]);
  const byStatus = await Order.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]);

  // Размеры, которые заканчиваются: остаток 0–3 у активных товаров магазина
  const activeIds = await Product.find({ isActive: true, dropOnly: false }).distinct('_id');
  const low = await Variant.find({ productId: { $in: activeIds }, stock: { $lte: 3 } }).sort({ stock: 1 }).limit(200).lean();
  const lowProducts = await Product.find({ _id: { $in: low.map((x) => x.productId) } }).select('title soldCount category').lean();
  const lpMap = new Map(lowProducts.map((p) => [String(p._id), p]));
  const lowStock = low
    .map((x) => ({ variantId: x._id, productId: x.productId, size: x.size, stock: x.stock, sku: x.sku, title: lpMap.get(String(x.productId)).title, category: lpMap.get(String(x.productId)).category, soldCount: lpMap.get(String(x.productId)).soldCount }))
    .sort((a, b) => a.stock - b.stock || b.soldCount - a.soldCount)
    .slice(0, 15);

  const [teams, players, newUsers, pendingAuth, openDrops] = await Promise.all([
    Team.find({ _id: { $in: byTeam.map((x) => x._id) } }).select('name city colors').lean(),
    Player.find({ _id: { $in: byPlayer.map((x) => x._id) } }).select('name number slug').lean(),
    User.countDocuments({ createdAt: { $gte: since } }),
    ResaleListing.countDocuments({ authStatus: 'pending' }),
    Drop.countDocuments({ status: { $ne: 'drawn' } }),
  ]);
  const tMap = new Map(teams.map((t) => [String(t._id), t]));
  const pMap = new Map(players.map((p) => [String(p._id), p]));

  // Ряд по дням без пропусков (дни без заказов — нули)
  const dayMap = new Map(byDay.map((d) => [d._id, d]));
  const series = [];
  for (let i = Math.min(days, 365) - 1; i >= 0; i -= 1) {
    const key = new Date(Date.now() - i * DAY).toISOString().slice(0, 10);
    const d = dayMap.get(key);
    series.push({ date: key, revenue: d ? d.revenue : 0, orders: d ? d.orders : 0 });
  }

  res.json({
    days,
    summary: {
      revenue: summary ? summary.revenue : 0,
      orders: summary ? summary.orders : 0,
      avgCheck: summary && summary.orders ? Math.round(summary.revenue / summary.orders) : 0,
      resaleFees: summary ? summary.resaleFees : 0,
      newUsers,
      pendingAuth,
      openDrops,
    },
    byDay: series,
    byCategory: byCategory.map((c) => ({ category: c._id, label: CATEGORIES[c._id] ? CATEGORIES[c._id].label : c._id, revenue: c.revenue, units: c.units })),
    byTeam: byTeam.map((x) => ({ teamId: x._id, name: tMap.has(String(x._id)) ? `${tMap.get(String(x._id)).city} ${tMap.get(String(x._id)).name}` : '—', revenue: x.revenue, units: x.units })),
    topPlayers: byPlayer.map((x) => ({ playerId: x._id, name: pMap.has(String(x._id)) ? pMap.get(String(x._id)).name : '—', number: pMap.has(String(x._id)) ? pMap.get(String(x._id)).number : null, slug: pMap.has(String(x._id)) ? pMap.get(String(x._id)).slug : '', revenue: x.revenue, units: x.units })),
    byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.n])),
    lowStock,
  });
});

// ---------- Экспорт CSV ----------

// Ячейка CSV: кавычки экранируются; значения, начинающиеся с = + - @, обезвреживаются (CSV-инъекция)
function cell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

function sendCsv(res, filename, header, rows) {
  // Разделитель «;» и BOM — чтобы Excel с русской локалью открывал файл без настройки
  const body = '﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
}

const stamp = () => new Date().toISOString().slice(0, 10);

// GET /api/admin/export/orders.csv?days=30
router.get('/export/orders.csv', async (req, res) => {
  const { since } = periodStart(req.query);
  const orders = await Order.find({ createdAt: { $gte: since } }).sort({ createdAt: -1 }).limit(10000).lean();
  const users = await User.find({ _id: { $in: orders.map((o) => o.userId) } }).select('email').lean();
  const uMap = new Map(users.map((u) => [String(u._id), u.email]));
  sendCsv(res, `orders-${stamp()}.csv`,
    ['Номер', 'Дата', 'Тип', 'Покупатель', 'Статус', 'Позиции', 'Товары', 'Скидки', 'Баллы', 'Доставка', 'Итого', 'Город'],
    orders.map((o) => [o.number, o.createdAt.toISOString(), o.type, uMap.get(String(o.userId)) || '', o.status,
      o.items.map((i) => `${i.title} (${i.size}) x${i.quantity}`).join(' | '), o.subtotal, o.discount, o.bonusUsed, o.deliveryCost, o.total, o.address ? o.address.city : '']));
});

// GET /api/admin/export/transactions.csv — с теми же фильтрами, что журнал операций
router.get('/export/transactions.csv', async (req, res) => {
  const filter = await transactionsFilter(req.query);
  const list = await Transaction.find(filter).sort({ createdAt: -1 }).limit(20000).lean();
  const users = await User.find({ _id: { $in: list.map((t) => t.userId) } }).select('email').lean();
  const uMap = new Map(users.map((u) => [String(u._id), u.email]));
  sendCsv(res, `transactions-${stamp()}.csv`, ['Дата', 'Пользователь', 'Тип', 'Валюта', 'Сумма', 'Остаток', 'Описание'],
    list.map((t) => [t.createdAt.toISOString(), uMap.get(String(t.userId)) || '', t.type, t.currency, t.amount, t.balanceAfter, t.description]));
});

// GET /api/admin/export/stock.csv — остатки по размерам
router.get('/export/stock.csv', async (req, res) => {
  const products = await Product.find().select('title category brand price isActive').lean();
  const pMap = new Map(products.map((p) => [String(p._id), p]));
  const variants = await Variant.find().lean();
  sendCsv(res, `stock-${stamp()}.csv`, ['Артикул', 'Товар', 'Категория', 'Бренд', 'Размер', 'Остаток', 'Цена', 'В каталоге'],
    variants.filter((x) => pMap.has(String(x.productId))).map((x) => {
      const p = pMap.get(String(x.productId));
      return [x.sku, p.title, p.category, p.brand, x.size, x.stock, p.price, p.isActive ? 'да' : 'нет'];
    }));
});

module.exports = router;
module.exports.cell = cell;
