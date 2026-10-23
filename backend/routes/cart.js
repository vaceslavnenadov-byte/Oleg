// Корзина: просмотр, добавление, изменение количества, удаление
const express = require('express');
const { Cart, Variant, Product } = require('../models');
const v = require('../utils/validate');
const { badRequest, notFound } = require('../utils/httpError');
const { verifyToken } = require('../middleware/auth');
const { parsePersonalization, samePersonalization } = require('../utils/personalization');
const { cartSummary, kitSuggestions } = require('../services/cart');
const { toCards } = require('../services/catalog');
const dropAccess = require('../services/dropAccess');

const router = express.Router();
router.use(verifyToken);

const MAX_LINES = 30;
const MAX_QTY = 10;

// GET /api/cart — корзина с ценами и подсказками комплекта
router.get('/', async (req, res) => {
  const data = await cartSummary(req.user._id);
  const suggestions = await toCards(await kitSuggestions(data.lines));
  res.json({ items: data.items, summary: data.summary, hasIssues: data.hasIssues, kitSuggestions: suggestions });
});

// GET /api/cart/count — число товаров для значка в шапке
router.get('/count', async (req, res) => {
  const cart = await Cart.findOne({ userId: req.user._id }).select('items.quantity').lean();
  res.json({ count: cart ? cart.items.reduce((s, i) => s + i.quantity, 0) : 0 });
});

// POST /api/cart/items — добавить товар (размер + количество + персонализация)
router.post('/items', async (req, res) => {
  const body = v.obj(req.body, 'тело запроса');
  const variantId = v.objectId(body.variantId, 'размер');
  const quantity = v.int(body.quantity === undefined ? 1 : body.quantity, 'количество', { min: 1, max: MAX_QTY });
  const personalization = parsePersonalization(body.personalization);

  const variant = await Variant.findById(variantId).lean();
  if (!variant) throw notFound('Размер не найден');
  const product = await Product.findById(variant.productId).lean();
  if (!product || !product.isActive) throw notFound('Товар не найден');
  if (personalization && !product.personalizable) throw badRequest('Для этого товара нанесение имени и номера недоступно');
  if (product.dropOnly) {
    if (!(await dropAccess.canBuyDropVariant(req.user._id, product._id, variant._id))) {
      throw badRequest('Товар релиза могут купить только победители розыгрыша');
    }
    if (quantity !== 1) throw badRequest('Товар релиза можно купить только в одном экземпляре');
  }
  if (!product.dropOnly && variant.stock <= 0) throw badRequest('Этот размер закончился');

  const cart = (await Cart.findOne({ userId: req.user._id })) || new Cart({ userId: req.user._id, items: [] });
  const same = cart.items.find((i) => String(i.variantId) === String(variantId) && samePersonalization(i.personalization, personalization));
  // Сколько единиц этого размера уже в корзине (с любой персонализацией)
  const already = cart.items.filter((i) => String(i.variantId) === String(variantId)).reduce((s, i) => s + i.quantity, 0);
  if (product.dropOnly && already >= 1) throw badRequest('Товар релиза уже в корзине');
  if (!product.dropOnly && already + quantity > variant.stock) throw badRequest(`В наличии только ${variant.stock} шт. этого размера`);

  if (same) {
    if (same.quantity + quantity > MAX_QTY) throw badRequest(`Не больше ${MAX_QTY} шт. в одной позиции`);
    same.quantity += quantity;
  } else {
    if (cart.items.length >= MAX_LINES) throw badRequest(`В корзине не может быть больше ${MAX_LINES} позиций`);
    cart.items.push({ variantId, quantity, personalization });
  }
  await cart.save();
  res.status(201).json({ ok: true, count: cart.items.reduce((s, i) => s + i.quantity, 0) });
});

// PATCH /api/cart/items/:itemId — изменить количество
router.patch('/items/:itemId', async (req, res) => {
  const itemId = v.objectId(req.params.itemId, 'позиция');
  const quantity = v.int(v.obj(req.body, 'тело запроса').quantity, 'количество', { min: 1, max: MAX_QTY });
  const cart = await Cart.findOne({ userId: req.user._id });
  const item = cart && cart.items.id(itemId);
  if (!item) throw notFound('Позиция не найдена');
  const variant = await Variant.findById(item.variantId).lean();
  const product = variant && (await Product.findById(variant.productId).select('dropOnly').lean());
  if (product && product.dropOnly && quantity !== 1) throw badRequest('Товар релиза можно купить только в одном экземпляре');
  const others = cart.items.filter((i) => String(i.variantId) === String(item.variantId) && String(i._id) !== String(itemId)).reduce((s, i) => s + i.quantity, 0);
  if (variant && others + quantity > variant.stock && quantity > item.quantity) {
    throw badRequest(`В наличии только ${variant.stock} шт. этого размера`);
  }
  item.quantity = quantity;
  await cart.save();
  res.json({ ok: true });
});

// DELETE /api/cart/items/:itemId — удалить позицию
router.delete('/items/:itemId', async (req, res) => {
  const itemId = v.objectId(req.params.itemId, 'позиция');
  await Cart.updateOne({ userId: req.user._id }, { $pull: { items: { _id: itemId } } });
  res.json({ ok: true });
});

// DELETE /api/cart — очистить корзину
router.delete('/', async (req, res) => {
  await Cart.updateOne({ userId: req.user._id }, { $set: { items: [] } });
  res.json({ ok: true });
});

module.exports = router;
