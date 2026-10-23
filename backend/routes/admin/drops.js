// Администратор: релизы и розыгрыши
const express = require('express');
const { Drop, Product, User } = require('../../models');
const v = require('../../utils/validate');
const { badRequest, notFound, conflict } = require('../../utils/httpError');
const drops = require('../../services/drops');
const adminLog = require('../../services/adminLog');
const { maskEmail } = require('../../utils/mask');

const router = express.Router();

function parseDate(value, field) {
  const s = v.str(value, field, { max: 40 });
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw badRequest(`Поле «${field}»: некорректная дата`);
  return d;
}

function parseDrop(body, partial = false) {
  const b = v.obj(body, 'тело запроса');
  const data = {};
  if (!partial || b.productId !== undefined) data.productId = v.objectId(b.productId, 'товар');
  if (!partial || b.title !== undefined) data.title = v.str(b.title, 'заголовок', { max: 140, optional: true });
  if (!partial || b.description !== undefined) data.description = v.str(b.description, 'описание', { max: 2000, optional: true });
  for (const f of ['startsAt', 'endsAt', 'drawAt']) if (!partial || b[f] !== undefined) data[f] = parseDate(b[f], f);
  if (!partial || b.winnersCount !== undefined) data.winnersCount = v.int(b.winnersCount, 'число победителей', { min: 1, max: 1000 });
  return data;
}

// GET /api/admin/drops
router.get('/', async (req, res) => {
  const list = await Drop.find().sort({ startsAt: -1 }).limit(100).lean();
  const products = await Product.find({ _id: { $in: list.map((d) => d.productId) } }).select('title').lean();
  const pMap = new Map(products.map((p) => [String(p._id), p.title]));
  const winnerIds = list.flatMap((d) => d.winners.map((w) => w.userId));
  const users = await User.find({ _id: { $in: winnerIds } }).select('email').lean();
  const uMap = new Map(users.map((u) => [String(u._id), u.email]));
  res.json({
    items: list.map((d) => ({
      id: d._id,
      productId: d.productId,
      productTitle: pMap.get(String(d.productId)) || '—',
      title: d.title,
      description: d.description,
      startsAt: d.startsAt,
      endsAt: d.endsAt,
      drawAt: d.drawAt,
      winnersCount: d.winnersCount,
      entriesCount: d.entries.length,
      phase: drops.phase(d),
      winners: d.winners.map((w) => ({ email: maskEmail(uMap.get(String(w.userId)) || ''), size: w.size, status: w.status })),
    })),
  });
});

// POST /api/admin/drops — новый релиз (товар помечается как «только через розыгрыш»)
router.post('/', async (req, res) => {
  const data = parseDrop(req.body);
  const product = await Product.findById(data.productId);
  if (!product) throw notFound('Товар не найден');
  const now = new Date();
  const drop = await Drop.create({ ...data, status: data.startsAt <= now ? 'open' : 'upcoming' });
  if (!product.dropOnly) {
    const before = product.toObject();
    product.dropOnly = true;
    await product.save();
    await adminLog.log(req, { action: 'update', entity: 'product', entityId: product._id, summary: `Товар переведён в режим релиза: ${product.title}`, before, after: product });
  }
  await adminLog.log(req, { action: 'create', entity: 'drop', entityId: drop._id, summary: `Создан релиз: ${data.title || product.title}`, after: drop });
  res.status(201).json({ id: drop._id });
});

// PATCH /api/admin/drops/:id — изменить можно только до розыгрыша
router.patch('/:id', async (req, res) => {
  const drop = await Drop.findById(v.objectId(req.params.id));
  if (!drop) throw notFound('Релиз не найден');
  if (drop.status === 'drawn') throw conflict('Розыгрыш уже проведён — изменить нельзя');
  const before = drop.toObject();
  const data = parseDrop(req.body, true);
  if (data.productId && drop.entries.length && String(data.productId) !== String(drop.productId)) {
    throw badRequest('Нельзя сменить товар: уже есть заявки');
  }
  Object.assign(drop, data);
  await drop.save();
  await adminLog.log(req, { action: 'update', entity: 'drop', entityId: drop._id, summary: `Изменён релиз: ${drop.title}`, before, after: drop });
  res.json({ ok: true });
});

// POST /api/admin/drops/:id/draw — провести розыгрыш сейчас (приём заявок закрывается)
router.post('/:id/draw', async (req, res) => {
  const id = v.objectId(req.params.id);
  const drop = await Drop.findById(id).lean();
  if (!drop) throw notFound('Релиз не найден');
  if (drop.status === 'drawn') throw conflict('Розыгрыш уже проведён');
  const now = new Date();
  await Drop.updateOne({ _id: id }, { $set: { endsAt: new Date(Math.min(new Date(drop.endsAt).getTime(), now.getTime())), drawAt: now } });
  const result = await drops.draw(id);
  if (!result) throw conflict('Розыгрыш уже проведён');
  await adminLog.log(req, { action: 'draw', entity: 'drop', entityId: id, summary: `Проведён розыгрыш: ${result.winners.length} победителей из ${result.entries.length}`, before: { status: drop.status }, after: { status: 'drawn', winners: result.winners.length } });
  res.json({ winners: result.winners.length, entries: result.entries.length });
});

// DELETE /api/admin/drops/:id — только если нет заявок
router.delete('/:id', async (req, res) => {
  const drop = await Drop.findById(v.objectId(req.params.id)).lean();
  if (!drop) throw notFound('Релиз не найден');
  if (drop.entries.length) throw conflict('Есть заявки — удалить нельзя');
  await Drop.deleteOne({ _id: drop._id });
  await adminLog.log(req, { action: 'delete', entity: 'drop', entityId: drop._id, summary: `Удалён релиз: ${drop.title}`, before: drop });
  res.json({ ok: true });
});

module.exports = router;
