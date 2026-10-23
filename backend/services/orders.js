// Оформление, отмена и возврат заказов.
// MongoDB без replica set не поддерживает транзакции, поэтому каждый шаг — условное атомарное
// обновление, а при ошибке уже выполненные шаги откатываются в обратном порядке.
const { Cart, Variant, Product, Order, Counter, PromoCode, User } = require('../models');
const { HttpError, badRequest, conflict, notFound } = require('../utils/httpError');
const v = require('../utils/validate');
const { RULES, ORDER_STATUSES } = require('../config/constants');
const { cartSummary } = require('./cart');
const { findValidPromo } = require('./promo');
const wallet = require('./wallet');
const dropAccess = require('./dropAccess');
const notify = require('./notify');

const LOCK_MS = 30 * 1000;

// Проверка адреса доставки
function parseAddress(raw) {
  const a = v.obj(raw, 'адрес');
  return {
    city: v.str(a.city, 'город', { min: 2, max: 60 }),
    street: v.str(a.street, 'улица, дом, квартира', { min: 5, max: 120 }),
    zip: v.str(a.zip, 'индекс', { pattern: /^\d{6}$/, max: 6 }),
    recipient: v.str(a.recipient, 'получатель', { min: 2, max: 80 }),
    phone: v.str(a.phone, 'телефон', { pattern: /^\+?[\d\s()-]{10,20}$/, max: 20 }),
  };
}

// Предварительный расчёт (для экрана оформления)
async function preview(user, { promoCode, bonus }) {
  const promo = promoCode ? await findValidPromo(promoCode, user._id) : null;
  const bonusRequested = v.int(bonus, 'баллы', { min: 0, max: 100000000, optional: true }) || 0;
  const data = await cartSummary(user._id, { promo, bonusRequested, bonusAvailable: user.bonusPoints });
  if (promo && data.summary.promoError) throw badRequest(data.summary.promoError);
  return { ...data, promo };
}

// Откатываемые шаги
class Rollback {
  constructor() {
    this.steps = [];
  }
  add(fn) {
    this.steps.push(fn);
  }
  async run() {
    for (const fn of this.steps.reverse()) {
      try {
        await fn();
      } catch (err) {
        // Откат не должен прерываться: логируем и продолжаем
        console.error('Ошибка отката шага заказа:', err.message);
      }
    }
  }
}

async function nextOrderNumber() {
  const seq = await Counter.next('order');
  return 'HM-' + String(seq).padStart(6, '0');
}

