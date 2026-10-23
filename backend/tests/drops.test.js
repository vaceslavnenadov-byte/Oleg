// Тесты релизов: приём заявок, одна заявка, розыгрыш, резерв остатка, покупка победителем, истечение права
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startServer, stopServer, newUser } = require('./helpers');
const { seedBasic, makeProduct } = require('./fixtures');
const drops = require('../services/drops');

let data;
let admin;
const HOUR = 3600 * 1000;
const ADDRESS = { city: 'Омск', street: 'ул. Мира, 5', zip: '644000', recipient: 'Анна', phone: '+7 913 000-00-00' };
const Drop = () => mongoose.model('Drop');
const Variant = () => mongoose.model('Variant');

test.before(async () => {
  await startServer();
  data = await seedBasic();
  admin = await newUser({ role: 'admin' });
});
test.after(stopServer);

async function makeDrop({ stock = { 10: 2 }, winnersCount = 2, startsIn = -HOUR, endsIn = HOUR } = {}) {
  const { product, variants } = await makeProduct({ title: 'Релиз ' + Math.random(), category: 'sneakers', price: 20000, dropOnly: true }, stock);
  const now = Date.now();
  const drop = await Drop().create({
    productId: product._id,
    title: 'Тестовый релиз',
    startsAt: new Date(now + startsIn),
    endsAt: new Date(now + endsIn),
    drawAt: new Date(now + endsIn + 1000),
    winnersCount,
    status: startsIn <= 0 ? 'open' : 'upcoming',
  });
  return { drop, product, variants };
}

test('криптостойкое перемешивание возвращает перестановку', () => {
  const src = Array.from({ length: 50 }, (_, i) => i);
  const out = drops.secureShuffle(src);
  assert.deepEqual([...out].sort((a, b) => a - b), src);
});

test('заявки: до начала — нельзя, одна заявка на пользователя, размер этого товара', async () => {
  const upcoming = await makeDrop({ startsIn: HOUR, endsIn: 2 * HOUR });
  const u = await newUser();
  const vid = String(upcoming.variants[0]._id);
  assert.equal((await u.post(`/api/drops/${upcoming.drop._id}/enter`, { variantId: vid })).status, 400);

  const { drop, variants } = await makeDrop();
  const other = String(data.p.jerseyLal.variants[0]._id);
  assert.equal((await u.post(`/api/drops/${drop._id}/enter`, { variantId: other })).status, 400);
  // Две одновременные заявки одного пользователя — проходит одна
  const results = await Promise.all([1, 2, 3].map(() => u.post(`/api/drops/${drop._id}/enter`, { variantId: String(variants[0]._id) })));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  const fresh = await Drop().findById(drop._id);
  assert.equal(fresh.entries.length, 1);
  const list = await u.get('/api/drops');
  const mine = list.data.items.find((d) => String(d.id) === String(drop._id));
  assert.equal(mine.myEntry.size, '10');
  assert.equal(mine.phase, 'open');
});

test('розыгрыш: число победителей, резерв остатка, повторный розыгрыш невозможен', async () => {
  const { drop, variants } = await makeDrop({ stock: { 10: 5 }, winnersCount: 2 });
  const users = await Promise.all(Array.from({ length: 6 }, () => newUser()));
  for (const u of users) assert.equal((await u.post(`/api/drops/${drop._id}/enter`, { variantId: String(variants[0]._id) })).status, 201);
  const result = await drops.draw(drop._id);
  assert.equal(result.winners.length, 2);
  assert.equal(new Set(result.winners.map((w) => String(w.userId))).size, 2);
  assert.equal((await Variant().findById(variants[0]._id)).stock, 3);
  assert.equal(await drops.draw(drop._id), null);
  assert.equal((await Variant().findById(variants[0]._id)).stock, 3);
  // Приём заявок после розыгрыша закрыт
  assert.equal((await (await newUser()).post(`/api/drops/${drop._id}/enter`, { variantId: String(variants[0]._id) })).status, 400);
});

