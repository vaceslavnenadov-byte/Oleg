// Данные главной страницы одним запросом
const express = require('express');
const { Product, Banner, User } = require('../models');
const { optionalToken } = require('../middleware/auth');
const { toCards } = require('../services/catalog');

const router = express.Router();
const BASE = { isActive: true, dropOnly: false };

// Секции главной, которые зависят от других разделов, подключаются через этот список
// (релизы и перепродажа добавляют сюда свои функции)
const extraSections = [];
router.addSection = (fn) => extraSections.push(fn);

async function section(filter, sort, limit = 8) {
  const products = await Product.find({ ...BASE, ...filter }).sort(sort).limit(limit).lean();
  return toCards(products);
}

// GET /api/home
router.get('/', optionalToken, async (req, res) => {
  const [banners, allStar, newSeason, authentic, popular] = await Promise.all([
    Banner.find({ isActive: true }).sort({ order: 1, createdAt: -1 }).limit(6).lean(),
    section({ isAllStar: true }, { soldCount: -1 }),
    section({ season: '2025-26' }, { createdAt: -1 }),
    section({ edition: 'authentic' }, { soldCount: -1 }),
    section({}, { soldCount: -1 }),
  ]);

  // «Для вас»: товары избранных команд и игроков
  let forYou = [];
  if (req.user) {
    const user = await User.findById(req.user._id).select('favoriteTeams favoritePlayers').lean();
    const or = [];
    if (user.favoriteTeams.length) or.push({ teamId: { $in: user.favoriteTeams } });
    if (user.favoritePlayers.length) or.push({ playerId: { $in: user.favoritePlayers } });
    if (or.length) forYou = await section({ $or: or }, { soldCount: -1 }, 12);
  }

  const data = {
    banners: banners.map((b) => ({
      id: b._id,
      title: b.title,
      subtitle: b.subtitle,
      link: b.link,
      buttonText: b.buttonText,
      image: b.image,
      color: b.color,
    })),
    allStar,
    newSeason,
    authentic,
    popular,
    forYou,
  };
  for (const fn of extraSections) Object.assign(data, await fn(req));
  res.json(data);
});

// «Ближайшие релизы»: открытые и предстоящие розыгрыши
router.addSection(async () => {
  const { Drop } = require('../models');
  const list = await Drop.find({ status: { $ne: 'drawn' } }).sort({ startsAt: 1 }).limit(2).lean();
  if (!list.length) return { drops: [] };
  const products = await Product.find({ _id: { $in: list.map((d) => d.productId) } }).lean();
  const cards = await toCards(products);
  const { phase } = require('../services/drops');
  return {
    drops: list.map((d) => ({
      id: d._id,
      title: d.title,
      product: cards.find((c) => String(c.id) === String(d.productId)) || null,
      startsAt: d.startsAt,
      endsAt: d.endsAt,
      drawAt: d.drawAt,
      winnersCount: d.winnersCount,
      entriesCount: d.entries.length,
      phase: phase(d),
    })),
  };
});

// «Популярное на перепродаже»: свежие одобренные объявления
router.addSection(async () => {
  const { ResaleListing } = require('../models');
  const { listingViews } = require('../services/resale');
  const list = await ResaleListing.find({ status: 'active', authStatus: 'approved' }).sort({ createdAt: -1 }).limit(8).lean();
  return { resale: await listingViews(list) };
});

module.exports = router;
