// Серверный поиск, фильтрация и сортировка каталога
const { Team, Player, Product, Variant } = require('../models');
const v = require('../utils/validate');
const { CATEGORIES, EDITIONS, KITS, GENDERS, POSITIONS, CONFERENCES, ALL_SIZES } = require('../config/constants');
const { badRequest } = require('../utils/httpError');

const SORTS = {
  popular: { soldCount: -1, ratingAverage: -1, _id: -1 },
  new: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: -1 },
  rating: { ratingAverage: -1, ratingCount: -1, _id: -1 },
  discount: { discountPercent: -1, soldCount: -1, _id: -1 },
};

const MAX_LIMIT = 48;

// Список значений через запятую: "replica,authentic" → ['replica','authentic']
function list(value, field, allowed, maxItems = 20) {
  if (v.isEmpty(value)) return null;
  if (typeof value !== 'string') throw badRequest(`Параметр «${field}» должен быть строкой`);
  const items = value.split(',').map((s) => s.trim()).filter(Boolean);
  if (items.length > maxItems) throw badRequest(`Слишком много значений в «${field}»`);
  if (allowed) for (const it of items) if (!allowed.includes(it)) throw badRequest(`Недопустимое значение «${field}»: ${it}`);
  return items.length ? items : null;
}

// Команда или игрок по slug или id
async function resolveRef(Model, value, field) {
  if (v.isEmpty(value)) return null;
  const s = v.str(value, field, { max: 80 });
  const doc = /^[0-9a-f]{24}$/i.test(s) ? await Model.findById(s).select('_id').lean() : await Model.findOne({ slug: s.toLowerCase() }).select('_id').lean();
  // Несуществующая команда — пустой результат, а не ошибка
  return doc ? doc._id : 'none';
}

// Пересечение ограничений на одно поле (_id, teamId, playerId):
// несколько фильтров по одному полю должны выполняться одновременно
function restrict(filter, field, ids) {
  if (filter[field] && filter[field].$in) {
    const prev = new Set(filter[field].$in.map(String));
    filter[field] = { $in: ids.filter((id) => prev.has(String(id))) };
  } else {
    filter[field] = { $in: ids };
  }
}

// Разбор query-параметров каталога в фильтр MongoDB
async function buildFilter(q) {
  const filter = { isActive: true, dropOnly: false };

  const categories = list(q.category, 'категория', Object.keys(CATEGORIES));
  if (categories) filter.category = { $in: categories };
  const sub = v.str(q.subcategory, 'подкатегория', { max: 20, optional: true, pattern: /^[a-z]+$/ });
  if (sub) filter.subcategory = sub;

  const editions = list(q.edition, 'версия', Object.keys(EDITIONS));
  if (editions) filter.edition = { $in: editions };
  const kits = list(q.kit, 'комплект', Object.keys(KITS));
  if (kits) filter.kit = { $in: kits };
  const genders = list(q.gender, 'пол', Object.keys(GENDERS));
  if (genders) filter.gender = { $in: genders };
  const brands = list(q.brand, 'бренд', null);
  if (brands) filter.brand = { $in: brands.map((b) => v.str(b, 'бренд', { max: 40 })) };
  const seasons = list(q.season, 'сезон', null);
  if (seasons) {
    for (const s of seasons) if (!/^\d{4}-\d{2}$/.test(s)) throw badRequest('Сезон в формате 2025-26');
    filter.season = { $in: seasons };
  }

  if (v.bool(q.allStar, 'All-Star', { optional: true }) === true) filter.isAllStar = true;
  if (v.bool(q.personalizable, 'персонализация', { optional: true }) === true) filter.personalizable = true;
  if (v.bool(q.sale, 'со скидкой', { optional: true }) === true) filter.discountPercent = { $gt: 0 };

  const priceMin = v.int(q.priceMin, 'цена от', { min: 0, max: 10000000, optional: true });
  const priceMax = v.int(q.priceMax, 'цена до', { min: 0, max: 10000000, optional: true });
  if (priceMin !== null || priceMax !== null) {
    filter.price = {};
    if (priceMin !== null) filter.price.$gte = priceMin;
    if (priceMax !== null) filter.price.$lte = priceMax;
  }

  // Команда и конференция
  const teamId = await resolveRef(Team, q.team, 'команда');
  if (teamId) restrict(filter, 'teamId', teamId === 'none' ? [] : [teamId]);
  const conference = v.oneOf(q.conference, 'конференция', CONFERENCES, { optional: true });
  if (conference) {
    const ids = await Team.find({ conference }).distinct('_id');
    restrict(filter, 'teamId', ids);
  }

  // Игрок и позиция
  const playerId = await resolveRef(Player, q.player, 'игрок');
  if (playerId) restrict(filter, 'playerId', playerId === 'none' ? [] : [playerId]);
  const position = v.oneOf(q.position, 'позиция', POSITIONS, { optional: true });
  if (position) {
    const ids = await Player.find({ position }).distinct('_id');
    restrict(filter, 'playerId', ids);
  }

  // Размер: только товары, где этот размер есть в наличии
  const sizes = list(q.size, 'размер', ALL_SIZES);
  if (sizes) {
    const ids = await Variant.find({ size: { $in: sizes }, stock: { $gt: 0 } }).distinct('productId');
    restrict(filter, '_id', ids);
  }

  // Текстовый поиск: название и бренд, а также имена команд и игроков
  const text = v.str(q.q, 'поиск', { max: 80, optional: true });
  if (text) {
    const re = new RegExp(v.escapeRegex(text), 'i');
    const [teamIds, playerIds] = await Promise.all([
      Team.find({ $or: [{ name: re }, { city: re }, { abbr: re }] }).distinct('_id'),
      Player.find({ name: re }).distinct('_id'),
    ]);
    filter.$or = [{ title: re }, { brand: re }, { teamId: { $in: teamIds } }, { playerId: { $in: playerIds } }];
  }

  return filter;
}

