// Тесты каталога: фильтры, размер в наличии, сортировка, пагинация, поиск, защита параметров
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, stopServer, Client } = require('./helpers');
const { seedBasic } = require('./fixtures');

const c = new Client();
let data;

test.before(async () => {
  await startServer();
  data = await seedBasic();
});
test.after(stopServer);

const titles = (res) => res.data.items.map((i) => i.title);

test('каталог не показывает скрытые товары и товары релизов', async () => {
  const res = await c.get('/api/products?limit=48');
  assert.equal(res.status, 200);
  assert.equal(res.data.total, 6);
  assert.ok(!titles(res).includes('Скрытый товар'));
  assert.ok(!titles(res).includes('Лимитированный релиз'));
});

test('сортировка по популярности по умолчанию и по цене', async () => {
  assert.equal(titles(await c.get('/api/products'))[0], 'Джерси Jayson Tatum Replica Away');
  const asc = await c.get('/api/products?sort=price_asc');
  const prices = asc.data.items.map((i) => i.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  const desc = await c.get('/api/products?sort=price_desc');
  assert.equal(desc.data.items[0].price, 19990);
  const disc = await c.get('/api/products?sort=discount');
  assert.equal(disc.data.items[0].title, 'Джерси LeBron James Swingman Home');
});

test('фильтр по категории, версии, комплекту', async () => {
  assert.equal((await c.get('/api/products?category=jersey')).data.total, 3);
  assert.equal((await c.get('/api/products?category=jersey,shorts')).data.total, 4);
  assert.deepEqual(titles(await c.get('/api/products?edition=authentic')), ['Джерси Anthony Davis Authentic Home']);
  assert.equal((await c.get('/api/products?kit=home')).data.total, 3);
});

test('фильтр по команде (slug), конференции, игроку и позиции', async () => {
  assert.equal((await c.get('/api/products?team=los-angeles-lakers')).data.total, 4);
  assert.equal((await c.get('/api/products?conference=East')).data.total, 1);
  assert.equal((await c.get('/api/products?player=jayson-tatum')).data.total, 2);
  assert.equal((await c.get('/api/products?position=PF')).data.total, 1);
  assert.equal((await c.get('/api/products?team=no-such-team')).data.total, 0);
  // Команда + конференция другой команды = пусто
  assert.equal((await c.get('/api/products?team=los-angeles-lakers&conference=East')).data.total, 0);
});

test('фильтр по размеру показывает только товары с этим размером в наличии', async () => {
  // M у джерси LeBron закончился — товар не должен попасть в выдачу
  const m = await c.get('/api/products?size=M');
  assert.ok(!titles(m).includes('Джерси LeBron James Swingman Home'));
  assert.ok(titles(m).includes('Шорты Lakers Swingman Home'));
  assert.equal((await c.get('/api/products?size=9.5')).data.total, 0);
  assert.equal((await c.get('/api/products?size=10')).data.total, 1);
  assert.equal((await c.get('/api/products?size=44')).data.total, 1);
});

test('карточка содержит команду, игрока и доступные размеры', async () => {
  const res = await c.get('/api/products?q=LeBron James Swingman');
  const card = res.data.items[0];
  assert.equal(card.team.slug, 'los-angeles-lakers');
  assert.equal(card.player.number, 23);
  assert.deepEqual(card.sizes, ['L', 'XL']);
  assert.equal(card.discountPercent, 17);
});

test('цена, скидка, All-Star, персонализация, бренд, пол', async () => {
  assert.equal((await c.get('/api/products?priceMin=9000&priceMax=19000')).data.total, 2);
  assert.equal((await c.get('/api/products?sale=true')).data.total, 2);
  assert.equal((await c.get('/api/products?allStar=true')).data.total, 1);
  assert.equal((await c.get('/api/products?personalizable=true')).data.total, 2);
  assert.equal((await c.get('/api/products?brand=Jordan')).data.total, 1);
  assert.equal((await c.get('/api/products?gender=unisex')).data.total, 1);
});

test('поиск по названию, команде и игроку', async () => {
  assert.equal((await c.get('/api/products?q=celtics')).data.total, 1);
  assert.equal((await c.get('/api/products?q=tatum')).data.total, 2);
  assert.equal((await c.get('/api/products?q=' + encodeURIComponent('шорты'))).data.total, 1);
  // Спецсимволы регулярных выражений экранируются
  assert.equal((await c.get('/api/products?q=' + encodeURIComponent('.*'))).data.total, 0);
});

test('пагинация', async () => {
  const p1 = await c.get('/api/products?limit=4&page=1');
  const p2 = await c.get('/api/products?limit=4&page=2');
  assert.equal(p1.data.pages, 2);
  assert.equal(p1.data.items.length, 4);
  assert.equal(p2.data.items.length, 2);
  const all = new Set([...titles(p1), ...titles(p2)]);
  assert.equal(all.size, 6);
});

test('некорректные параметры отклоняются (в том числе попытки инъекций)', async () => {
  assert.equal((await c.get('/api/products?sort=hack')).status, 400);
  assert.equal((await c.get('/api/products?category=weapons')).status, 400);
  assert.equal((await c.get('/api/products?priceMin=abc')).status, 400);
  assert.equal((await c.get('/api/products?limit=1000')).status, 400);
  // Повторяющийся параметр превращается в массив — это не строка
  assert.equal((await c.get('/api/products?q=a&q=b')).status, 400);
  // Вложенные операторы не разбираются: ключ «price[$gt]» просто игнорируется
  assert.equal((await c.get('/api/products?price[$gt]=0')).data.total, 6);
  assert.equal((await c.get('/api/products/123')).status, 400);
  assert.equal((await c.get('/api/products/507f1f77bcf86cd799439011')).status, 404);
});

test('карточка товара: варианты, таблица размеров, пояснение версии', async () => {
  const res = await c.get('/api/products/' + data.p.jerseyLal.product._id);
  const p = res.data.product;
  assert.deepEqual(p.variants.map((x) => x.size), ['M', 'L', 'XL']);
  assert.equal(p.variants[0].stock, 0);
  assert.deepEqual(p.sizes, ['L', 'XL']);
  assert.equal(p.sizeChart.rows[0].chest, 100);
  assert.match(p.editionInfo.hint, /нашивные/);
  // Скрытый товар недоступен
  assert.equal((await c.get('/api/products/' + data.p.hidden.product._id)).status, 404);
});

test('подсказки поиска', async () => {
  const res = await c.get('/api/search/suggest?q=lak');
  assert.equal(res.data.teams[0].slug, 'los-angeles-lakers');
  assert.ok(res.data.products.length >= 1);
  const pl = await c.get('/api/search/suggest?q=tatu');
  assert.equal(pl.data.players[0].slug, 'jayson-tatum');
  assert.deepEqual((await c.get('/api/search/suggest?q=a')).data.products, []);
});

test('команды, игроки, справочники, фасеты', async () => {
  const teams = await c.get('/api/teams');
  assert.equal(teams.data.teams.length, 2);
  const team = await c.get('/api/teams/los-angeles-lakers');
  assert.equal(team.data.players.length, 2);
  assert.equal(team.data.productCount, 4);
  const player = await c.get('/api/players/lebron-james');
  assert.equal(player.data.team.slug, 'los-angeles-lakers');
  assert.equal(player.data.productCount, 2);
  assert.equal((await c.get('/api/teams/none')).status, 404);
  const meta = await c.get('/api/meta');
  assert.equal(meta.data.rules.PERSONALIZATION_PRICE, 990);
  const facets = await c.get('/api/facets');
  assert.deepEqual(facets.data.brands, ['Jordan', 'Nike']);
  assert.equal((await c.get('/api/size-charts/jersey')).data.chart.rows.length, 1);
});
