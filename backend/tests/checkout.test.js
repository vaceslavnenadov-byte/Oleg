// Тесты оформления заказа: оплата, остатки, баллы, промокод, откат, гонка за последний размер
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startServer, stopServer, newUser } = require('./helpers');
const { seedBasic, makeProduct } = require('./fixtures');

let data;
const ADDRESS = { city: 'Москва', street: 'ул. Баскетбольная, д. 23', zip: '123456', recipient: 'Иван Петров', phone: '+7 900 123-45-67' };
const Variant = () => mongoose.model('Variant');
const User = () => mongoose.model('User');
const Transaction = () => mongoose.model('Transaction');
const vid = (prod, size) => String(prod.variants.find((v) => v.size === size)._id);
const stockOf = async (id) => (await Variant().findById(id)).stock;

test.before(async () => {
  await startServer();
  data = await seedBasic();
});
test.after(stopServer);

test('успешный заказ: деньги, остатки, баллы, журнал операций, очистка корзины', async () => {
  const c = await newUser({ balance: 50000 });
  const jersey = vid(data.p.jerseyLal, 'XL'); // остаток 1
  const shorts = vid(data.p.shortsLal, 'L'); // остаток 4
  await c.post('/api/cart/items', { variantId: jersey, quantity: 1 });
  await c.post('/api/cart/items', { variantId: shorts, quantity: 1 });

  const res = await c.post('/api/orders', { address: ADDRESS });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  const order = res.data.order;
  // 9990 + 4990 − 499 (комплект) = 14481, доставка бесплатна
  assert.equal(order.total, 14481);
  assert.equal(order.kitDiscount, 499);
  assert.equal(order.deliveryCost, 0);
  assert.equal(order.status, 'paid');
  assert.match(order.number, /^HM-\d{6}$/);
  assert.equal(order.bonusEarned, Math.floor(14481 * 0.03));

  const user = await User().findById(c.id);
  assert.equal(user.balance, 50000 - 14481);
  assert.equal(user.bonusPoints, order.bonusEarned);
  assert.equal(await stockOf(jersey), 0);
  assert.equal(await stockOf(shorts), 3);
  const tx = await Transaction().find({ userId: c.id }).lean();
  assert.deepEqual(tx.map((t) => t.type).sort(), ['bonus_earn', 'purchase']);
  assert.equal((await c.get('/api/cart/count')).data.count, 0);
  // Заказ виден в списке и по id
  assert.equal((await c.get('/api/orders')).data.total, 1);
  assert.equal((await c.get('/api/orders/' + order.id)).data.order.number, order.number);
});

test('чужой заказ недоступен', async () => {
  const owner = await newUser({ balance: 20000 });
  await owner.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'L') });
  const { data: d } = await owner.post('/api/orders', { address: ADDRESS });
  const other = await newUser();
  assert.equal((await other.get('/api/orders/' + d.order.id)).status, 404);
  assert.equal((await other.post('/api/orders/' + d.order.id + '/cancel', {})).status, 404);
});

test('недостаточно денег — заказ не создаётся, остатки возвращаются', async () => {
  const c = await newUser({ balance: 100 });
  const id = vid(data.p.shortsLal, 'M');
  const before = await stockOf(id);
  await c.post('/api/cart/items', { variantId: id, quantity: 2 });
  const res = await c.post('/api/orders', { address: ADDRESS });
  assert.equal(res.status, 402);
  assert.equal(await stockOf(id), before);
  assert.equal((await User().findById(c.id)).balance, 100);
  assert.equal((await c.get('/api/orders')).data.total, 0);
  // Корзина сохранилась и не заблокирована
  assert.equal((await c.get('/api/cart/count')).data.count, 2);
});

test('если один из размеров закончился, ничего не списывается (всё или ничего)', async () => {
  const c = await newUser({ balance: 100000 });
  const a = vid(data.p.jerseyBos, 'S');
  const b = vid(data.p.jerseyBos, 'M');
  await c.post('/api/cart/items', { variantId: a, quantity: 1 });
  await c.post('/api/cart/items', { variantId: b, quantity: 1 });
  const stockA = await stockOf(a);
  // Пока покупатель думал, размер M раскупили
  await Variant().updateOne({ _id: b }, { $set: { stock: 0 } });
  const res = await c.post('/api/orders', { address: ADDRESS });
  assert.equal(res.status, 409);
  assert.equal(await stockOf(a), stockA);
  assert.equal((await User().findById(c.id)).balance, 100000);
  await Variant().updateOne({ _id: b }, { $set: { stock: 2 } });
});

