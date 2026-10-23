// Загрузка корзины с данными товаров и проверкой доступности
const { Cart, Variant, Product, Team, Player } = require('../models');
const { priceLines } = require('./pricing');
const { teamView, playerView } = require('./catalog');
const dropAccess = require('./dropAccess');

// Строки корзины с товаром, вариантом и признаком доступности
async function loadLines(userId) {
  const cart = await Cart.findOne({ userId }).lean();
  if (!cart || !cart.items.length) return { cart, lines: [] };
  const variantIds = cart.items.map((i) => i.variantId);
  const variants = await Variant.find({ _id: { $in: variantIds } }).lean();
  const products = await Product.find({ _id: { $in: variants.map((v) => v.productId) } }).lean();
  const teams = await Team.find({ _id: { $in: products.map((p) => p.teamId).filter(Boolean) } }).lean();
  const players = await Player.find({ _id: { $in: products.map((p) => p.playerId).filter(Boolean) } }).lean();
  const vMap = new Map(variants.map((v) => [String(v._id), v]));
  const pMap = new Map(products.map((p) => [String(p._id), p]));
  const tMap = new Map(teams.map((t) => [String(t._id), t]));
  const plMap = new Map(players.map((p) => [String(p._id), p]));

  const lines = [];
  for (const item of cart.items) {
    const variant = vMap.get(String(item.variantId));
    const product = variant && pMap.get(String(variant.productId));
    let issue = null;
    if (!variant || !product || !product.isActive) issue = 'Товар больше не продаётся';
    else if (product.dropOnly) {
      // Остаток релиза зарезервирован при розыгрыше — проверяем право покупки
      if (!(await dropAccess.canBuyDropVariant(userId, product._id, variant._id))) issue = 'Право покупки по розыгрышу истекло';
    } else if (variant.stock <= 0) issue = 'Размер закончился';
    else if (variant.stock < item.quantity) issue = `В наличии только ${variant.stock} шт.`;
    lines.push({
      itemId: item._id,
      variant,
      product,
      team: product && product.teamId ? tMap.get(String(product.teamId)) : null,
      player: product && product.playerId ? plMap.get(String(product.playerId)) : null,
      quantity: item.quantity,
      personalization: item.personalization || null,
      issue,
    });
  }
  return { cart, lines };
}

// Представление строки для клиента
function lineView(l) {
  const p = l.product;
  return {
    itemId: l.itemId,
    variantId: l.variant ? l.variant._id : null,
    productId: p ? p._id : null,
    title: p ? p.title : 'Товар недоступен',
    category: p ? p.category : null,
    subcategory: p ? p.subcategory : null,
    edition: p ? p.edition : null,
    kit: p ? p.kit : null,
    isAllStar: p ? p.isAllStar : false,
    images: p ? p.images : [],
    team: teamView(l.team),
    player: playerView(l.player),
    size: l.variant ? l.variant.size : null,
    stock: l.variant ? l.variant.stock : 0,
    price: p ? p.price : 0,
    oldPrice: p ? p.oldPrice : null,
    unitPrice: l.unitPrice || 0,
    quantity: l.quantity,
    personalization: l.personalization,
    kitDiscount: l.kitDiscount || 0,
    kitUnits: l.kitUnits || 0,
    lineTotal: l.lineTotal || 0,
    issue: l.issue,
  };
}

// Корзина целиком: строки + итоги
async function cartSummary(userId, pricingOptions = {}) {
  const { lines } = await loadLines(userId);
  const valid = lines.filter((l) => l.product && l.variant);
  const priced = priceLines(valid, pricingOptions);
  const pricedMap = new Map(priced.lines.map((l) => [String(l.itemId), l]));
  return {
    items: lines.map((l) => lineView(pricedMap.get(String(l.itemId)) || l)),
    summary: {
      subtotal: priced.subtotal,
      kitDiscount: priced.kitDiscount,
      promoDiscount: priced.promoDiscount,
      promoError: priced.promoError,
      goods: priced.goods,
      deliveryCost: priced.deliveryCost,
      freeDeliveryLeft: priced.freeDeliveryLeft,
      bonusMax: priced.bonusMax,
      bonusUsed: priced.bonusUsed,
      bonusEarned: priced.bonusEarned,
      total: priced.total,
    },
    hasIssues: lines.some((l) => l.issue),
    lines,
    priced,
  };
}

// Подсказки «Собери комплект»: шорты к джерси в корзине, которых ещё нет
async function kitSuggestions(lines) {
  const keys = new Map();
  const inCart = new Set(lines.filter((l) => l.product).map((l) => String(l.product._id)));
  for (const l of lines) {
    const p = l.product;
    if (p && p.category === 'jersey' && p.teamId && p.kit) keys.set(`${p.teamId}|${p.kit}`, { teamId: p.teamId, kit: p.kit });
  }
  if (!keys.size) return [];
  const shorts = await Product.find({
    isActive: true,
    dropOnly: false,
    category: 'shorts',
    $or: [...keys.values()],
  })
    .limit(4)
    .lean();
  return shorts.filter((s) => !inCart.has(String(s._id)));
}

module.exports = { loadLines, cartSummary, lineView, kitSuggestions };