// Оформление заказа из корзины: всё или ничего
async function checkout(user, body) {
  const input = v.obj(body, 'тело запроса');
  const address = parseAddress(input.address);
  const promoCode = v.str(input.promoCode, 'промокод', { max: 30, optional: true });

  // Блокировка корзины: два одновременных оформления одной корзины невозможны
  const lockedCart = await Cart.findOneAndUpdate(
    { userId: user._id, $or: [{ lockedAt: null }, { lockedAt: { $lt: new Date(Date.now() - LOCK_MS) } }] },
    { $set: { lockedAt: new Date() } }
  );
  if (!lockedCart) {
    const exists = await Cart.exists({ userId: user._id });
    throw exists ? conflict('Заказ уже оформляется. Подождите несколько секунд') : badRequest('Корзина пуста');
  }

  const rollback = new Rollback();
  try {
    const fresh = await User.findById(user._id);
    const { lines, priced, promo, summary } = await preview(fresh, { promoCode, bonus: input.bonus });
    if (!lines.length) throw badRequest('Корзина пуста');
    const bad = lines.find((l) => l.issue);
    if (bad) throw conflict(`${bad.product ? bad.product.title : 'Товар'}: ${bad.issue.toLowerCase()}`);

    // 1. Списание остатков по размерам (условие stock >= количество)
    const perVariant = new Map();
    for (const l of priced.lines) {
      if (l.product.dropOnly) continue;
      const key = String(l.variant._id);
      perVariant.set(key, { variant: l.variant, product: l.product, qty: (perVariant.get(key) ? perVariant.get(key).qty : 0) + l.quantity });
    }
    for (const { variant, product, qty } of perVariant.values()) {
      const r = await Variant.updateOne({ _id: variant._id, stock: { $gte: qty } }, { $inc: { stock: -qty } });
      if (r.modifiedCount !== 1) {
        throw conflict(`«${product.title}», размер ${variant.size}: закончился или осталось меньше ${qty} шт.`);
      }
      rollback.add(() => Variant.updateOne({ _id: variant._id }, { $inc: { stock: qty } }));
    }

    // 2. Товары релизов: использовать право покупки победителя (остаток зарезервирован при розыгрыше)
    const dropByLine = new Map();
    for (const l of priced.lines) {
      if (!l.product.dropOnly) continue;
      const dropId = await dropAccess.consume(user._id, l.product._id, l.variant._id);
      if (!dropId) throw conflict(`«${l.product.title}»: право покупки по розыгрышу не найдено или истекло`);
      dropByLine.set(String(l.itemId), dropId);
      rollback.add(() => dropAccess.release(dropId, user._id));
    }

    // 3. Промокод: одно использование на пользователя и общий лимит
    if (promo) {
      const r = await PromoCode.updateOne(
        { _id: promo._id, isActive: true, usedBy: { $ne: user._id }, $expr: { $lt: [{ $size: '$usedBy' }, '$maxUses'] } },
        { $push: { usedBy: user._id } }
      );
      if (r.modifiedCount !== 1) throw conflict('Промокод больше недоступен');
      rollback.add(() => PromoCode.updateOne({ _id: promo._id }, { $pull: { usedBy: user._id } }));
    }

    // 4. Оплата: деньги и баллы списываются одним условным обновлением
    const paid = await User.findOneAndUpdate(
      { _id: user._id, isBlocked: false, balance: { $gte: priced.total }, bonusPoints: { $gte: priced.bonusUsed } },
      { $inc: { balance: -priced.total, bonusPoints: -priced.bonusUsed } },
      { new: true }
    );
    if (!paid) {
      throw new HttpError(402, `Недостаточно средств: к оплате ${priced.total} ₽, на балансе ${fresh.balance} ₽. Пополните баланс в личном кабинете`);
    }
    rollback.add(() => User.updateOne({ _id: user._id }, { $inc: { balance: priced.total, bonusPoints: priced.bonusUsed } }));

    // 5. Сам заказ
    const now = new Date();
    const order = await Order.create({
      userId: user._id,
      number: await nextOrderNumber(),
      type: 'shop',
      items: priced.lines.map((l) => ({
        productId: l.product._id,
        variantId: l.variant._id,
        title: l.product.title,
        category: l.product.category,
        size: l.variant.size,
        image: l.product.images[0] || '',
        teamId: l.product.teamId,
        playerId: l.product.playerId,
        price: l.unitPrice,
        quantity: l.quantity,
        kitDiscount: l.kitDiscount,
        promoDiscount: l.promoDiscount,
        personalization: l.personalization,
        fromDrop: dropByLine.get(String(l.itemId)) || null,
      })),
      subtotal: priced.subtotal,
      kitDiscount: priced.kitDiscount,
      promoDiscount: priced.promoDiscount,
      discount: priced.kitDiscount + priced.promoDiscount,
      promoCode: promo ? promo.code : '',
      promoCodeId: promo ? promo._id : null,
      bonusUsed: priced.bonusUsed,
      bonusEarned: priced.bonusEarned,
      deliveryCost: priced.deliveryCost,
      total: priced.total,
      address,
      status: 'paid',
      statusHistory: [
        { status: 'created', at: now },
        { status: 'paid', at: now },
      ],
    });

    // ---- Точка фиксации: дальше — сопутствующие записи, заказ уже оплачен ----
    await wallet.record(user._id, 'purchase', -priced.total, { balanceAfter: paid.balance, orderId: order._id, description: `Оплата заказа ${order.number}` });
    if (priced.bonusUsed) {
      await wallet.record(user._id, 'bonus_spend', -priced.bonusUsed, { currency: 'points', balanceAfter: paid.bonusPoints, orderId: order._id, description: `Списание баллов, заказ ${order.number}` });
    }
    // Начисление баллов: 3% от оплаченной суммы
    await wallet.addPoints(user._id, priced.bonusEarned, 'bonus_earn', { orderId: order._id, description: `Начисление ${RULES.BONUS_EARN_PERCENT}% за заказ ${order.number}` });
    for (const { product, qty } of perVariant.values()) await Product.updateOne({ _id: product._id }, { $inc: { soldCount: qty } });
    for (const l of priced.lines) if (l.product.dropOnly) await Product.updateOne({ _id: l.product._id }, { $inc: { soldCount: 1 } });
    // Из корзины удаляются только оплаченные позиции
    await Cart.updateOne({ userId: user._id }, { $pull: { items: { _id: { $in: priced.lines.map((l) => l.itemId) } } }, $set: { lockedAt: null } });
    await User.updateOne({ _id: user._id }, { $set: { lastAddress: address } });
    await notify.send(user._id, {
      type: 'order',
      title: `Заказ ${order.number} оплачен`,
      text: `Сумма ${order.total} ₽. Начислено баллов: ${order.bonusEarned}.`,
      link: '#/orders',
    });
    return { order, summary };
  } catch (err) {
    await rollback.run();
    await Cart.updateOne({ userId: user._id }, { $set: { lockedAt: null } });
    throw err;
  }
}

// Допустимые переходы статусов (для администратора)
const TRANSITIONS = {
  created: ['paid', 'cancelled'],
  paid: ['assembling', 'cancelled'],
  assembling: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};
