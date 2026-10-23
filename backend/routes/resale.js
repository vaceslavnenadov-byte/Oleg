// Перепродажа: витрина, объявление, подача объявления, покупка, мои объявления
const express = require('express');
const { ResaleListing, Product, Team, Player } = require('../models');
const v = require('../utils/validate');
const { badRequest, notFound, conflict } = require('../utils/httpError');
const { verifyToken, optionalToken } = require('../middleware/auth');
const { imagesUpload, saveImages, removeImages } = require('../middleware/upload');
const { CATEGORIES, CONDITIONS, ALL_SIZES, RULES } = require('../config/constants');
const resale = require('../services/resale');
const { parseAddress } = require('../services/orders');
const { orderView } = require('./orders');

const router = express.Router();

const SORTS = { new: { createdAt: -1 }, price_asc: { price: 1 }, price_desc: { price: -1 } };

async function refId(Model, value, field) {
  if (v.isEmpty(value)) return null;
  const s = v.str(value, field, { max: 80, pattern: /^[a-z0-9-]+$/ });
  const doc = await Model.findOne({ slug: s }).select('_id').lean();
  return doc ? doc._id : 'none';
}

// GET /api/resale — витрина одобренных объявлений
router.get('/', async (req, res) => {
  const q = req.query;
  const filter = { status: 'active', authStatus: 'approved' };
  const category = v.oneOf(q.category, 'категория', Object.keys(CATEGORIES), { optional: true });
  if (category) filter.category = category;
  const condition = v.oneOf(q.condition, 'состояние', Object.keys(CONDITIONS), { optional: true });
  if (condition) filter.condition = condition;
  const size = v.oneOf(q.size, 'размер', ALL_SIZES, { optional: true });
  if (size) filter.size = size;
  const teamId = await refId(Team, q.team, 'команда');
  if (teamId) filter.teamId = teamId === 'none' ? null : teamId;
  if (teamId === 'none') filter._id = null;
  const playerId = await refId(Player, q.player, 'игрок');
  if (playerId) filter.playerId = playerId === 'none' ? null : playerId;
  if (playerId === 'none') filter._id = null;
  const priceMin = v.int(q.priceMin, 'цена от', { min: 0, max: 10000000, optional: true });
  const priceMax = v.int(q.priceMax, 'цена до', { min: 0, max: 10000000, optional: true });
  if (priceMin !== null || priceMax !== null) {
    filter.price = {};
    if (priceMin !== null) filter.price.$gte = priceMin;
    if (priceMax !== null) filter.price.$lte = priceMax;
  }
  const text = v.str(q.q, 'поиск', { max: 80, optional: true });
  if (text) filter.title = new RegExp(v.escapeRegex(text), 'i');
  const sort = v.oneOf(q.sort, 'сортировка', Object.keys(SORTS), { optional: true }) || 'new';
  const page = v.int(q.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const limit = 12;
  const [total, list] = await Promise.all([
    ResaleListing.countDocuments(filter),
    ResaleListing.find(filter).sort(SORTS[sort]).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  res.json({ items: await resale.listingViews(list), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// GET /api/resale/mine — мои объявления (все статусы)
router.get('/mine', verifyToken, async (req, res) => {
  const list = await ResaleListing.find({ sellerId: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ items: await resale.listingViews(list, { isOwnerOf: () => true }) });
});

// GET /api/resale/:id — объявление: публично, только если одобрено; продавцу и админу — всегда
router.get('/:id', optionalToken, async (req, res) => {
  const listing = await ResaleListing.findById(v.objectId(req.params.id)).lean();
  if (!listing) throw notFound('Объявление не найдено');
  const isOwner = req.user && (String(listing.sellerId) === String(req.user._id) || req.user.role === 'admin');
  const isBuyer = req.user && listing.buyerId && String(listing.buyerId) === String(req.user._id);
  const publicVisible = listing.authStatus === 'approved' && ['active', 'sold'].includes(listing.status);
  if (!publicVisible && !isOwner && !isBuyer) throw notFound('Объявление не найдено');
  const [view] = await resale.listingViews([listing], { isOwnerOf: () => isOwner });
  view.priceHistory = await resale.priceHistory(listing);
  view.isMine = !!(req.user && String(listing.sellerId) === String(req.user._id));
  res.json({ listing: view });
});

// POST /api/resale — подать объявление (multipart: поля + 3–8 фото)
router.post('/', verifyToken, imagesUpload('images', RULES.RESALE_MAX_IMAGES), async (req, res) => {
  const b = req.body || {};
  const files = req.files || [];
  if (files.length < RULES.RESALE_MIN_IMAGES) throw badRequest(`Нужно от ${RULES.RESALE_MIN_IMAGES} до ${RULES.RESALE_MAX_IMAGES} фото: бирки, швы, номер, этикетка внутри`);

  const data = {
    title: v.str(b.title, 'название', { min: 5, max: 140 }),
    description: v.str(b.description, 'описание', { max: 2000, optional: true }),
    size: v.oneOf(b.size, 'размер', ALL_SIZES),
    condition: v.oneOf(b.condition, 'состояние', Object.keys(CONDITIONS)),
    price: v.int(b.price, 'цена', { min: 100, max: 10000000 }),
  };
  data.gameWornProof = v.str(b.gameWornProof, 'подтверждение', { max: 1000, optional: true });
  if (data.condition === 'game_worn' && data.gameWornProof.length < 20) {
    throw badRequest('Для игровой (game-worn) вещи опишите подтверждение: матч, сертификат подлинности, источник — не короче 20 символов');
  }

  // Если вещь из каталога — категория, команда и игрок берутся из товара
  const productId = v.objectId(b.productId, 'товар каталога', { optional: true });
  if (productId) {
    const product = await Product.findById(productId).lean();
    if (!product) throw badRequest('Товар каталога не найден');
    Object.assign(data, { productId, category: product.category, teamId: product.teamId, playerId: product.playerId });
  } else {
    data.category = v.oneOf(b.category, 'категория', Object.keys(CATEGORIES));
    const teamId = v.objectId(b.teamId, 'команда', { optional: true });
    const playerId = v.objectId(b.playerId, 'игрок', { optional: true });
    if (teamId && !(await Team.exists({ _id: teamId }))) throw badRequest('Команда не найдена');
    if (playerId && !(await Player.exists({ _id: playerId }))) throw badRequest('Игрок не найден');
    Object.assign(data, { teamId, playerId });
  }
  if ((await ResaleListing.countDocuments({ sellerId: req.user._id, status: 'moderation' })) >= 10) {
    throw badRequest('На проверке уже 10 ваших объявлений — дождитесь результата');
  }

  const images = await saveImages(files, 'resale');
  try {
    const listing = await ResaleListing.create({
      ...data,
      images,
      sellerId: req.user._id,
      fee: resale.fee(data.price),
      status: 'moderation',
      authStatus: 'pending',
    });
    res.status(201).json({ listing: { id: listing._id, fee: listing.fee, payout: listing.price - listing.fee } });
  } catch (err) {
    await removeImages(images);
    throw err;
  }
});

// POST /api/resale/:id/cancel — снять своё объявление (до продажи)
router.post('/:id/cancel', verifyToken, async (req, res) => {
  const listing = await ResaleListing.findOneAndUpdate(
    { _id: v.objectId(req.params.id), sellerId: req.user._id, status: { $in: ['moderation', 'active'] } },
    { $set: { status: 'cancelled' } },
    { new: true }
  );
  if (!listing) {
    const exists = await ResaleListing.exists({ _id: req.params.id, sellerId: req.user._id });
    throw exists ? conflict('Объявление уже продано или снято') : notFound('Объявление не найдено');
  }
  res.json({ ok: true });
});

// POST /api/resale/:id/buy { address } — покупка с баланса
router.post('/:id/buy', verifyToken, async (req, res) => {
  const address = parseAddress(v.obj(req.body, 'тело запроса').address);
  const order = await resale.buy(v.objectId(req.params.id), req.user, address);
  res.status(201).json({ order: orderView(order) });
});

module.exports = router;
