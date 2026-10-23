// Публичный каталог: справочники, товары, поиск, команды, игроки, таблицы размеров
const express = require('express');
const { Team, Player, Product, Variant, SizeChart } = require('../models');
const C = require('../config/constants');
const v = require('../utils/validate');
const { notFound } = require('../utils/httpError');
const catalog = require('../services/catalog');
const reviewsService = require('../services/reviews');

const router = express.Router();

// GET /api/meta — справочники для фронтенда
router.get('/meta', (req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    categories: C.CATEGORIES,
    editions: C.EDITIONS,
    kits: C.KITS,
    genders: C.GENDERS,
    positions: C.POSITIONS,
    conferences: C.CONFERENCES,
    divisions: C.DIVISIONS,
    sizes: { apparel: C.APPAREL_SIZES, authentic: C.AUTHENTIC_SIZES, oneSize: C.ONE_SIZE, shoesUS: C.SHOE_SIZES_US },
    conditions: C.CONDITIONS,
    sizeFit: C.SIZE_FIT,
    orderStatuses: C.ORDER_STATUS_LABELS,
    rules: C.RULES,
    sorts: Object.keys(catalog.SORTS),
  });
});

// GET /api/facets — значения для фильтров, зависящие от данных (бренды, сезоны, цены)
router.get('/facets', async (req, res) => {
  const base = { isActive: true, dropOnly: false };
  const [brands, seasons, priceRange] = await Promise.all([
    Product.distinct('brand', base),
    Product.distinct('season', base),
    Product.aggregate([{ $match: base }, { $group: { _id: null, min: { $min: '$price' }, max: { $max: '$price' } } }]),
  ]);
  res.json({
    brands: brands.sort(),
    seasons: seasons.sort().reverse(),
    price: priceRange[0] ? { min: priceRange[0].min, max: priceRange[0].max } : { min: 0, max: 0 },
  });
});

// GET /api/products — поиск, фильтры, сортировка, пагинация
router.get('/products', async (req, res) => {
  res.json(await catalog.searchProducts(req.query));
});

// GET /api/products/:id — карточка товара
router.get('/products/:id', async (req, res) => {
  const id = v.objectId(req.params.id);
  const product = await Product.findOne({ _id: id, isActive: true }).lean();
  if (!product) throw notFound('Товар не найден');
  const [team, player, variants, sizeChart] = await Promise.all([
    product.teamId ? Team.findById(product.teamId).lean() : null,
    product.playerId ? Player.findById(product.playerId).lean() : null,
    Variant.find({ productId: id }).select('size stock sku').lean(),
    SizeChart.findOne({ category: product.category }).lean(),
  ]);
  const card = catalog.cardView(product, team, player, []);
  card.description = product.description;
  card.material = product.material;
  card.variants = catalog
    .sortSizes(variants.map((x) => x.size))
    .map((size) => {
      const vr = variants.find((x) => x.size === size);
      return { id: vr._id, size: vr.size, stock: vr.stock, sku: vr.sku };
    });
  card.sizes = card.variants.filter((x) => x.stock > 0).map((x) => x.size);
  card.sizeChart = sizeChart ? { title: sizeChart.title, note: sizeChart.note, rows: sizeChart.rows } : null;
  card.editionInfo = product.edition ? C.EDITIONS[product.edition] : null;
  // Подсказка по посадке из отзывов
  card.sizeFit = (await reviewsService.summary(id)).sizeFit;

  // Похожие товары: та же категория, та же команда или игрок
  const similarOr = [];
  if (product.teamId) similarOr.push({ teamId: product.teamId });
  if (product.playerId) similarOr.push({ playerId: product.playerId });
  const base = { _id: { $ne: id }, isActive: true, dropOnly: false };
  let related = await Product.find({ ...base, category: product.category, ...(similarOr.length ? { $or: similarOr } : {}) })
    .sort({ soldCount: -1 })
    .limit(8)
    .lean();
  if (related.length < 4) {
    const more = await Product.find({ ...base, category: product.category, _id: { $nin: [id, ...related.map((r) => r._id)] } })
      .sort({ soldCount: -1 })
      .limit(8 - related.length)
      .lean();
    related = related.concat(more);
  }
  card.related = await catalog.toCards(related);

  // «Собери комплект»: шорты той же команды и комплекта к джерси
  card.kitSet = [];
  if (product.category === 'jersey' && product.teamId && product.kit) {
    const shorts = await Product.find({ ...base, category: 'shorts', teamId: product.teamId, kit: product.kit }).limit(2).lean();
    card.kitSet = await catalog.toCards(shorts);
  }
  res.json({ product: card });
});

