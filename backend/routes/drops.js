// Релизы: анонсы, запись на розыгрыш, мои заявки
const express = require('express');
const { Drop, Product, Variant } = require('../models');
const v = require('../utils/validate');
const { badRequest, notFound, conflict } = require('../utils/httpError');
const { verifyToken, optionalToken } = require('../middleware/auth');
const { limiters } = require('../middleware/security');
const { toCards, sortSizes } = require('../services/catalog');
const drops = require('../services/drops');

const router = express.Router();

// Представление розыгрыша для клиента
async function dropViews(list, user) {
  const products = await Product.find({ _id: { $in: list.map((d) => d.productId) } }).lean();
  const cards = await toCards(products);
  const cardMap = new Map(cards.map((c) => [String(c.id), c]));
  const variants = await Variant.find({ productId: { $in: list.map((d) => d.productId) } }).select('productId size').lean();
  return list.map((d) => {
    const uid = user ? String(user._id) : null;
    const myEntry = uid ? d.entries.find((e) => String(e.userId) === uid) : null;
    const myWin = uid ? d.winners.find((w) => String(w.userId) === uid) : null;
    return {
      id: d._id,
      title: d.title,
      description: d.description,
      product: cardMap.get(String(d.productId)) || null,
      // Все размеры релиза (остаток не раскрывается — он зарезервирован под розыгрыш)
      sizes: sortSizes(variants.filter((x) => String(x.productId) === String(d.productId)).map((x) => x.size)).map((size) => ({
        size,
        variantId: variants.find((x) => String(x.productId) === String(d.productId) && x.size === size)._id,
      })),
      startsAt: d.startsAt,
      endsAt: d.endsAt,
      drawAt: d.drawAt,
      buyUntil: drops.buyDeadline(d),
      winnersCount: d.winnersCount,
      entriesCount: d.entries.length,
      phase: drops.phase(d),
      myEntry: myEntry ? { size: myEntry.size, at: myEntry.at } : null,
      myResult: d.status === 'drawn' && myEntry ? (myWin ? myWin.status : 'lost') : null,
      myWinVariantId: myWin ? myWin.variantId : null,
    };
  });
}

// GET /api/drops — текущие и ближайшие релизы + недавно разыгранные (за 7 дней)
router.get('/', optionalToken, async (req, res) => {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const list = await Drop.find({ $or: [{ status: { $ne: 'drawn' } }, { drawAt: { $gte: weekAgo } }] }).sort({ startsAt: 1 }).lean();
  res.json({ items: await dropViews(list, req.user) });
});

// GET /api/drops/mine — мои заявки и результаты
router.get('/mine', verifyToken, async (req, res) => {
  const list = await Drop.find({ 'entries.userId': req.user._id }).sort({ drawAt: -1 }).lean();
  res.json({ items: await dropViews(list, req.user) });
});

// GET /api/drops/:id
router.get('/:id', optionalToken, async (req, res) => {
  const drop = await Drop.findById(v.objectId(req.params.id)).lean();
  if (!drop) throw notFound('Релиз не найден');
  const [view] = await dropViews([drop], req.user);
  res.json({ drop: view });
});

// POST /api/drops/:id/enter { variantId } — одна заявка на пользователя, размер выбирается заранее
router.post('/:id/enter', verifyToken, limiters.drops, async (req, res) => {
  const dropId = v.objectId(req.params.id);
  const variantId = v.objectId(v.obj(req.body, 'тело запроса').variantId, 'размер');
  const drop = await Drop.findById(dropId).lean();
  if (!drop) throw notFound('Релиз не найден');
  const variant = await Variant.findOne({ _id: variantId, productId: drop.productId }).lean();
  if (!variant) throw badRequest('Выберите размер этого товара');
  const now = new Date();
  // Атомарно: приём заявок открыт и пользователь ещё не записан
  const r = await Drop.updateOne(
    { _id: dropId, status: { $ne: 'drawn' }, startsAt: { $lte: now }, endsAt: { $gt: now }, 'entries.userId': { $ne: req.user._id } },
    { $push: { entries: { userId: req.user._id, variantId, size: variant.size, at: now } } }
  );
  if (r.modifiedCount !== 1) {
    const phase = drops.phase(drop, now);
    if (drop.entries.some((e) => String(e.userId) === String(req.user._id))) throw conflict('Вы уже участвуете в этом розыгрыше');
    if (phase === 'upcoming') throw badRequest('Приём заявок ещё не начался');
    throw badRequest('Приём заявок завершён');
  }
  res.status(201).json({ ok: true, size: variant.size });
});

module.exports = router;
