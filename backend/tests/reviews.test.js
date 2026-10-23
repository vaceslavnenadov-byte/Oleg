// Тесты отзывов: право на отзыв, один отзыв на товар, фото, рейтинг, посадка, скрытый email
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startServer, stopServer, newUser, Client } = require('./helpers');
const { seedBasic } = require('./fixtures');
const { UPLOADS_ROOT } = require('../middleware/upload');

let data;
const ADDRESS = { city: 'Пермь', street: 'ул. Центральная, 1', zip: '614000', recipient: 'Пётр', phone: '+7 912 000-00-00' };
// Минимальный PNG 1×1
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

test.before(async () => {
  await startServer();
  data = await seedBasic();
});
test.after(stopServer);

function form(fields, files = []) {
  const fd = new FormData();
  for (const [k, val] of Object.entries(fields)) fd.append(k, String(val));
  for (const f of files) fd.append('images', new Blob([f.buf], { type: f.type || 'image/png' }), f.name);
  return fd;
}

async function deliveredBuyer(productVariant) {
  const c = await newUser({ balance: 50000 });
  await c.post('/api/cart/items', { variantId: productVariant });
  const { data: d } = await c.post('/api/orders', { address: ADDRESS });
  const orders = require('../services/orders');
  for (const s of ['assembling', 'shipped', 'delivered']) await orders.adminSetStatus(d.order.id, s);
  return c;
}

test('отзыв только после получения товара', async () => {
  const pid = String(data.p.shortsLal.product._id);
  const c = await newUser({ balance: 50000 });
  const elig = await c.get('/api/reviews/eligibility/' + pid);
  assert.equal(elig.data.canReview, false);
  const res = await c.post('/api/reviews', form({ productId: pid, rating: 5, sizeFit: 'true' }));
  assert.equal(res.status, 400);
  assert.equal((await new Client().post('/api/reviews', form({ productId: pid, rating: 5, sizeFit: 'true' }))).status, 401);
});

test('отзыв с фото: рейтинг пересчитывается, второй отзыв на товар запрещён, email скрыт', async () => {
  const product = data.p.shortsLal;
  const pid = String(product.product._id);
  const c = await deliveredBuyer(String(product.variants[0]._id));
  assert.equal((await c.get('/api/reviews/eligibility/' + pid)).data.canReview, true);
  const res = await c.post('/api/reviews', form({ productId: pid, rating: 4, sizeFit: 'small', comment: 'Хорошие шорты, но маломерят' }, [{ buf: PNG, name: 'photo.png' }]));
  assert.equal(res.status, 201, JSON.stringify(res.data));
  const again = await c.post('/api/reviews', form({ productId: pid, rating: 1, sizeFit: 'true' }));
  assert.equal(again.status, 400);

  const list = await new Client().get(`/api/products/${pid}/reviews`);
  assert.equal(list.data.total, 1);
  const r = list.data.items[0];
  assert.equal(r.rating, 4);
  assert.match(r.author, /\*\*\*@test\.ru/);
  assert.ok(!r.author.includes(c.email));
  assert.match(r.images[0], /^\/uploads\/reviews\/[a-f0-9]{32}\.png$/);
  assert.ok(fs.existsSync(path.join(UPLOADS_ROOT, r.images[0].replace('/uploads/', ''))));
  assert.equal(list.data.summary.sizeFit.verdict, 'small');
  const product2 = await new Client().get('/api/products/' + pid);
  assert.equal(product2.data.product.ratingAverage, 4);
  assert.equal(product2.data.product.ratingCount, 1);
  assert.equal(product2.data.product.sizeFit.verdict, 'small');
  fs.unlinkSync(path.join(UPLOADS_ROOT, r.images[0].replace('/uploads/', '')));
});

test('загрузка: подделка картинки по расширению отклоняется, файлы не сохраняются', async () => {
  const product = data.p.jerseyBos;
  const pid = String(product.product._id);
  const c = await deliveredBuyer(String(product.variants[0]._id));
  const before = fs.readdirSync(path.join(UPLOADS_ROOT, 'reviews')).length;
  const fake = Buffer.from('<script>alert(1)</script>');
  const res = await c.post('/api/reviews', form({ productId: pid, rating: 5, sizeFit: 'true' }, [{ buf: fake, name: 'evil.png', type: 'image/png' }]));
  assert.equal(res.status, 400);
  assert.equal(fs.readdirSync(path.join(UPLOADS_ROOT, 'reviews')).length, before);
  // Больше 5 фото
  const six = Array.from({ length: 6 }, (_, i) => ({ buf: PNG, name: `p${i}.png` }));
  assert.equal((await c.post('/api/reviews', form({ productId: pid, rating: 5, sizeFit: 'true' }, six))).status, 400);
  // Неверные поля
  assert.equal((await c.post('/api/reviews', form({ productId: pid, rating: 6, sizeFit: 'true' }))).status, 400);
  assert.equal((await c.post('/api/reviews', form({ productId: pid, rating: 5, sizeFit: 'huge' }))).status, 400);
  assert.equal((await c.post('/api/reviews', form({ productId: pid, rating: 5, sizeFit: 'true', comment: 'x'.repeat(1001) }))).status, 400);
});

test('после возврата заказа оставить отзыв нельзя', async () => {
  const product = data.p.jerseyBos;
  const pid = String(product.product._id);
  const c = await newUser({ balance: 50000 });
  await c.post('/api/cart/items', { variantId: String(product.variants[1]._id) });
  const { data: d } = await c.post('/api/orders', { address: ADDRESS });
  const orders = require('../services/orders');
  for (const s of ['assembling', 'shipped', 'delivered']) await orders.adminSetStatus(d.order.id, s);
  await c.post(`/api/orders/${d.order.id}/return`, {});
  assert.equal((await c.get('/api/reviews/eligibility/' + pid)).data.canReview, false);
});
