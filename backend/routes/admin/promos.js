// Администратор: промокоды (в том числе на товары одной команды)
const express = require('express');
const { PromoCode, Team } = require('../../models');
const v = require('../../utils/validate');
const { badRequest, notFound, conflict } = require('../../utils/httpError');
const adminLog = require('../../services/adminLog');

const router = express.Router();

function parsePromo(body, partial) {
  const b = v.obj(body, 'тело запроса');
  const d = {};
  const has = (k) => !partial || b[k] !== undefined;
  if (has('code')) d.code = v.str(b.code, 'код', { pattern: /^[A-Za-z0-9_-]{3,30}$/, max: 30 }).toUpperCase();
  if (has('type')) d.type = v.oneOf(b.type, 'тип', ['fixed', 'percent']);
  if (has('amount')) d.amount = v.int(b.amount, 'размер скидки', { min: 1, max: 1000000 });
  if (has('minOrder')) d.minOrder = v.int(b.minOrder, 'минимальная сумма', { min: 0, max: 10000000, optional: true }) || 0;
  if (has('maxUses')) d.maxUses = v.int(b.maxUses, 'лимит использований', { min: 1, max: 1000000 });
  if (has('teamId')) d.teamId = v.objectId(b.teamId, 'команда', { optional: true });
  if (has('isActive')) d.isActive = v.bool(b.isActive, 'активен', { optional: true }) !== false;
  if (has('expiresAt')) {
    const s = v.str(b.expiresAt, 'срок действия', { max: 40, optional: true });
    d.expiresAt = s ? new Date(s) : null;
    if (d.expiresAt && Number.isNaN(d.expiresAt.getTime())) throw badRequest('Некорректный срок действия');
  }
  if (d.type === 'percent' && d.amount > 90) throw badRequest('Процентная скидка — не больше 90%');
  return d;
}

router.get('/', async (req, res) => {
  const list = await PromoCode.find().sort({ createdAt: -1 }).lean();
  const teams = await Team.find({ _id: { $in: list.map((p) => p.teamId).filter(Boolean) } }).select('name city').lean();
  const tMap = new Map(teams.map((t) => [String(t._id), `${t.city} ${t.name}`]));
  res.json({ items: list.map((p) => ({ ...p, usedBy: undefined, usedCount: p.usedBy.length, teamName: p.teamId ? tMap.get(String(p.teamId)) : '' })) });
});

router.post('/', async (req, res) => {
  const data = parsePromo(req.body, false);
  if (data.teamId && !(await Team.exists({ _id: data.teamId }))) throw badRequest('Команда не найдена');
  if (await PromoCode.exists({ code: data.code })) throw conflict('Промокод с таким кодом уже есть');
  const promo = await PromoCode.create(data);
  await adminLog.log(req, { action: 'create', entity: 'promoCode', entityId: promo._id, summary: `Создан промокод ${promo.code}`, after: promo });
  res.status(201).json({ id: promo._id });
});

router.patch('/:id', async (req, res) => {
  const promo = await PromoCode.findById(v.objectId(req.params.id));
  if (!promo) throw notFound('Промокод не найден');
  const data = parsePromo(req.body, true);
  delete data.code; // код не меняется: он мог уже попасть в заказы
  const before = promo.toObject();
  Object.assign(promo, data);
  await promo.save();
  await adminLog.log(req, { action: 'update', entity: 'promoCode', entityId: promo._id, summary: `Изменён промокод ${promo.code}`, before, after: promo });
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  const promo = await PromoCode.findById(v.objectId(req.params.id)).lean();
  if (!promo) throw notFound('Промокод не найден');
  if (promo.usedBy.length) throw conflict('Промокод уже использовался — отключите его вместо удаления');
  await PromoCode.deleteOne({ _id: promo._id });
  await adminLog.log(req, { action: 'delete', entity: 'promoCode', entityId: promo._id, summary: `Удалён промокод ${promo.code}`, before: promo });
  res.json({ ok: true });
});

module.exports = router;