test('если размер закончился, победителей не больше, чем есть товара', async () => {
  const { drop, variants } = await makeDrop({ stock: { 9: 1, 11: 0 }, winnersCount: 3 });
  const a = await newUser();
  const b = await newUser();
  const c = await newUser();
  await a.post(`/api/drops/${drop._id}/enter`, { variantId: String(variants[0]._id) });
  await b.post(`/api/drops/${drop._id}/enter`, { variantId: String(variants[0]._id) });
  await c.post(`/api/drops/${drop._id}/enter`, { variantId: String(variants[1]._id) });
  const result = await drops.draw(drop._id);
  assert.equal(result.winners.length, 1);
  assert.equal(result.winners[0].size, '9');
});

test('победитель покупает по обычной цене одну штуку; проигравший — не может', async () => {
  const { drop, variants } = await makeDrop({ stock: { 10: 1 }, winnersCount: 1 });
  const a = await newUser({ balance: 50000 });
  const b = await newUser({ balance: 50000 });
  const vid = String(variants[0]._id);
  await a.post(`/api/drops/${drop._id}/enter`, { variantId: vid });
  await b.post(`/api/drops/${drop._id}/enter`, { variantId: vid });
  const result = await drops.draw(drop._id);
  const winner = String(result.winners[0].userId) === a.id ? a : b;
  const loser = winner === a ? b : a;
  assert.equal((await loser.post('/api/cart/items', { variantId: vid })).status, 400);
  assert.equal((await winner.post('/api/cart/items', { variantId: vid, quantity: 2 })).status, 400);
  assert.equal((await winner.post('/api/cart/items', { variantId: vid })).status, 201);
  const order = await winner.post('/api/orders', { address: ADDRESS });
  assert.equal(order.status, 201, JSON.stringify(order.data));
  assert.equal(order.data.order.total, 20000);
  // Остаток был зарезервирован при розыгрыше и повторно не списывается
  assert.equal((await Variant().findById(vid)).stock, 0);
  const d = await Drop().findById(drop._id);
  assert.equal(d.winners[0].status, 'purchased');
  // Повторная покупка невозможна
  assert.equal((await winner.post('/api/cart/items', { variantId: vid })).status, 400);
  // Результат виден в «моих заявках»
  const mine = await winner.get('/api/drops/mine');
  assert.equal(mine.data.items[0].myResult, 'purchased');
  assert.equal((await loser.get('/api/drops/mine')).data.items[0].myResult, 'lost');
});

test('через 24 часа право покупки истекает, резерв возвращается в остаток', async () => {
  const { drop, variants } = await makeDrop({ stock: { 10: 1 }, winnersCount: 1 });
  const a = await newUser();
  const vid = String(variants[0]._id);
  await a.post(`/api/drops/${drop._id}/enter`, { variantId: vid });
  await drops.draw(drop._id);
  assert.equal((await Variant().findById(vid)).stock, 0);
  await Drop().updateOne({ _id: drop._id }, { $set: { drawAt: new Date(Date.now() - 25 * HOUR) } });
  assert.equal(await drops.expireDue(), 1);
  assert.equal((await Variant().findById(vid)).stock, 1);
  assert.equal((await a.post('/api/cart/items', { variantId: vid })).status, 400);
});

test('планировщик открывает приём заявок по времени', async () => {
  const { drop } = await makeDrop({ startsIn: HOUR, endsIn: 2 * HOUR });
  await drops.openDue(new Date(Date.now() + HOUR + 1000));
  assert.equal((await Drop().findById(drop._id)).status, 'open');
});

test('администратор создаёт релиз; товар становится доступен только через розыгрыш', async () => {
  const u = await newUser();
  const productId = String(data.p.allstar.product._id);
  const body = { productId, title: 'All-Star релиз', startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + HOUR).toISOString(), drawAt: new Date(Date.now() + 2 * HOUR).toISOString(), winnersCount: 1 };
  assert.equal((await u.post('/api/admin/drops', body)).status, 403);
  assert.equal((await admin.post('/api/admin/drops', { ...body, drawAt: new Date(Date.now() - HOUR).toISOString() })).status, 400);
  const res = await admin.post('/api/admin/drops', body);
  assert.equal(res.status, 201);
  assert.equal((await mongoose.model('Product').findById(productId)).dropOnly, true);
  const draw = await admin.post(`/api/admin/drops/${res.data.id}/draw`, {});
  assert.equal(draw.status, 200);
  assert.equal(draw.data.winners, 0);
});