function parsePaging(q) {
  const page = v.int(q.page, 'страница', { min: 1, max: 10000, optional: true }) || 1;
  const limit = v.int(q.limit, 'на странице', { min: 1, max: MAX_LIMIT, optional: true }) || 24;
  const sortKey = v.oneOf(q.sort, 'сортировка', Object.keys(SORTS), { optional: true }) || 'popular';
  return { page, limit, sortKey, sort: SORTS[sortKey] };
}

// Карточки товаров с данными о команде, игроке и доступных размерах
async function toCards(products) {
  const teamIds = [...new Set(products.map((p) => p.teamId).filter(Boolean).map(String))];
  const playerIds = [...new Set(products.map((p) => p.playerId).filter(Boolean).map(String))];
  const productIds = products.map((p) => p._id);
  const [teams, players, variants] = await Promise.all([
    Team.find({ _id: { $in: teamIds } }).select('name city slug abbr colors').lean(),
    Player.find({ _id: { $in: playerIds } }).select('name slug number position').lean(),
    Variant.find({ productId: { $in: productIds }, stock: { $gt: 0 } }).select('productId size').lean(),
  ]);
  const teamMap = new Map(teams.map((t) => [String(t._id), t]));
  const playerMap = new Map(players.map((p) => [String(p._id), p]));
  const sizeMap = new Map();
  for (const vr of variants) {
    const key = String(vr.productId);
    if (!sizeMap.has(key)) sizeMap.set(key, []);
    sizeMap.get(key).push(vr.size);
  }
  return products.map((p) => cardView(p, teamMap.get(String(p.teamId)), playerMap.get(String(p.playerId)), sortSizes(sizeMap.get(String(p._id)) || [])));
}

// Сортировка размеров в естественном порядке: XS…3XL, 40…56, OS, 6…15
function sortSizes(sizes) {
  return [...sizes].sort((a, b) => ALL_SIZES.indexOf(a) - ALL_SIZES.indexOf(b));
}

function teamView(t) {
  return t ? { id: t._id, name: t.name, city: t.city, slug: t.slug, abbr: t.abbr, colors: t.colors } : null;
}

function playerView(p) {
  return p ? { id: p._id, name: p.name, slug: p.slug, number: p.number, position: p.position } : null;
}

function cardView(p, team, player, sizes) {
  return {
    id: p._id,
    title: p.title,
    category: p.category,
    subcategory: p.subcategory,
    brand: p.brand,
    edition: p.edition,
    kit: p.kit,
    season: p.season,
    isAllStar: p.isAllStar,
    gender: p.gender,
    images: p.images,
    price: p.price,
    oldPrice: p.oldPrice,
    discountPercent: p.discountPercent,
    personalizable: p.personalizable,
    dropOnly: p.dropOnly,
    ratingAverage: p.ratingAverage,
    ratingCount: p.ratingCount,
    soldCount: p.soldCount,
    createdAt: p.createdAt,
    team: teamView(team),
    player: playerView(player),
    sizes,
  };
}

// Поиск с пагинацией
async function searchProducts(query, extraFilter = {}) {
  const filter = { ...(await buildFilter(query)), ...extraFilter };
  const { page, limit, sort, sortKey } = parsePaging(query);
  const [total, products] = await Promise.all([
    Product.countDocuments(filter),
    Product.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  return {
    items: await toCards(products),
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    sort: sortKey,
  };
}

module.exports = { searchProducts, buildFilter, toCards, cardView, teamView, playerView, sortSizes, SORTS };