// GET /api/search/suggest?q= — подсказки поиска: товары, команды, игроки
router.get('/search/suggest', async (req, res) => {
  const text = v.str(req.query.q, 'поиск', { max: 80, optional: true });
  if (!text || text.length < 2) return res.json({ products: [], teams: [], players: [] });
  const re = new RegExp(v.escapeRegex(text), 'i');
  const [products, teams, players] = await Promise.all([
    Product.find({ isActive: true, dropOnly: false, $or: [{ title: re }, { brand: re }] })
      .sort({ soldCount: -1 })
      .limit(6)
      .select('title price images category teamId')
      .lean(),
    Team.find({ $or: [{ name: re }, { city: re }, { abbr: re }] }).limit(5).select('name city slug abbr colors').lean(),
    Player.find({ name: re }).limit(5).select('name slug number position teamId').lean(),
  ]);
  res.json({
    products: products.map((p) => ({ id: p._id, title: p.title, price: p.price, category: p.category })),
    teams: teams.map(catalog.teamView),
    players: players.map(catalog.playerView),
  });
});

// GET /api/teams — все команды (фронтенд группирует по конференциям и дивизионам)
router.get('/teams', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60');
  const teams = await Team.find().sort({ conference: 1, division: 1, city: 1 }).lean();
  res.json({
    teams: teams.map((t) => ({ ...catalog.teamView(t), conference: t.conference, division: t.division })),
  });
});

// GET /api/teams/:slug — команда и состав
router.get('/teams/:slug', async (req, res) => {
  const slug = v.str(req.params.slug, 'slug', { max: 80, pattern: /^[a-z0-9-]+$/ });
  const team = await Team.findOne({ slug }).lean();
  if (!team) throw notFound('Команда не найдена');
  const [players, productCount] = await Promise.all([
    Player.find({ teamId: team._id, isActive: true }).sort({ number: 1 }).lean(),
    Product.countDocuments({ teamId: team._id, isActive: true, dropOnly: false }),
  ]);
  res.json({
    team: { ...catalog.teamView(team), conference: team.conference, division: team.division },
    players: players.map(catalog.playerView),
    productCount,
  });
});

// GET /api/players?team=slug&q= — список игроков (для фильтров)
router.get('/players', async (req, res) => {
  const filter = { isActive: true };
  const teamSlug = v.str(req.query.team, 'команда', { max: 80, optional: true, pattern: /^[a-z0-9-]+$/ });
  if (teamSlug) {
    const team = await Team.findOne({ slug: teamSlug }).select('_id').lean();
    filter.teamId = team ? team._id : null;
  }
  const text = v.str(req.query.q, 'поиск', { max: 80, optional: true });
  if (text) filter.name = new RegExp(v.escapeRegex(text), 'i');
  const players = await Player.find(filter).sort({ name: 1 }).limit(200).lean();
  res.json({ players: players.map((p) => ({ ...catalog.playerView(p), teamId: p.teamId })) });
});

// GET /api/players/:slug — игрок и его команда
router.get('/players/:slug', async (req, res) => {
  const slug = v.str(req.params.slug, 'slug', { max: 80, pattern: /^[a-z0-9-]+$/ });
  const player = await Player.findOne({ slug }).lean();
  if (!player) throw notFound('Игрок не найден');
  const [team, productCount] = await Promise.all([
    Team.findById(player.teamId).lean(),
    Product.countDocuments({ playerId: player._id, isActive: true, dropOnly: false }),
  ]);
  res.json({
    player: { ...catalog.playerView(player), isActive: player.isActive },
    team: team ? { ...catalog.teamView(team), conference: team.conference, division: team.division } : null,
    productCount,
  });
});

// GET /api/size-charts/:category — таблица размеров
router.get('/size-charts/:category', async (req, res) => {
  const category = v.oneOf(req.params.category, 'категория', Object.keys(C.CATEGORIES));
  const chart = await SizeChart.findOne({ category }).lean();
  if (!chart) throw notFound('Таблица размеров не найдена');
  res.json({ chart: { category, title: chart.title, note: chart.note, rows: chart.rows } });
});

module.exports = router;
