// Администратор: товары и размерные варианты, команды, игроки, таблицы размеров
const express = require('express');
const { Product, Variant, Team, Player, SizeChart, Cart } = require('../../models');
const v = require('../../utils/validate');
const { badRequest, notFound, conflict } = require('../../utils/httpError');
const C = require('../../config/constants');
const { imagesUpload, saveImages, removeImages } = require('../../middleware/upload');
const { toCards, sortSizes } = require('../../services/catalog');
const { notifyRestock } = require('../../services/stockAlerts');
const adminLog = require('../../services/adminLog');

const router = express.Router();
const HEX = /^#[0-9a-fA-F]{6}$/;
const SLUG = /^[a-z0-9-]{2,80}$/;

// ---------- Товары ----------

function parseProduct(body, partial) {
  const b = v.obj(body, 'тело запроса');
  const d = {};
  const has = (k) => !partial || b[k] !== undefined;
  if (has('title')) d.title = v.str(b.title, 'название', { min: 3, max: 140 });
  if (has('description')) d.description = v.str(b.description, 'описание', { max: 3000, optional: true });
  if (has('category')) d.category = v.oneOf(b.category, 'категория', Object.keys(C.CATEGORIES));
  if (has('subcategory')) d.subcategory = v.str(b.subcategory, 'подкатегория', { max: 20, optional: true, pattern: /^[a-z]*$/ });
  if (has('brand')) d.brand = v.str(b.brand, 'бренд', { min: 2, max: 40 });
  if (has('teamId')) d.teamId = v.objectId(b.teamId, 'команда', { optional: true });
  if (has('playerId')) d.playerId = v.objectId(b.playerId, 'игрок', { optional: true });
  if (has('edition')) d.edition = v.oneOf(b.edition, 'версия', Object.keys(C.EDITIONS), { optional: true });
  if (has('kit')) d.kit = v.oneOf(b.kit, 'комплект', Object.keys(C.KITS), { optional: true });
  if (has('season')) d.season = v.str(b.season, 'сезон', { pattern: /^\d{4}-\d{2}$/, max: 7 });
  if (has('isAllStar')) d.isAllStar = v.bool(b.isAllStar, 'All-Star', { optional: true }) || false;
  if (has('gender')) d.gender = v.oneOf(b.gender, 'пол', Object.keys(C.GENDERS));
  if (has('material')) d.material = v.str(b.material, 'материал', { max: 120, optional: true });
  if (has('price')) d.price = v.int(b.price, 'цена', { min: 1, max: 10000000 });
  if (has('oldPrice')) d.oldPrice = v.int(b.oldPrice, 'старая цена', { min: 0, max: 10000000, optional: true });
  if (has('personalizable')) d.personalizable = v.bool(b.personalizable, 'персонализация', { optional: true }) || false;
  if (has('isActive')) d.isActive = v.bool(b.isActive, 'показывать', { optional: true }) !== false;
  if (d.category && d.subcategory && !C.CATEGORIES[d.category].sub[d.subcategory]) throw badRequest('Подкатегория не относится к категории');
  if (d.oldPrice !== undefined && d.oldPrice !== null && d.price !== undefined && d.oldPrice && d.oldPrice <= d.price) {
    throw badRequest('Старая цена должна быть больше текущей (или пустой)');
  }
  return d;
}

async function checkRefs(d) {
  if (d.teamId && !(await Team.exists({ _id: d.teamId }))) throw badRequest('Команда не найдена');
  if (d.playerId && !(await Player.exists({ _id: d.playerId }))) throw badRequest('Игрок не найден');
}

