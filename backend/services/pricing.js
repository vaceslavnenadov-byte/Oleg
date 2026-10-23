// Расчёт стоимости корзины и заказа — единая логика для корзины и оформления.
// Все суммы — целые рубли.
const { RULES } = require('../config/constants');

const percentOf = (sum, percent) => Math.floor((sum * percent) / 100);

// lines: [{ product, variant, quantity, personalization }]
// promo: документ промокода (проверенный) или null; bonusRequested — сколько баллов хочет списать покупатель
function priceLines(lines, { promo = null, bonusRequested = 0, bonusAvailable = 0 } = {}) {
  const result = lines.map((l) => {
    const unitPrice = l.product.price + (l.personalization ? RULES.PERSONALIZATION_PRICE : 0);
    return { ...l, unitPrice, kitDiscount: 0, promoDiscount: 0, lineTotal: unitPrice * l.quantity };
  });

  // «Собери комплект»: −10% на шорты при джерси той же команды и комплекта.
  // Скидка действует на столько пар шорт, сколько в заказе подходящих джерси
  const jerseyUnits = new Map(); // ключ команда|комплект → свободные джерси
  for (const l of result) {
    const p = l.product;
    if (p.category === 'jersey' && p.teamId && p.kit) {
      const key = `${p.teamId}|${p.kit}`;
      jerseyUnits.set(key, (jerseyUnits.get(key) || 0) + l.quantity);
    }
  }
  for (const l of result) {
    const p = l.product;
    if (p.category !== 'shorts' || !p.teamId || !p.kit) continue;
    const key = `${p.teamId}|${p.kit}`;
    const free = jerseyUnits.get(key) || 0;
    const units = Math.min(free, l.quantity);
    if (units > 0) {
      l.kitDiscount = percentOf(p.price, RULES.KIT_DISCOUNT_PERCENT) * units;
      l.kitUnits = units;
      jerseyUnits.set(key, free - units);
    }
  }

  const subtotal = result.reduce((s, l) => s + l.lineTotal, 0);
  const kitDiscount = result.reduce((s, l) => s + l.kitDiscount, 0);
  let goods = subtotal - kitDiscount;

  // Промокод: на весь заказ или только на товары указанной команды
  let promoDiscount = 0;
  let promoError = null;
  if (promo) {
    const eligible = result.filter((l) => !promo.teamId || String(l.product.teamId) === String(promo.teamId));
    const eligibleSum = eligible.reduce((s, l) => s + l.lineTotal - l.kitDiscount, 0);
    if (!eligibleSum) promoError = 'В корзине нет товаров, на которые действует промокод';
    else if (goods < (promo.minOrder || 0)) promoError = `Промокод действует при заказе от ${promo.minOrder} ₽`;
    else {
      promoDiscount = promo.type === 'percent' ? percentOf(eligibleSum, promo.amount) : Math.min(promo.amount, eligibleSum);
      // Распределяем скидку по строкам пропорционально — нужно для возвратов
      let rest = promoDiscount;
      eligible.forEach((l, i) => {
        const base = l.lineTotal - l.kitDiscount;
        const part = i === eligible.length - 1 ? rest : Math.floor((promoDiscount * base) / eligibleSum);
        l.promoDiscount = part;
        rest -= part;
      });
    }
  }
  goods -= promoDiscount;

  // Доставка: бесплатно от 5000 ₽ (сумма товаров после скидок)
  const deliveryCost = result.length === 0 || goods >= RULES.FREE_DELIVERY_FROM ? 0 : RULES.DELIVERY_COST;

  // Баллы: не больше 30% стоимости товаров после скидок и не больше, чем есть у покупателя
  const bonusMax = Math.min(percentOf(goods, RULES.BONUS_MAX_PERCENT), Math.max(0, bonusAvailable));
  const bonusUsed = Math.max(0, Math.min(Math.floor(bonusRequested || 0), bonusMax));

  const total = goods + deliveryCost - bonusUsed;
  return {
    lines: result,
    subtotal,
    kitDiscount,
    promoDiscount,
    promoError,
    goods,
    deliveryCost,
    freeDeliveryLeft: deliveryCost ? RULES.FREE_DELIVERY_FROM - goods : 0,
    bonusMax,
    bonusUsed,
    total,
    // Баллы к начислению: 3% от оплаченной суммы товаров (без доставки)
    bonusEarned: percentOf(goods - bonusUsed, RULES.BONUS_EARN_PERCENT),
  };
}

module.exports = { priceLines, percentOf };