const CANCELLABLE = ['created', 'paid', 'assembling'];

// Смена статуса с проверкой текущего — условное обновление защищает от гонок
async function setStatus(orderId, from, to) {
  if (!ORDER_STATUSES.includes(to) || !(TRANSITIONS[from] || []).includes(to)) {
    throw badRequest(`Нельзя перевести заказ из статуса «${from}» в «${to}»`);
  }
  const order = await Order.findOneAndUpdate(
    { _id: orderId, status: from },
    { $set: { status: to }, $push: { statusHistory: { status: to, at: new Date() } } },
    { new: true }
  );
  if (!order) throw conflict('Статус заказа уже изменился. Обновите страницу');
  return order;
}

// Возврат денег, баллов и остатков (отмена или возврат товара)
async function refundOrder(order, reason) {
  const label = reason === 'cancelled' ? 'Отмена' : 'Возврат';
  if (order.type === 'shop') {
    for (const item of order.items) {
      if (item.fromDrop) await dropAccess.returnAfterRefund(item.fromDrop, order.userId);
      if (item.variantId) await Variant.updateOne({ _id: item.variantId }, { $inc: { stock: item.quantity } });
      if (item.productId) await Product.updateOne({ _id: item.productId, soldCount: { $gte: item.quantity } }, { $inc: { soldCount: -item.quantity } });
    }
    // Промокод снова доступен покупателю
    if (order.promoCodeId) await PromoCode.updateOne({ _id: order.promoCodeId }, { $pull: { usedBy: order.userId } });
  }
  await wallet.credit(order.userId, order.total, 'refund', { orderId: order._id, description: `${label} заказа ${order.number}` });
  if (order.bonusUsed) {
    await wallet.addPoints(order.userId, order.bonusUsed, 'bonus_return', { orderId: order._id, description: `${label} заказа ${order.number}: возврат списанных баллов` });
  }
  if (order.bonusEarned) {
    await wallet.revokePoints(order.userId, order.bonusEarned, { orderId: order._id, description: `${label} заказа ${order.number}: отмена начисленных баллов` });
  }
}

// Отмена покупателем (до отправки) или администратором
async function cancel(orderId, { userId = null } = {}) {
  const filter = { _id: orderId };
  if (userId) filter.userId = userId; // проверка владения
  const order = await Order.findOne(filter).lean();
  if (!order) throw notFound('Заказ не найден');
  if (!CANCELLABLE.includes(order.status)) throw badRequest('Отменить можно только заказ, который ещё не отправлен');
  const updated = await setStatus(order._id, order.status, 'cancelled');
  await refundOrder(updated, 'cancelled');
  if (order.type === 'resale') await require('./resale').onOrderCancelled(updated);
  await notify.send(order.userId, { type: 'order', title: `Заказ ${order.number} отменён`, text: `Деньги (${order.total} ₽) вернулись на баланс.`, link: '#/orders' });
  return updated;
}

// Возврат после получения — кроме персонализированных товаров
async function requestReturn(orderId, userId) {
  const order = await Order.findOne({ _id: orderId, userId }).lean();
  if (!order) throw notFound('Заказ не найден');
  if (order.status !== 'delivered') throw badRequest('Вернуть можно только полученный заказ');
  if (order.type === 'resale') throw badRequest('Товары с перепродажи возврату не подлежат');
  if (order.items.some((i) => i.personalization)) throw badRequest('Заказ с персонализированным товаром вернуть нельзя');
  const updated = await setStatus(order._id, 'delivered', 'returned');
  await refundOrder(updated, 'returned');
  await notify.send(userId, { type: 'order', title: `Возврат по заказу ${order.number} оформлен`, text: `Деньги (${order.total} ₽) вернулись на баланс.`, link: '#/orders' });
  return updated;
}

// Смена статуса администратором (сборка, отправка, получение)
async function adminSetStatus(orderId, to) {
  const order = await Order.findById(orderId).lean();
  if (!order) throw notFound('Заказ не найден');
  if (to === 'cancelled') return cancel(orderId);
  if (to === 'returned') throw badRequest('Возврат оформляет покупатель');
  const updated = await setStatus(order._id, order.status, to);
  if (to === 'delivered' && order.type === 'resale') await require('./resale').onOrderDelivered(updated);
  const labels = { assembling: 'собирается', shipped: 'отправлен', delivered: 'доставлен' };
  if (labels[to]) await notify.send(order.userId, { type: 'order', title: `Заказ ${order.number} ${labels[to]}`, text: '', link: '#/orders' });
  return updated;
}

module.exports = { checkout, preview, parseAddress, cancel, requestReturn, adminSetStatus, setStatus, refundOrder, nextOrderNumber, Rollback, TRANSITIONS };