// GET /api/admin/products?q=&category=&page= — все товары, включая скрытые
router.get('/products', async (req, res) => {
  const filter = {};
  const q = v.str(req.query.q, 'поиск', { max: 80, optional: true });
  if (q) filter.title = new RegExp(v.escapeRegex(q), 'i');
  const category = v.oneOf(req.query.category, 'категория', Object.keys(C.CATEGORIES), { optional: true });
  if (category) filter.category = category;
  const page = v.int(req.query.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const limit = 20;
  const [total, list] = await Promise.all([
    Product.countDocuments(filter),
    Product.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  const stock = await Variant.aggregate([
    { $match: { productId: { $in: list.map((p) => p._id) } } },
    { $group: { _id: '$productId', total: { $sum: '$stock' }, sizes: { $sum: 1 }, empty: { $sum: { $cond: [{ $lte: ['$stock', 0] }, 1, 0] } } } },
  ]);
  const sMap = new Map(stock.map((s) => [String(s._id), s]));
  const cards = await toCards(list);
  res.json({
    items: cards.map((c, i) => ({
      ...c,
      isActive: list[i].isActive,
      stockTotal: sMap.has(String(c.id)) ? sMap.get(String(c.id)).total : 0,
      sizesCount: sMap.has(String(c.id)) ? sMap.get(String(c.id)).sizes : 0,
      sizesEmpty: sMap.has(String(c.id)) ? sMap.get(String(c.id)).empty : 0,
    })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

// GET /api/admin/products/:id — товар с вариантами
router.get('/products/:id', async (req, res) => {
  const product = await Product.findById(v.objectId(req.params.id)).lean();
  if (!product) throw notFound('Товар не найден');
  const variants = await Variant.find({ productId: product._id }).lean();
  const order = sortSizes(variants.map((x) => x.size));
  variants.sort((a, b) => order.indexOf(a.size) - order.indexOf(b.size));
  res.json({ product, variants });
});

// POST /api/admin/products
router.post('/products', async (req, res) => {
  const data = parseProduct(req.body, false);
  await checkRefs(data);
  const product = await Product.create(data);
  await adminLog.log(req, { action: 'create', entity: 'product', entityId: product._id, summary: `Создан товар: ${product.title}`, after: product });
  res.status(201).json({ id: product._id });
});

// PATCH /api/admin/products/:id
router.patch('/products/:id', async (req, res) => {
  const product = await Product.findById(v.objectId(req.params.id));
  if (!product) throw notFound('Товар не найден');
  const data = parseProduct(req.body, true);
  await checkRefs(data);
  const before = product.toObject();
  Object.assign(product, data);
  if (product.oldPrice && product.oldPrice <= product.price) throw badRequest('Старая цена должна быть больше текущей');
  await product.save();
  await adminLog.log(req, { action: 'update', entity: 'product', entityId: product._id, summary: `Изменён товар: ${product.title}`, before, after: product });
  res.json({ ok: true });
});

// DELETE /api/admin/products/:id — товар скрывается (заказы и отзывы на него сохраняются)
router.delete('/products/:id', async (req, res) => {
  const product = await Product.findById(v.objectId(req.params.id));
  if (!product) throw notFound('Товар не найден');
  const before = product.toObject();
  product.isActive = false;
  await product.save();
  await adminLog.log(req, { action: 'hide', entity: 'product', entityId: product._id, summary: `Товар скрыт: ${product.title}`, before, after: product });
  res.json({ ok: true });
});

// POST /api/admin/products/:id/images — загрузка фото (всего не больше 8)
router.post('/products/:id/images', imagesUpload('images', C.RULES.MAX_PRODUCT_IMAGES), async (req, res) => {
  const product = await Product.findById(v.objectId(req.params.id));
  if (!product) throw notFound('Товар не найден');
  const files = req.files || [];
  if (!files.length) throw badRequest('Выберите фото');
  if (product.images.length + files.length > C.RULES.MAX_PRODUCT_IMAGES) throw badRequest('У товара может быть не больше 8 фото');
  const before = product.toObject();
  const saved = await saveImages(files, 'products');
  product.images.push(...saved);
  await product.save();
  await adminLog.log(req, { action: 'update', entity: 'product', entityId: product._id, summary: `Добавлены фото (${saved.length}): ${product.title}`, before, after: product });
  res.status(201).json({ images: product.images });
});

// DELETE /api/admin/products/:id/images { image }
router.delete('/products/:id/images', async (req, res) => {
  const product = await Product.findById(v.objectId(req.params.id));
  if (!product) throw notFound('Товар не найден');
  const image = v.str(v.obj(req.body, 'тело запроса').image, 'фото', { max: 200 });
  if (!product.images.includes(image)) throw notFound('Фото не найдено');
  const before = product.toObject();
  product.images = product.images.filter((i) => i !== image);
  await product.save();
  await removeImages([image]);
  await adminLog.log(req, { action: 'update', entity: 'product', entityId: product._id, summary: `Удалено фото: ${product.title}`, before, after: product });
  res.json({ images: product.images });
});

// ---------- Размерные варианты ----------

// POST /api/admin/products/:id/variants { size, stock, sku }
router.post('/products/:id/variants', async (req, res) => {
  const product = await Product.findById(v.objectId(req.params.id)).lean();
  if (!product) throw notFound('Товар не найден');
  const b = v.obj(req.body, 'тело запроса');
  const size = v.oneOf(b.size, 'размер', C.ALL_SIZES);
  const stock = v.int(b.stock, 'остаток', { min: 0, max: 100000 });
  const sku = v.str(b.sku, 'артикул', { min: 3, max: 40, pattern: /^[A-Za-z0-9_-]+$/ }).toUpperCase();
  if (await Variant.exists({ productId: product._id, size })) throw conflict('Такой размер у товара уже есть');
  if (await Variant.exists({ sku })) throw conflict('Артикул уже занят');
  const variant = await Variant.create({ productId: product._id, size, stock, sku });
  await adminLog.log(req, { action: 'create', entity: 'variant', entityId: variant._id, summary: `Добавлен размер ${size} (${stock} шт.): ${product.title}`, after: variant });
  res.status(201).json({ variant });
});

// PATCH /api/admin/variants/:id { stock?, sku? } — при поступлении уведомляем подписчиков
router.patch('/variants/:id', async (req, res) => {
  const b = v.obj(req.body, 'тело запроса');
  const set = {};
  if (b.stock !== undefined) set.stock = v.int(b.stock, 'остаток', { min: 0, max: 100000 });
  if (b.sku !== undefined) set.sku = v.str(b.sku, 'артикул', { min: 3, max: 40, pattern: /^[A-Za-z0-9_-]+$/ }).toUpperCase();
  const before = await Variant.findById(v.objectId(req.params.id)).lean();
  if (!before) throw notFound('Размер не найден');
  if (set.sku && set.sku !== before.sku && (await Variant.exists({ sku: set.sku }))) throw conflict('Артикул уже занят');
  const after = await Variant.findByIdAndUpdate(before._id, { $set: set }, { new: true }).lean();
  let notified = 0;
  if (before.stock <= 0 && after.stock > 0) notified = await notifyRestock(after._id);
  const product = await Product.findById(after.productId).select('title').lean();
  await adminLog.log(req, { action: 'update', entity: 'variant', entityId: after._id, summary: `Размер ${after.size}: ${product ? product.title : ''}`, before, after });
  res.json({ variant: after, notified });
});

// DELETE /api/admin/variants/:id
router.delete('/variants/:id', async (req, res) => {
  const variant = await Variant.findById(v.objectId(req.params.id)).lean();
  if (!variant) throw notFound('Размер не найден');
  if (await Cart.exists({ 'items.variantId': variant._id })) throw conflict('Размер лежит в корзинах покупателей — обнулите остаток вместо удаления');
  await Variant.deleteOne({ _id: variant._id });
  await adminLog.log(req, { action: 'delete', entity: 'variant', entityId: variant._id, summary: `Удалён размер ${variant.size}`, before: variant });
  res.json({ ok: true });
});

// ---------- Команды ----------

function parseTeam(body, partial) {
  const b = v.obj(body, 'тело запроса');
  const d = {};
  const has = (k) => !partial || b[k] !== undefined;
  if (has('name')) d.name = v.str(b.name, 'название', { min: 2, max: 60 });
  if (has('city')) d.city = v.str(b.city, 'город', { min: 2, max: 60 });
  if (has('slug')) d.slug = v.str(b.slug, 'slug', { pattern: SLUG, max: 80 }).toLowerCase();
  if (has('abbr')) d.abbr = v.str(b.abbr, 'аббревиатура', { min: 2, max: 4, pattern: /^[A-Za-z]+$/ }).toUpperCase();
  if (has('conference')) d.conference = v.oneOf(b.conference, 'конференция', C.CONFERENCES);
  if (has('division')) d.division = v.oneOf(b.division, 'дивизион', Object.values(C.DIVISIONS).flat());
  if (b.colors !== undefined || !partial) {
    const c = v.obj(b.colors, 'цвета');
    d.colors = { primary: v.str(c.primary, 'основной цвет', { pattern: HEX, max: 7 }), secondary: v.str(c.secondary, 'дополнительный цвет', { pattern: HEX, max: 7 }) };
  }
  return d;
}

router.get('/teams', async (req, res) => {
  const teams = await Team.find().sort({ conference: 1, division: 1, city: 1 }).lean();
  const counts = await Player.aggregate([{ $group: { _id: '$teamId', n: { $sum: 1 } } }]);
  const cMap = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ items: teams.map((t) => ({ ...t, playersCount: cMap.get(String(t._id)) || 0 })) });
});

router.post('/teams', async (req, res) => {
  const data = parseTeam(req.body, false);
  const team = await Team.create(data);
  await adminLog.log(req, { action: 'create', entity: 'team', entityId: team._id, summary: `Создана команда: ${team.city} ${team.name}`, after: team });
  res.status(201).json({ id: team._id });
});

router.patch('/teams/:id', async (req, res) => {
  const team = await Team.findById(v.objectId(req.params.id));
  if (!team) throw notFound('Команда не найдена');
  const before = team.toObject();
  const data = parseTeam(req.body, true);
  if (data.conference && data.division && !C.DIVISIONS[data.conference].includes(data.division)) throw badRequest('Дивизион не относится к конференции');
  Object.assign(team, data);
  await team.save();
  await adminLog.log(req, { action: 'update', entity: 'team', entityId: team._id, summary: `Изменена команда: ${team.city} ${team.name}`, before, after: team });
  res.json({ ok: true });
});

// ---------- Игроки ----------

function parsePlayer(body, partial) {
  const b = v.obj(body, 'тело запроса');
  const d = {};
  const has = (k) => !partial || b[k] !== undefined;
  if (has('name')) d.name = v.str(b.name, 'имя', { min: 2, max: 80 });
  if (has('slug')) d.slug = v.str(b.slug, 'slug', { pattern: SLUG, max: 80 }).toLowerCase();
  if (has('teamId')) d.teamId = v.objectId(b.teamId, 'команда');
  if (has('number')) d.number = v.int(b.number, 'номер', { min: 0, max: 99 });
  if (has('position')) d.position = v.oneOf(b.position, 'позиция', C.POSITIONS);
  if (has('isActive')) d.isActive = v.bool(b.isActive, 'активен', { optional: true }) !== false;
  return d;
}

router.get('/players', async (req, res) => {
  const filter = {};
  const teamId = v.objectId(req.query.teamId, 'команда', { optional: true });
  if (teamId) filter.teamId = teamId;
  const players = await Player.find(filter).sort({ name: 1 }).limit(500).lean();
  res.json({ items: players });
});

router.post('/players', async (req, res) => {
  const data = parsePlayer(req.body, false);
  if (!(await Team.exists({ _id: data.teamId }))) throw badRequest('Команда не найдена');
  const player = await Player.create(data);
  await adminLog.log(req, { action: 'create', entity: 'player', entityId: player._id, summary: `Добавлен игрок: ${player.name}`, after: player });
  res.status(201).json({ id: player._id });
});

router.patch('/players/:id', async (req, res) => {
  const player = await Player.findById(v.objectId(req.params.id));
  if (!player) throw notFound('Игрок не найден');
  const data = parsePlayer(req.body, true);
  if (data.teamId && !(await Team.exists({ _id: data.teamId }))) throw badRequest('Команда не найдена');
  const before = player.toObject();
  Object.assign(player, data);
  await player.save();
  await adminLog.log(req, { action: 'update', entity: 'player', entityId: player._id, summary: `Изменён игрок: ${player.name}`, before, after: player });
  res.json({ ok: true });
});

// ---------- Таблицы размеров ----------

router.get('/size-charts', async (req, res) => {
  res.json({ items: await SizeChart.find().sort({ category: 1 }).lean() });
});

// PUT /api/admin/size-charts/:category { title, note, rows: [...] }
router.put('/size-charts/:category', async (req, res) => {
  const category = v.oneOf(req.params.category, 'категория', Object.keys(C.CATEGORIES));
  const b = v.obj(req.body, 'тело запроса');
  const num = (val, field) => (v.isEmpty(val) ? null : v.int(typeof val === 'number' ? Math.round(val) : val, field, { min: 0, max: 400 }));
  const rows = v.arr(b.rows, 'строки', (r, f) => {
    const row = v.obj(r, f);
    return {
      size: v.str(row.size, `${f}.размер`, { max: 10 }),
      chest: num(row.chest, `${f}.грудь`),
      waist: num(row.waist, `${f}.талия`),
      length: num(row.length, `${f}.длина`),
      footLength: v.isEmpty(row.footLength) ? null : Number(v.str(String(row.footLength), `${f}.стопа`, { pattern: /^\d{1,2}(\.\d)?$/, max: 4 })),
      eu: v.str(row.eu, `${f}.EU`, { max: 10, optional: true }),
      cm: v.isEmpty(row.cm) ? null : Number(v.str(String(row.cm), `${f}.см`, { pattern: /^\d{1,2}(\.\d)?$/, max: 4 })),
    };
  }, { min: 1, max: 40 });
  const before = await SizeChart.findOne({ category }).lean();
  const after = await SizeChart.findOneAndUpdate(
    { category },
    { $set: { title: v.str(b.title, 'заголовок', { max: 100, optional: true }), note: v.str(b.note, 'примечание', { max: 500, optional: true }), rows } },
    { new: true, upsert: true }
  ).lean();
  await adminLog.log(req, { action: before ? 'update' : 'create', entity: 'sizeChart', entityId: after._id, summary: `Таблица размеров: ${C.CATEGORIES[category].label}`, before, after });
  res.json({ chart: after });
});

module.exports = router;
