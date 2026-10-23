// Перепродажа: покупка объявления, выплата продавцу после получения, отмена
const { ResaleListing, User, Order, Product, Team, Player } = require('../models');
const { HttpError, conflict, badRequest, notFound } = require('../utils/httpError');
const { RULES, CONDITIONS } = require('../config/constants');
const { maskEmail } = require('../utils/mask');
const { teamView, playerView } = require('./catalog');
const wallet = require('./wallet');
const notify = require('./notify');

const fee = (price) => Math.round((price * RULES.RESALE_FEE_PERCENT) / 100);
const deliveryFor = (price) => (price >= RULES.FREE_DELIVERY_FROM ? 0 : RULES.DELIVERY_COST);

// Представление объявления; isOwner — показывать служебные поля продавцу и админу
async function listingViews(list, { isOwnerOf = () => false } = {}) {
  const [sellers, teams, players] = await Promise.all([
    User.find({ _id: { $in: list.map((l) => l.sellerId) } }).select('email name').lean(),
    Team.find({ _id: { $in: list.map((l) => l.teamId).filter(Boolean) } }).lean(),
    Player.find({ _id: { $in: list.map((l) => l.playerId).filter(Boolean) } }).lean(),
  ]);
  const sMap = new Map(sellers.map((u) => [String(u._id), u]));
  const tMap = new Map(teams.map((t) => [String(t._id), t]));
  const pMap = new Map(players.map((p) => [String(p._id), p]));
  return list.map((l) => {
    const seller = sMap.get(String(l.sellerId));
    const owner = isOwnerOf(l);
    const view = {
      id: l._id,
      productId: l.productId,
      title: l.title,
      description: l.description,
      category: l.category,
      team: teamView(tMap.get(String(l.teamId))),
      player: playerView(pMap.get(String(l.playerId))),
      size: l.size,
      condition: l.condition,
      gameWornProof: l.gameWornProof,
      images: l.images,
      price: l.price,
      deliveryCost: deliveryFor(l.price),
      verified: l.authStatus === 'approved',
      status: l.status,
      // Email продавца — только в скрытом виде
      seller: seller ? maskEmail(seller.email) : 'Продавец',
      createdAt: l.createdAt,
      soldAt: l.soldAt,
    };
    if (owner) {
      Object.assign(view, {
        fee: l.fee,
        payout: l.price - l.fee,
        authStatus: l.authStatus,
        authComment: l.authComment,
        authCheckedAt: l.authCheckedAt,
        orderId: l.orderId,
      });
    }
    return view;
  });
}

// История цен продаж по модели: тот же товар каталога, иначе та же категория + игрок/команда
async function priceHistory(listing) {
  const filter = { status: 'sold' };
  if (listing.productId) filter.productId = listing.productId;
  else {
    filter.category = listing.category;
    filter.productId = null;
    if (listing.playerId) filter.playerId = listing.playerId;
    else if (listing.teamId) filter.teamId = listing.teamId;
  }
  const sold = await ResaleListing.find(filter).sort({ soldAt: 1 }).limit(50).select('price soldAt size condition').lean();
  let retail = null;
  if (listing.productId) {
    const p = await Product.findById(listing.productId).select('price').lean();
    retail = p ? p.price : null;
  }
  return { points: sold.map((s) => ({ price: s.price, at: s.soldAt, size: s.size, condition: s.condition })), retail };
}

