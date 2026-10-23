// Наполнение базы: 30 команд, по 3–4 игрока, 100+ товаров с размерными вариантами, таблицы размеров.
// Пользователи и заказы не затрагиваются.
// Запуск: npm.cmd run seed          — только в пустую базу
//         npm.cmd run seed:reset    — очистить каталог и наполнить заново
const { connectDB, disconnectDB } = require('../config/db');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { Team, Player, Product, Variant, SizeChart, Banner, PromoCode, User, ResaleListing, Drop } = require('../models');
const { saveDemoPhotos } = require('./demo-images');
const { APPAREL_SIZES, AUTHENTIC_SIZES } = require('../config/constants');
const { TEAMS, SIZE_CHARTS, BANNERS, PROMOS } = require('./seed-data');

// Детерминированный генератор случайных чисел: при каждом запуске одинаковый результат
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20252026);
const randInt = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
const chance = (p) => rnd() < p;

const DAY = 24 * 60 * 60 * 1000;
const SIZES = {
  jersey: APPAREL_SIZES.slice(1), // S–3XL
  jerseyFull: APPAREL_SIZES, // XS–3XL
  authentic: AUTHENTIC_SIZES,
  kids: ['XS', 'S', 'M', 'L'],
  shorts: ['S', 'M', 'L', 'XL', 'XXL', '3XL'],
  tshirt: APPAREL_SIZES,
  sneakers: ['7', '7.5', '8', '8.5', '9', '9.5', '10', '10.5', '11', '11.5', '12', '13', '14'],
  hoodie: ['S', 'M', 'L', 'XL', 'XXL'],
  cap: ['OS'],
  socks: ['S', 'M', 'L'],
};

const products = []; // { data, sizes }
function add(data, sizes) {
  products.push({ data, sizes });
}

// Скидка: примерно каждый пятый товар — со старой ценой
function priceWithSale(price, p = 0.2) {
  if (!chance(p)) return { price, oldPrice: null };
  const percent = [10, 15, 20, 25, 30][randInt(0, 4)];
  return { price: Math.round((price * (100 - percent)) / 100 / 10) * 10 - 10, oldPrice: price };
}

const EDITION_TEXT = {
  replica: 'Версия Replica для болельщиков: печатные номера и надписи, свободный крой, лёгкая ткань.',
  swingman: 'Версия Swingman: нашивные номера и надписи, крой ближе к игровому, дышащая сетка.',
  authentic: 'Игровая версия Authentic: прошитые номера, спортивный крой по фигуре, перфорированная ткань как на площадке.',
};
const KIT_TEXT = {
  home: 'Домашний комплект',
  away: 'Гостевой комплект',
  alternate: 'Альтернативный комплект',
  city: 'Комплект City — дизайн, посвящённый городу команды',
  classic: 'Ретро-комплект Classic',
};

function jersey(team, player, edition, kit, extra = {}) {
  const base = { replica: 5990, swingman: 9990, authentic: 21990 }[edition] + (kit === 'city' || kit === 'classic' ? 1000 : 0);
  const sizes = edition === 'authentic' ? SIZES.authentic : edition === 'replica' ? SIZES.jerseyFull : SIZES.jersey;
  const kitName = { home: 'Home', away: 'Away', alternate: 'Alternate', city: 'City Edition', classic: 'Classic Edition' }[kit];
  add(
    {
      title: `Джерси ${player.name} #${player.number} ${team.name} ${edition[0].toUpperCase() + edition.slice(1)} ${kitName}`,
      description: `${KIT_TEXT[kit]} ${team.city} ${team.name}, имя и номер ${player.name} (#${player.number}). ${EDITION_TEXT[edition]}`,
      category: 'jersey',
      subcategory: 'club',
      brand: 'Nike',
      teamId: team._id,
      playerId: player._id,
      edition,
      kit,
      gender: 'men',
      material: edition === 'replica' ? '100% переработанный полиэстер' : '100% полиэстер, технология отвода влаги',
      personalizable: true,
      ...priceWithSale(base),
      ...extra,
    },
    extra.gender === 'kids' ? SIZES.kids : sizes
  );
}

