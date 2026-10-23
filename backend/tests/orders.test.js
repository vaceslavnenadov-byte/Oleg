// Тесты отмены и возврата заказа
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startServer, stopServer, newUser } = require('./helpers');
const { seedBasic } = require('./fixtures');

let data;
const ADDRESS = { city: 'Казань', street: 'ул. Кольцевая, д. 3', zip: '420000', recipient: 'Мария', phone: '+7 911 000-00-00' };
const vid = (prod, size) => String(prod.variants.find((v) => v.size === size)._id);
const stockOf = async (id) => (await mongoose.model('Variant').findById(id)).stock;
const userOf = (c) => mongoose.model('User').findById(c.id);
const orders = () => require('../services/orders');

test.before(async () => {
  await startServer();
  data = await seedBasic();
});
test.after(stopServer);

async function buy(c, items, extra = {}) {
  for (const it of items) await c.post('/api/cart/items', it);
  const res = await c.post('/api/orders', { address: ADDRESS, ...extra });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return res.data.order;
}

test('отмена до отправки возвращает деньги, баллы и остатки', async () => {
  const c = await newUser({ balance: 30000, bonusPoints: 1000 });
  const id = vid(data.p.jerseyBos, 'S');
  const before = await stockOf(id);
  const order = await buy(c, [{ variantId: id, quantity: 2 }], { bonus: 1000 });
  assert.equal(await stockOf(id), before - 2);
  const res = await c.post(`/api/orders/${order.id}/cancel`, {});
  assert.equal(res.status, 200);
  assert.equal(res.data.order.status, 'cancelled');
  assert.equal(await stockOf(id), before);
  const u = await userOf(c);
  assert.equal(u.balance, 30000);
  // Списанные баллы вернулись, начисленные — отменены
  assert.equal(u.bonusPoints, 1000);
  // Повторная отмена невозможна
  assert.equal((await c.post(`/api/orders/${order.id}/cancel`, {})).status, 400);
});

test('после отправки отменить нельзя', async () => {
  const c = await newUser({ balance: 30000 });
  const order = await buy(c, [{ variantId: vid(data.p.shortsLal, 'M') }]);
  await orders().adminSetStatus(order.id, 'assembling');
  await orders().adminSetStatus(order.id, 'shipped');
  const res = await c.post(`/api/orders/${order.id}/cancel`, {});
  assert.equal(res.status, 400);
});

test('возврат после получения; до получения — нельзя', async () => {
  const c = await newUser({ balance: 30000 });
  const id = vid(data.p.shortsLal, 'L');
  const before = await stockOf(id);
  const order = await buy(c, [{ variantId: id }]);
  assert.equal((await c.post(`/api/orders/${order.id}/return`, {})).status, 400);
  for (const s of ['assembling', 'shipped', 'delivered']) await orders().adminSetStatus(order.id, s);
  const res = await c.post(`/api/orders/${order.id}/return`, {});
  assert.equal(res.status, 200);
  assert.equal(res.data.order.status, 'returned');
  assert.equal(await stockOf(id), before);
  assert.equal((await userOf(c)).balance, 30000);
});

test('персонализированный товар вернуть нельзя', async () => {
  const c = await newUser({ balance: 30000 });
  const order = await buy(c, [{ variantId: vid(data.p.jerseyAuth, '48'), personalization: { name: 'DAVIS', number: 3 } }]);
  assert.equal(order.items[0].price, 19990 + 990);
  for (const s of ['assembling', 'shipped', 'delivered']) await orders().adminSetStatus(order.id, s);
  const res = await c.post(`/api/orders/${order.id}/return`, {});
  assert.equal(res.status, 400);
  assert.match(res.data.error, /персонализ/);
});

test('недопустимые переходы статусов отклоняются', async () => {
  const c = await newUser({ balance: 30000 });
  const order = await buy(c, [{ variantId: vid(data.p.shortsLal, 'M') }]);
  await assert.rejects(orders().adminSetStatus(order.id, 'delivered'), /Нельзя перевести/);
  await assert.rejects(orders().adminSetStatus(order.id, 'returned'), /покупатель/);
});

test('баллы при отмене не уходят в минус, если начисленные уже потрачены', async () => {
  const c = await newUser({ balance: 100000 });
  const order = await buy(c, [{ variantId: vid(data.p.jerseyAuth, '44') }]);
  const earned = order.bonusEarned;
  assert.ok(earned > 0);
  // Покупатель потратил часть начисленных баллов
  await mongoose.model('User').updateOne({ _id: c.id }, { $set: { bonusPoints: 10 } });
  await c.post(`/api/orders/${order.id}/cancel`, {});
  assert.equal((await userOf(c)).bonusPoints, 0);
});
