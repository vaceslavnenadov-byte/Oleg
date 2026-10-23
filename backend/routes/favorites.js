// Избранное, подписки на команды и игроков, «Сообщить о поступлении»
const express = require('express');
const { Favorite, Product, User, Team, Player, Variant, StockAlert } = require('../models');
const v = require('../utils/validate');
const { badRequest, notFound } = require('../utils/httpError');
const { verifyToken } = require('../middleware/auth');
const { toCards, teamView, playerView } = require('../services/catalog');

// Роутер смонтирован на /api, поэтому вход проверяется у каждого маршрута отдельно,
// а не через router.use (иначе проверка затронула бы чужие маршруты)
const router = express.Router();

const MAX_FAVORITES = 200;

// ---------- Избранные товары ----------

// GET /api/favorites — карточки избранного
router.get('/favorites', verifyToken, async (req, res) => {
  const favs = await Favorite.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  const products = await Product.find({ _id: { $in: favs.map((f) => f.productId) }, isActive: true }).lean();
  const order = new Map(favs.map((f, i) => [String(f.productId), i]));
  products.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)));
  res.json({ items: await toCards(products) });
});

// GET /api/favorites/ids — только id (для сердечек на карточках)
router.get('/favorites/ids', verifyToken, async (req, res) => {
  const ids = await Favorite.find({ userId: req.user._id }).distinct('productId');
  res.json({ ids });
});

// POST /api/favorites/:productId
router.post('/favorites/:productId', verifyToken, async (req, res) => {
  const productId = v.objectId(req.params.productId, 'товар');
  if (!(await Product.exists({ _id: productId, isActive: true }))) throw notFound('Товар не найден');
  if ((await Favorite.countDocuments({ userId: req.user._id })) >= MAX_FAVORITES) throw badRequest(`В избранном не больше ${MAX_FAVORITES} товаров`);
  // upsert: повторное добавление не создаёт дубликат
  await Favorite.updateOne({ userId: req.user._id, productId }, { $setOnInsert: { userId: req.user._id, productId } }, { upsert: true });
  res.status(201).json({ ok: true });
});

// DELETE /api/favorites/:productId
router.delete('/favorites/:productId', verifyToken, async (req, res) => {
  await Favorite.deleteOne({ userId: req.user._id, productId: v.objectId(req.params.productId, 'товар') });
  res.json({ ok: true });
});

// ---------- Подписки на команды и игроков ----------

// GET /api/follows — команды и игроки, за которыми следит пользователь
router.get('/follows', verifyToken, async (req, res) => {
  const user = await User.findById(req.user._id).select('favoriteTeams favoritePlayers').lean();
  const [teams, players] = await Promise.all([
    Team.find({ _id: { $in: user.favoriteTeams } }).lean(),
    Player.find({ _id: { $in: user.favoritePlayers } }).lean(),
  ]);
  res.json({ teams: teams.map(teamView), players: players.map(playerView) });
});

// PUT /api/follows { type: team|player, id, follow: true|false }
router.put('/follows', verifyToken, async (req, res) => {
  const body = v.obj(req.body, 'тело запроса');
  const type = v.oneOf(body.type, 'тип', ['team', 'player']);
  const id = v.objectId(body.id, 'id');
  const follow = v.bool(body.follow, 'подписка');
  const Model = type === 'team' ? Team : Player;
  if (!(await Model.exists({ _id: id }))) throw notFound(type === 'team' ? 'Команда не найдена' : 'Игрок не найден');
  const field = type === 'team' ? 'favoriteTeams' : 'favoritePlayers';
  const user = await User.findByIdAndUpdate(req.user._id, follow ? { $addToSet: { [field]: id } } : { $pull: { [field]: id } }, { new: true });
  res.json({ user: user.toPublic() });
});

// ---------- «Сообщить о поступлении» ----------

// GET /api/stock-alerts — мои подписки на размеры
router.get('/stock-alerts', verifyToken, async (req, res) => {
  const alerts = await StockAlert.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  const variants = await Variant.find({ _id: { $in: alerts.map((a) => a.variantId) } }).lean();
  const products = await Product.find({ _id: { $in: alerts.map((a) => a.productId) } }).select('title category').lean();
  const vMap = new Map(variants.map((x) => [String(x._id), x]));
  const pMap = new Map(products.map((x) => [String(x._id), x]));
  res.json({
    items: alerts
      .filter((a) => vMap.has(String(a.variantId)) && pMap.has(String(a.productId)))
      .map((a) => ({
        id: a._id,
        productId: a.productId,
        title: pMap.get(String(a.productId)).title,
        category: pMap.get(String(a.productId)).category,
        size: vMap.get(String(a.variantId)).size,
        createdAt: a.createdAt,
      })),
  });
});

// POST /api/stock-alerts { variantId } — только для закончившегося размера
router.post('/stock-alerts', verifyToken, async (req, res) => {
  const variantId = v.objectId(v.obj(req.body, 'тело запроса').variantId, 'размер');
  const variant = await Variant.findById(variantId).lean();
  if (!variant) throw notFound('Размер не найден');
  if (variant.stock > 0) throw badRequest('Этот размер есть в наличии — его можно купить сейчас');
  if ((await StockAlert.countDocuments({ userId: req.user._id })) >= 50) throw badRequest('Слишком много подписок на поступление');
  await StockAlert.updateOne(
    { userId: req.user._id, variantId },
    { $setOnInsert: { userId: req.user._id, variantId, productId: variant.productId } },
    { upsert: true }
  );
  res.status(201).json({ ok: true });
});

// DELETE /api/stock-alerts/:id — только своя подписка
router.delete('/stock-alerts/:id', verifyToken, async (req, res) => {
  await StockAlert.deleteOne({ _id: v.objectId(req.params.id), userId: req.user._id });
  res.json({ ok: true });
});

module.exports = router;