async function seed() {
  const reset = process.argv.includes('--reset');
  await connectDB();

  if ((await Team.estimatedDocumentCount()) > 0 && !reset) {
    console.log('Каталог уже заполнен. Чтобы очистить его и наполнить заново: npm.cmd run seed:reset');
    return;
  }
  if (reset) {
    await Promise.all([Team.deleteMany({}), Player.deleteMany({}), Product.deleteMany({}), Variant.deleteMany({}), SizeChart.deleteMany({}), Banner.deleteMany({})]);
    console.log('Каталог очищен.');
  }

  // ---------- Команды и игроки ----------
  const teams = [];
  for (const [city, name, slug, abbr, conference, division, primary, secondary, roster] of TEAMS) {
    const team = await Team.create({ city, name, slug, abbr, conference, division, colors: { primary, secondary } });
    team.roster = [];
    for (const [pname, pslug, number, position] of roster) {
      team.roster.push(await Player.create({ name: pname, slug: pslug, teamId: team._id, number, position }));
    }
    teams.push(team);
  }
  const bySlug = (s) => teams.find((t) => t.slug === s);
  const player = (slug) => {
    for (const t of teams) {
      const p = t.roster.find((x) => x.slug === slug);
      if (p) return { team: t, player: p };
    }
    throw new Error('Нет игрока ' + slug);
  };

  // ---------- Джерси ----------
  // Swingman Home лидера каждой команды
  for (const t of teams) jersey(t, t.roster[0], 'swingman', 'home');
  // Replica Away второго игрока у половины команд
  teams.filter((_, i) => i % 2 === 0).forEach((t) => jersey(t, t.roster[1], 'replica', 'away'));
  // Authentic — игровые версии звёзд
  ['lebron-james', 'stephen-curry', 'nikola-jokic', 'shai-gilgeous-alexander', 'giannis-antetokounmpo', 'victor-wembanyama',
    'luka-doncic', 'jayson-tatum', 'anthony-edwards', 'jalen-brunson'].forEach((s) => {
    const { team, player: pl } = player(s);
    jersey(team, pl, 'authentic', 'home');
  });
  // City Edition
  ['austin-reaves', 'jaylen-brown', 'jamal-murray', 'tyler-herro', 'franz-wagner', 'kevin-durant'].forEach((s) => {
    const { team, player: pl } = player(s);
    jersey(team, pl, 'swingman', 'city');
  });
  // Classic Edition (ретро-дизайн)
  ['stephen-curry', 'kyrie-irving', 'devin-booker', 'ja-morant', 'trae-young'].forEach((s) => {
    const { team, player: pl } = player(s);
    jersey(team, pl, 'swingman', 'classic');
  });
  // Alternate
  ['donovan-mitchell', 'lamelo-ball', 'zion-williamson'].forEach((s) => {
    const { team, player: pl } = player(s);
    jersey(team, pl, 'swingman', 'alternate');
  });
  // Детские Replica
  ['victor-wembanyama', 'stephen-curry', 'lebron-james'].forEach((s) => {
    const { team, player: pl } = player(s);
    jersey(team, pl, 'replica', 'home', { gender: 'kids', price: 4490, oldPrice: null });
  });

  // ---------- All-Star 2026 ----------
  [['shai-gilgeous-alexander', 'West'], ['nikola-jokic', 'West'], ['anthony-edwards', 'West'],
    ['giannis-antetokounmpo', 'East'], ['jalen-brunson', 'East'], ['donovan-mitchell', 'East']].forEach(([s, conf]) => {
    const { team, player: pl } = player(s);
    add(
      {
        title: `Джерси All-Star 2026 ${pl.name} #${pl.number} (${conf === 'East' ? 'Восток' : 'Запад'}) Swingman`,
        description: `Джерси Матча всех звёзд сезона 2025-26 с именем и номером ${pl.name}. Версия Swingman с нашивными номерами.`,
        category: 'allstar',
        brand: 'Jordan',
        teamId: team._id,
        playerId: pl._id,
        edition: 'swingman',
        kit: null,
        isAllStar: true,
        gender: 'men',
        material: '100% полиэстер',
        personalizable: false,
        ...priceWithSale(11990, 0.15),
      },
      SIZES.jersey
    );
  });

  // ---------- Шорты (для «Собери комплект» — те же команды и комплекты, что у джерси) ----------
  teams.forEach((t) => {
    add(
      {
        title: `Шорты ${t.name} Swingman Home`,
        description: `Баскетбольные шорты домашнего комплекта ${t.city} ${t.name}. Сетчатые боковые вставки, эластичный пояс со шнурком.`,
        category: 'shorts',
        brand: 'Nike',
        teamId: t._id,
        edition: 'swingman',
        kit: 'home',
        material: '100% полиэстер',
        ...priceWithSale(6990),
      },
      SIZES.shorts
    );
  });
  ['los-angeles-lakers', 'boston-celtics', 'denver-nuggets', 'miami-heat'].forEach((s) => {
    const t = bySlug(s);
    add(
      {
        title: `Шорты ${t.name} Swingman City Edition`,
        description: `Шорты комплекта City Edition ${t.city} ${t.name} сезона 2025-26.`,
        category: 'shorts',
        brand: 'Nike',
        teamId: t._id,
        edition: 'swingman',
        kit: 'city',
        material: '100% полиэстер',
        ...priceWithSale(7490),
      },
      SIZES.shorts
    );
  });

  // ---------- Футболки ----------
  ['lebron-james', 'stephen-curry', 'nikola-jokic', 'victor-wembanyama', 'luka-doncic', 'anthony-edwards', 'jayson-tatum', 'cooper-flagg'].forEach((s) => {
    const { team, player: pl } = player(s);
    add(
      {
        title: `Футболка ${pl.name} #${pl.number} Name & Number`,
        description: `Хлопковая футболка с именем и номером ${pl.name} на спине, ${team.city} ${team.name}.`,
        category: 'tshirt',
        subcategory: 'player',
        brand: 'Nike',
        teamId: team._id,
        playerId: pl._id,
        gender: chance(0.25) ? 'women' : 'men',
        material: '100% хлопок',
        ...priceWithSale(3490),
      },
      SIZES.tshirt
    );
  });
  ['oklahoma-city-thunder', 'new-york-knicks', 'golden-state-warriors'].forEach((s) => {
    const t = bySlug(s);
    add(
      {
        title: `Тренировочная футболка ${t.name} Practice`,
        description: `Лёгкая тренировочная футболка ${t.city} ${t.name} из быстросохнущей ткани.`,
        category: 'tshirt',
        subcategory: 'training',
        brand: 'Nike',
        teamId: t._id,
        gender: 'unisex',
        material: '100% полиэстер',
        ...priceWithSale(3990),
      },
      SIZES.tshirt
    );
  });
  ['los-angeles-lakers', 'boston-celtics', 'chicago-bulls', 'san-antonio-spurs'].forEach((s) => {
    const t = bySlug(s);
    add(
      {
        title: `Шутинг-футболка ${t.name} Pregame`,
        description: `Футболка для разминки перед матчем (шутинг-футболка) ${t.city} ${t.name}: свободный крой, длинный рукав-реглан.`,
        category: 'tshirt',
        subcategory: 'shooting',
        brand: 'Nike',
        teamId: t._id,
        gender: 'unisex',
        material: '100% полиэстер',
        ...priceWithSale(4990),
      },
      SIZES.tshirt
    );
  });

  // ---------- Кроссовки ----------
  const shoes = [
    ['Nike LeBron XXIII', 'Nike', 'lebron-james', 'game', 18990],
    ['Nike KD 18', 'Nike', 'kevin-durant', 'game', 16990],
    ['Nike Giannis Freak 7', 'Nike', 'giannis-antetokounmpo', 'game', 11990],
    ['Nike Ja 3', 'Nike', 'ja-morant', 'game', 12990],
    ['Jordan Luka 4', 'Jordan', 'luka-doncic', 'game', 14990],
    ['Jordan Tatum 4', 'Jordan', 'jayson-tatum', 'game', 13990],
    ['Curry 13', 'Curry Brand', 'stephen-curry', 'game', 16490],
    ['Adidas AE 2', 'Adidas', 'anthony-edwards', 'game', 13490],
    ['Puma MB.05', 'Puma', 'lamelo-ball', 'game', 13990],
    ['Nike Book 2', 'Nike', 'devin-booker', 'game', 14490],
    ['Air Jordan 1 Retro High OG', 'Jordan', null, 'lifestyle', 19990],
    ['Nike Air Force 1 \'07', 'Nike', null, 'lifestyle', 11990],
    ['Converse Weapon', 'Converse', null, 'lifestyle', 9990],
  ];
  for (const [title, brand, slug, sub, price] of shoes) {
    const ref = slug ? player(slug) : null;
    add(
      {
        title: `Кроссовки ${title}`,
        description: sub === 'game'
          ? `Игровые баскетбольные кроссовки${ref ? ` именной линейки ${ref.player.name}` : ''}: амортизация, фиксация пятки, сцепление на паркете.`
          : 'Лайфстайл-кроссовки с баскетбольными корнями для повседневной носки.',
        category: 'sneakers',
        subcategory: sub,
        brand,
        teamId: ref ? ref.team._id : null,
        playerId: ref ? ref.player._id : null,
        gender: 'unisex',
        material: sub === 'game' ? 'Текстиль, синтетика, резиновая подошва' : 'Натуральная кожа, резиновая подошва',
        ...priceWithSale(price, 0.25),
      },
      SIZES.sneakers
    );
  }

  // ---------- Клубная одежда ----------
  ['los-angeles-lakers', 'boston-celtics', 'golden-state-warriors', 'new-york-knicks', 'chicago-bulls'].forEach((s) => {
    const t = bySlug(s);
    add(
      {
        title: `Худи ${t.name} Club Fleece`,
        description: `Тёплое худи с капюшоном и карманом-кенгуру, надпись ${t.city} ${t.name}.`,
        category: 'apparel',
        subcategory: 'hoodie',
        brand: 'Nike',
        teamId: t._id,
        gender: 'unisex',
        material: '80% хлопок, 20% полиэстер',
        ...priceWithSale(7990),
      },
      SIZES.hoodie
    );
  });
  ['los-angeles-lakers', 'oklahoma-city-thunder', 'miami-heat'].forEach((s) => {
    const t = bySlug(s);
    add(
      {
        title: `Куртка ${t.name} Showtime`,
        description: `Разминочная куртка на кнопках в цветах ${t.city} ${t.name}.`,
        category: 'apparel',
        subcategory: 'jacket',
        brand: 'Nike',
        teamId: t._id,
        gender: 'men',
        material: '100% полиэстер, сетчатая подкладка',
        ...priceWithSale(12990),
      },
      SIZES.hoodie
    );
  });
  ['los-angeles-lakers', 'chicago-bulls', 'boston-celtics', 'golden-state-warriors', 'dallas-mavericks', 'toronto-raptors'].forEach((s) => {
    const t = bySlug(s);
    add(
      {
        title: `Кепка ${t.name} 9FIFTY`,
        description: `Кепка с прямым козырьком и регулируемой застёжкой, надпись ${t.name}.`,
        category: 'apparel',
        subcategory: 'cap',
        brand: 'New Era',
        teamId: t._id,
        gender: 'unisex',
        material: '85% акрил, 15% шерсть',
        ...priceWithSale(3490),
      },
      SIZES.cap
    );
  });
  ['denver-nuggets', 'phoenix-suns', 'milwaukee-bucks'].forEach((s) => {
    const t = bySlug(s);
    add(
      {
        title: `Носки ${t.name} Elite Crew`,
        description: `Баскетбольные носки с уплотнённой стопой, цвета ${t.city} ${t.name}.`,
        category: 'apparel',
        subcategory: 'socks',
        brand: 'Nike',
        teamId: t._id,
        gender: 'unisex',
        material: '62% полиэстер, 35% хлопок, 3% эластан',
        ...priceWithSale(1490, 0.1),
      },
      SIZES.socks
    );
  });

  // ---------- Товары релизов (купить можно только через розыгрыш) ----------
  {
    const { team, player: pl } = player('lebron-james');
    add(
      {
        title: 'Кроссовки Nike LeBron XXIII «Purple Reign» — лимитированный релиз',
        description: 'Лимитированная расцветка в цветах команды. Тираж ограничен, покупка — только для победителей розыгрыша.',
        category: 'sneakers', subcategory: 'game', brand: 'Nike', teamId: team._id, playerId: pl._id,
        gender: 'unisex', material: 'Текстиль, синтетика', price: 21990, dropOnly: true,
      },
      ['8', '9', '10', '11', '12']
    );
  }
  {
    const { team, player: pl } = player('victor-wembanyama');
    add(
      {
        title: 'Джерси Victor Wembanyama #1 Authentic City Edition — лимитированный тираж',
        description: 'Игровая версия Authentic комплекта City Edition. Пронумерованный тираж, покупка — только для победителей розыгрыша.',
        category: 'jersey', subcategory: 'club', brand: 'Nike', teamId: team._id, playerId: pl._id,
        edition: 'authentic', kit: 'city', gender: 'men', material: '100% полиэстер', price: 26990, personalizable: false, dropOnly: true,
      },
      AUTHENTIC_SIZES
    );
  }

  // ---------- Запись товаров и вариантов ----------
  let variantCount = 0;
  for (let i = 0; i < products.length; i += 1) {
    const { data, sizes } = products[i];
    const product = new Product({
      ...data,
      season: data.season || '2025-26',
      soldCount: randInt(0, data.edition === 'authentic' ? 60 : 250),
    });
    // Разные даты появления — для сортировки «новинки»
    const created = new Date(Date.now() - randInt(0, 150) * DAY - randInt(0, 86400) * 1000);
    product.createdAt = created;
    product.updatedAt = created;
    await product.save({ timestamps: false });

    const team = teams.find((t) => String(t._id) === String(product.teamId));
    const prefix = team ? team.abbr : 'HM';
    const docs = sizes.map((size) => {
      // Иногда размер заканчивается — чтобы были зачёркнутые размеры
      const stock = data.dropOnly ? randInt(2, 4) : chance(0.12) ? 0 : randInt(1, 15);
      return { productId: product._id, size, stock, sku: `${prefix}-${String(i + 1).padStart(4, '0')}-${size.replace('.', '_')}` };
    });
    await Variant.insertMany(docs);
    variantCount += docs.length;
  }

  // ---------- Таблицы размеров ----------
  await SizeChart.insertMany(SIZE_CHARTS);

  // ---------- Баннеры ----------
  await Banner.insertMany(BANNERS);

  // ---------- Промокоды (создаются, если их ещё нет) ----------
  for (const { teamSlug, ...promo } of PROMOS) {
    const teamId = teamSlug ? bySlug(teamSlug)._id : null;
    await PromoCode.updateOne({ code: promo.code }, { $set: { ...promo, teamId }, $setOnInsert: { usedBy: [] } }, { upsert: true });
  }

  // ---------- Релизы: один открыт, второй скоро ----------
  await Drop.deleteMany({});
  const HOUR = 60 * 60 * 1000;
  const now = Date.now();
  const dropProducts = await Product.find({ dropOnly: true }).sort({ title: 1 }).lean();
  const sneakersDrop = dropProducts.find((p) => p.category === 'sneakers');
  const jerseyDrop = dropProducts.find((p) => p.category === 'jersey');
  await Drop.create({
    productId: sneakersDrop._id, title: 'LeBron XXIII «Purple Reign»',
    description: 'Лимитированная расцветка. 5 победителей получат право купить пару по обычной цене.',
    startsAt: new Date(now - HOUR), endsAt: new Date(now + 2 * 24 * HOUR), drawAt: new Date(now + 2 * 24 * HOUR + HOUR),
    winnersCount: 5, status: 'open',
  });
  await Drop.create({
    productId: jerseyDrop._id, title: 'Wembanyama City Edition Authentic',
    description: 'Пронумерованный тираж игровой версии. Приём заявок начнётся через сутки.',
    startsAt: new Date(now + 24 * HOUR), endsAt: new Date(now + 4 * 24 * HOUR), drawAt: new Date(now + 4 * 24 * HOUR + 2 * HOUR),
    winnersCount: 3, status: 'upcoming',
  });

  // ---------- Демонстрационные объявления перепродажи ----------
  const listingsCount = await seedResale(bySlug, player);

  const playersCount = await Player.countDocuments();
  console.log(`Готово: команд ${teams.length}, игроков ${playersCount}, товаров ${products.length}, вариантов размеров ${variantCount}, таблиц размеров ${SIZE_CHARTS.length}, баннеров ${BANNERS.length}, промокодов ${PROMOS.length}, объявлений перепродажи ${listingsCount}, релизов 2.`);
}