// Покупка объявления: всё или ничего
async function buy(listingId, buyer, address) {
  // 1. Резервируем объявление условным обновлением — купить его сможет только один
  const listing = await ResaleListing.findOneAndUpdate(
    { _id: listingId, status: 'active', authStatus: 'approved', sellerId: { $ne: buyer._id } },
    { $set: { status: 'sold', buyerId: buyer._id, soldAt: new Date() } },
    { new: true }
  );
  if (!listing) {
    const exists = await ResaleListing.findById(listingId).lean();
    if (!exists) throw notFound('Объявление не найдено');
    if (String(exists.sellerId) === String(buyer._id)) throw badRequest('Нельзя купить собственное объявление');
    throw conflict('Объявление уже продано или снято с продажи');
  }
  const release = () =>
    ResaleListing.updateOne({ _id: listing._id, buyerId: buyer._id }, { $set: { status: 'active', buyerId: null, soldAt: null, orderId: null } });

  const deliveryCost = deliveryFor(listing.price);
  const total = listing.price + deliveryCost;
  // 2. Оплата
  const paid = await User.findOneAndUpdate(
    { _id: buyer._id, isBlocked: false, balance: { $gte: total } },
    { $inc: { balance: -total } },
    { new: true }
  );
  if (!paid) {
    await release();
    throw new HttpError(402, `Недостаточно средств: к оплате ${total} ₽. Пополните баланс в личном кабинете`);
  }
  // 3. Заказ
  let order;
  try {
    const now = new Date();
    const { nextOrderNumber } = require('./orders');
    order = await Order.create({
      userId: buyer._id,
      number: await nextOrderNumber(),
      type: 'resale',
      items: [{
        listingId: listing._id,
        productId: listing.productId,
        title: listing.title,
        category: listing.category,
        size: listing.size,
        image: listing.images[0] || '',
        teamId: listing.teamId,
        playerId: listing.playerId,
        price: listing.price,
        quantity: 1,
      }],
      subtotal: listing.price,
      deliveryCost,
      total,
      address,
      status: 'paid',
      statusHistory: [{ status: 'created', at: now }, { status: 'paid', at: now }],
      sellerId: listing.sellerId,
      sellerPayout: listing.price - listing.fee,
    });
  } catch (err) {
    await User.updateOne({ _id: buyer._id }, { $inc: { balance: total } });
    await release();
    throw err;
  }
  await ResaleListing.updateOne({ _id: listing._id }, { $set: { orderId: order._id } });
  await wallet.record(buyer._id, 'purchase', -total, { balanceAfter: paid.balance, orderId: order._id, description: `Покупка на перепродаже, заказ ${order.number}` });
  await User.updateOne({ _id: buyer._id }, { $set: { lastAddress: address } });
  await notify.send(listing.sellerId, {
    type: 'resale_sold',
    title: 'Ваше объявление продано',
    text: `«${listing.title}» за ${listing.price} ₽. Выплата ${listing.price - listing.fee} ₽ поступит после получения товара покупателем.`,
    link: '#/profile?tab=resale',
  });
  return order;
}

// Покупатель получил товар — продавцу выплачивается цена минус комиссия 8%
async function onOrderDelivered(order) {
  if (order.type !== 'resale' || !order.sellerId) return;
  await wallet.credit(order.sellerId, order.sellerPayout, 'resale_payout', {
    orderId: order._id,
    description: `Выплата за продажу «${order.items[0].title}» (комиссия ${RULES.RESALE_FEE_PERCENT}% удержана)`,
  });
  await notify.send(order.sellerId, { type: 'resale_payout', title: 'Выплата за продажу', text: `${order.sellerPayout} ₽ зачислены на баланс.`, link: '#/profile?tab=balance' });
}

// Заказ отменён до отправки — объявление снова в продаже
async function onOrderCancelled(order) {
  if (order.type !== 'resale') return;
  const listingId = order.items[0].listingId;
  await ResaleListing.updateOne({ _id: listingId, orderId: order._id }, { $set: { status: 'active', buyerId: null, soldAt: null, orderId: null } });
  await notify.send(order.sellerId, { type: 'resale', title: 'Покупатель отменил заказ', text: `«${order.items[0].title}» снова в продаже.`, link: '#/profile?tab=resale' });
}

module.exports = { fee, deliveryFor, listingViews, priceHistory, buy, onOrderDelivered, onOrderCancelled, CONDITIONS };
