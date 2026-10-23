// Тесты корзины: добавление, персонализация, остатки, «Собери комплект», доставка
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, stopServer, Client, newUser } = require('./helpers');
const { seedBasic } = require('./fixtures');

let data;
let buyer;

test.before(async () => {
  await startServer();
  data = await seedBasic();
  buyer = await newUser();
});
test.after(stopServer);

const vid = (prod, size) => String(prod.variants.find((v) => v.size === size)._id);

test('гость не может работать с корзиной', async () => {
  const res = await new Client().get('/api/cart');
  assert.equal(res.status, 401);
});

test('добавление товара и объединение одинаковых позиций', async () => {
  const id = vid(data.p.jerseyLal, 'L');
  assert.equal((await buyer.post('/api/cart/items', { variantId: id, quantity: 1 })).status, 201);
  const res = await buyer.post('/api/cart/items', { variantId: id, quantity: 1 });
  assert.equal(res.data.count, 2);
  const cart = await buyer.get('/api/cart');
  assert.equal(cart.data.items.length, 1);
  assert.equal(cart.data.items[0].quantity, 2);
});

test('нельзя добавить больше, чем есть на складе', async () => {
  const id = vid(data.p.jerseyLal, 'L'); // остаток 3, в корзине уже 2
  const res = await buyer.post('/api/cart/items', { variantId: id, quantity: 2 });
  assert.equal(res.status, 400);
  // Закончившийся размер M добавить нельзя
  assert.equal((await buyer.post('/api/cart/items', { variantId: vid(data.p.jerseyLal, 'M') })).status, 400);
});

test('персонализация: проверка имени и номера, отдельная позиция, доплата 990 ₽', async () => {
  const id = vid(data.p.jerseyLal, 'XL');
  const bad = [
    { name: 'Иван', number: 7 },
    { name: 'VERYLONGNAMEXX', number: 7 },
    { name: 'JAMES', number: 100 },
    { name: 'JAMES', number: 7.5 },
    { name: 'JA<b>', number: 1 },
    { name: { $gt: '' }, number: 1 },
  ];
  for (const personalization of bad) {
    const res = await buyer.post('/api/cart/items', { variantId: id, quantity: 1, personalization });
    assert.equal(res.status, 400, JSON.stringify(personalization));
  }
  const ok = await buyer.post('/api/cart/items', { variantId: id, quantity: 1, personalization: { name: 'van der-berg', number: '0' } });
  assert.equal(ok.status, 201);
  const cart = await buyer.get('/api/cart');
  const line = cart.data.items.find((i) => i.personalization);
  assert.deepEqual(line.personalization, { name: 'VAN DER-BERG', number: 0 });
  assert.equal(line.unitPrice, 9990 + 990);
});

test('персонализация недоступна для товара без такой опции', async () => {
  const res = await buyer.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'M'), personalization: { name: 'A', number: 1 } });
  assert.equal(res.status, 400);
});

test('товар релиза в корзину не добавляется без победы в розыгрыше', async () => {
  const res = await buyer.post('/api/cart/items', { variantId: vid(data.p.drop, '10') });
  assert.equal(res.status, 400);
});

test('«Собери комплект»: −10% на шорты той же команды и комплекта, не больше числа джерси', async () => {
  const c = await newUser();
  await c.post('/api/cart/items', { variantId: vid(data.p.jerseyLal, 'L'), quantity: 1 });
  // Подсказка шорт к джерси
  const before = await c.get('/api/cart');
  assert.equal(before.data.kitSuggestions[0].title, 'Шорты Lakers Swingman Home');
  await c.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'M'), quantity: 2 });
  const cart = await c.get('/api/cart');
  const shorts = cart.data.items.find((i) => i.category === 'shorts');
  assert.equal(shorts.kitUnits, 1);
  assert.equal(shorts.kitDiscount, 499);
  assert.equal(cart.data.summary.subtotal, 9990 + 4990 * 2);
  assert.equal(cart.data.summary.kitDiscount, 499);
  assert.equal(cart.data.kitSuggestions.length, 0);
});

test('доставка: 390 ₽ до 5000 ₽, бесплатно от 5000 ₽', async () => {
  const c = await newUser();
  await c.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'L'), quantity: 1 });
  let cart = await c.get('/api/cart');
  assert.equal(cart.data.summary.deliveryCost, 390);
  assert.equal(cart.data.summary.total, 4990 + 390);
  assert.equal(cart.data.summary.freeDeliveryLeft, 10);
  await c.post('/api/cart/items', { variantId: vid(data.p.jerseyBos, 'S'), quantity: 1 });
  cart = await c.get('/api/cart');
  assert.equal(cart.data.summary.deliveryCost, 0);
});

test('изменение количества и удаление; чужую позицию изменить нельзя', async () => {
  const c = await newUser();
  await c.post('/api/cart/items', { variantId: vid(data.p.shortsLal, 'L'), quantity: 1 });
  const cart = await c.get('/api/cart');
  const itemId = cart.data.items[0].itemId;
  // Другой пользователь не видит и не меняет чужую позицию
  const other = await newUser();
  assert.equal((await other.patch('/api/cart/items/' + itemId, { quantity: 2 })).status, 404);
  assert.equal((await c.patch('/api/cart/items/' + itemId, { quantity: 3 })).status, 200);
  assert.equal((await c.patch('/api/cart/items/' + itemId, { quantity: 50 })).status, 400);
  assert.equal((await c.get('/api/cart/count')).data.count, 3);
  await c.delete('/api/cart/items/' + itemId);
  assert.equal((await c.get('/api/cart/count')).data.count, 0);
});