// Демо-продавец и его объявления: одобренные, проданные (для истории цен) и ожидающие проверки
async function seedResale(bySlug, player) {
  const email = 'seller@hoopmarket.local';
  let seller = await User.findOne({ email });
  if (!seller) {
    seller = await User.create({ email, name: 'Коллекционер', password: await bcrypt.hash('Demo12345', 10), role: 'user' });
  }
  // Старые демо-объявления и их фото удаляются
  const old = await ResaleListing.find({ sellerId: seller._id }).lean();
  for (const l of old) for (const img of l.images) fs.rmSync(path.join(__dirname, '..', '..', img), { force: true });
  await ResaleListing.deleteMany({ sellerId: seller._id });

  const findProduct = (title) => Product.findOne({ title }).lean();
  const items = [
    { ref: 'stephen-curry', title: 'Джерси Stephen Curry #30 Warriors Swingman Home', size: 'L', condition: 'like_new', price: 8900, sold: [9500, 9200, 8700] },
    { ref: 'lebron-james', title: 'Джерси LeBron James #23 Lakers Swingman Home', size: 'XL', condition: 'new_tags', price: 11500, sold: [10500, 11200, 12000, 11800] },
    { ref: 'victor-wembanyama', title: 'Джерси Victor Wembanyama #1 Spurs Swingman Home', size: 'M', condition: 'new_no_tags', price: 10200, sold: [9800, 10900] },
    { ref: 'nikola-jokic', title: 'Джерси Nikola Jokic #15 Nuggets Authentic Home', size: '48', condition: 'used', price: 15500, sold: [17000, 16000] },
    { ref: 'jayson-tatum', custom: 'Игровая джерси Jayson Tatum, предсезонный матч', category: 'jersey', size: '52', condition: 'game_worn', price: 185000,
      proof: 'Носилась в предсезонном матче, есть сертификат подлинности клуба с голограммой и номером, фото сертификата — в объявлении.' },
    { ref: 'kevin-durant', custom: 'Кроссовки KD, ранняя модель, коллекционные', category: 'sneakers', size: '12', condition: 'used', price: 24000 },
    { ref: 'giannis-antetokounmpo', custom: 'Шутинг-футболка Bucks, выдавалась игрокам', category: 'tshirt', size: 'XL', condition: 'like_new', price: 7900 },
    { ref: 'luka-doncic', title: 'Джерси Luka Doncic #77 Lakers Authentic Home', size: '44', condition: 'new_tags', price: 24500, sold: [23500] },
  ];
  let count = 0;
  const DAY = 24 * 60 * 60 * 1000;
  for (const [index, it] of items.entries()) {
    const { team, player: pl } = player(it.ref);
    const product = it.title ? await findProduct(it.title) : null;
    const base = {
      sellerId: seller._id,
      productId: product ? product._id : null,
      title: product ? product.title : it.custom,
      category: product ? product.category : it.category,
      teamId: team._id,
      playerId: pl._id,
      size: it.size,
      condition: it.condition,
      gameWornProof: it.proof || '',
      description: 'Демонстрационное объявление учебного проекта.',
    };
    // Проданные ранее экземпляры той же модели — для графика истории цен
    for (const [k, price] of (it.sold || []).entries()) {
      const soldAt = new Date(Date.now() - (60 - k * 12) * DAY);
      await ResaleListing.create({
        ...base, price, fee: Math.round(price * 0.08), images: saveDemoPhotos(team.colors.primary, team.colors.secondary),
        authStatus: 'approved', status: 'sold', soldAt, createdAt: new Date(soldAt.getTime() - 5 * DAY),
      });
      count += 1;
    }
    // Последние два — ждут проверки администратором
    const pending = index >= items.length - 2;
    await ResaleListing.create({
      ...base, price: it.price, fee: Math.round(it.price * 0.08), images: saveDemoPhotos(team.colors.primary, team.colors.secondary),
      authStatus: pending ? 'pending' : 'approved', status: pending ? 'moderation' : 'active', authCheckedAt: pending ? null : new Date(),
    });
    count += 1;
  }
  return count;
}

seed()
  .catch((err) => {
    console.error('Ошибка наполнения:', err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB().catch(() => {}));