test('гонка за последний размер: из двух одновременных покупок проходит одна', async () => {
  const { variants } = await makeProduct({ title: 'Последний экземпляр', category: 'jersey', price: 7000 }, { L: 1 });
  const id = String(variants[0]._id);
  const buyers = await Promise.all([newUser({ balance: 50000 }), newUser({ balance: 50000 }), newUser({ balance: 50000 })]);
  for (const b of buyers) assert.equal((await b.post('/api/cart/items', { variantId: id })).status, 201);
  const results = await Promise.all(buyers.map((b) => b.post('/api/orders', { address: ADDRESS })));
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409, 409]);
  assert.equal(await stockOf(id), 0);
  // Деньги списаны только у победителя
  const balances = await Promise.all(buyers.map(async (b) => (await User().findById(b.id)).balance));
  assert.equal(balances.filter((x) => x === 50000).length, 2);
  assert.equal(balances.filter((x) => x === 50000 - 7000).length, 1);
});

test('двойная отправка одной корзины создаёт один заказ', async () => {
  const c = await newUser({ balance: 50000 });
  await c.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'M'), quantity: 1 });
  const results = await Promise.all([c.post('/api/orders', { address: ADDRESS }), c.post('/api/orders', { address: ADDRESS })]);
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal((await c.get('/api/orders')).data.total, 1);
  assert.equal((await User().findById(c.id)).balance, 50000 - 4990 - 390);
});

test('баллы: списание не больше 30% суммы товаров', async () => {
  const c = await newUser({ balance: 50000, bonusPoints: 10000 });
  await c.post('/api/cart/items', { variantId: vid(data.p.jerseyAuth, '44') }); // 19990
  const preview = await c.post('/api/orders/preview', { bonus: 10000 });
  assert.equal(preview.data.summary.bonusMax, 5997);
  assert.equal(preview.data.summary.bonusUsed, 5997);
  const res = await c.post('/api/orders', { address: ADDRESS, bonus: 10000 });
  assert.equal(res.status, 201);
  assert.equal(res.data.order.bonusUsed, 5997);
  assert.equal(res.data.order.total, 19990 - 5997);
  const user = await User().findById(c.id);
  assert.equal(user.bonusPoints, 10000 - 5997 + res.data.order.bonusEarned);
});

test('промокод: процент на команду, одно использование на пользователя', async () => {
  const PromoCode = mongoose.model('PromoCode');
  await PromoCode.create({ code: 'LAKERS10', type: 'percent', amount: 10, teamId: data.teams.lakers._id, maxUses: 5 });
  const c = await newUser({ balance: 50000 });
  await c.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'M') }); // Lakers, 4990
  await c.post('/api/cart/items', { variantId: vid(data.p.jerseyBos, 'S') }); // Celtics, 5990
  const preview = await c.post('/api/orders/preview', { promoCode: 'lakers10' });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.summary.promoDiscount, 499); // только на товар Lakers
  const res = await c.post('/api/orders', { address: ADDRESS, promoCode: 'LAKERS10' });
  assert.equal(res.status, 201);
  assert.equal(res.data.order.promoDiscount, 499);
  await c.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'M') });
  const again = await c.post('/api/orders/preview', { promoCode: 'LAKERS10' });
  assert.equal(again.status, 400);
  assert.match(again.data.error, /уже использовали/);
  assert.equal((await c.post('/api/orders/preview', { promoCode: 'NOPE' })).status, 400);
});

test('проверка адреса и пустой корзины', async () => {
  const c = await newUser({ balance: 50000 });
  assert.equal((await c.post('/api/orders', { address: ADDRESS })).status, 400);
  await c.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'M') });
  assert.equal((await c.post('/api/orders', { address: { ...ADDRESS, zip: '12' } })).status, 400);
  assert.equal((await c.post('/api/orders', { address: { ...ADDRESS, city: { $ne: 1 } } })).status, 400);
  assert.equal((await c.post('/api/orders', {})).status, 400);
});
