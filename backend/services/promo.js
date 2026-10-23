// Проверка промокода для покупателя
const { PromoCode } = require('../models');
const { badRequest } = require('../utils/httpError');
const v = require('../utils/validate');

async function findValidPromo(rawCode, userId) {
  const code = v.str(rawCode, 'промокод', { max: 30 }).toUpperCase();
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw badRequest('Промокод не найден');
  const promo = await PromoCode.findOne({ code }).lean();
  if (!promo || !promo.isActive) throw badRequest('Промокод не найден');
  if (promo.expiresAt && promo.expiresAt < new Date()) throw badRequest('Срок действия промокода истёк');
  if (promo.usedBy.some((id) => String(id) === String(userId))) throw badRequest('Вы уже использовали этот промокод');
  if (promo.usedBy.length >= promo.maxUses) throw badRequest('Лимит использований промокода исчерпан');
  return promo;
}

module.exports = { findValidPromo };
