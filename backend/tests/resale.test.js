// Тесты перепродажи: подача, проверка подлинности, витрина, покупка, гонка, выплата, отмена, история цен
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { startServer, stopServer, newUser, Client } = require('./helpers');
const { seedBasic } = require('./fixtures');
const { UPLOADS_ROOT } = require('../middleware/upload');

let data;
let admin;
let seller;
const ADDRESS = { city: 'Самара', street: 'ул. Ленина, 10', zip: '443000', recipient: 'Олег', phone: '+7 927 000-00-00' };
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const created = [];

function listingForm(fields, photos = 3) {
  const fd = new FormData();
  for (const [k, val] of Object.entries(fields)) fd.append(k, String(val));
  for (let i = 0; i < photos; i += 1) fd.append('images', new Blob([PNG], { type: 'image/png' }), `p${i}.png`);
  return fd;
}

async function createApproved(fields) {
  const res = await seller.post('/api/resale', listingForm(fields));
  assert.equal(res.status, 201, JSON.stringify(res.data));
  created.push(res.data.listing.id);
  const ok = await admin.post(`/api/admin/resale/${res.data.listing.id}/auth`, { decision: 'approve' });
  assert.equal(ok.status, 200);
  return res.data.listing.id;
}

test.before(async () => {
  await startServer();
  data = await seedBasic();
  admin = await newUser({ role: 'admin' });
  seller = await newUser();
});
test.after(async () => {
  // Удаляем загруженные тестами фото
  const Listing = mongoose.model('ResaleListing');
  for (const l of await Listing.find({}).lean()) for (const img of l.images) fs.rmSync(path.join(UPLOADS_ROOT, img.replace('/uploads/', '')), { force: true });
  await stopServer();
});

test('подача объявления: нужно 3–8 фото, game-worn требует подтверждения, комиссия 8%', async () => {
  const base = { title: 'Джерси Tatum, носилось на играх', category: 'jersey', size: 'L', condition: 'like_new', price: 7000 };
  assert.equal((await seller.post('/api/resale', listingForm(base, 2))).status, 400);
  assert.equal((await seller.post('/api/resale', listingForm({ ...base, condition: 'game_worn', gameWornProof: 'да' }))).status, 400);
  assert.equal((await seller.post('/api/resale', listingForm({ ...base, price: 50 }))).status, 400);
  assert.equal((await new Client().post('/api/resale', listingForm(base))).status, 401);
  const res = await seller.post('/api/resale', listingForm({ ...base, productId: String(data.p.jerseyBos.product._id) }));
  assert.equal(res.status, 201);
  assert.equal(res.data.listing.fee, 560);
  assert.equal(res.data.listing.payout, 6440);
  created.push(res.data.listing.id);
});

test('до проверки подлинности объявление не видно покупателям', async () => {
  const id = created[0];
  assert.equal((await new Client().get('/api/resale')).data.total, 0);
  assert.equal((await new Client().get('/api/resale/' + id)).status, 404);
  const own = await seller.get('/api/resale/' + id);
  assert.equal(own.data.listing.authStatus, 'pending');
  assert.equal((await seller.get('/api/resale/mine')).data.items.length, 1);
});

test('проверку проводит только администратор; решение записывается в журнал', async () => {
  const id = created[0];
  assert.equal((await seller.post(`/api/admin/resale/${id}/auth`, { decision: 'approve' })).status, 403);
  assert.equal((await admin.post(`/api/admin/resale/${id}/auth`, { decision: 'reject' })).status, 400); // без причины
  assert.equal((await admin.post(`/api/admin/resale/${id}/auth`, { decision: 'approve' })).status, 200);
  assert.equal((await admin.post(`/api/admin/resale/${id}/auth`, { decision: 'approve' })).status, 409);
  const list = await new Client().get('/api/resale');
  assert.equal(list.data.total, 1);
  const item = list.data.items[0];
  assert.equal(item.verified, true);
  assert.match(item.seller, /\*\*\*@/);
  assert.equal(item.fee, undefined); // служебные поля скрыты от покупателей
  const log = await mongoose.model('AdminAction').findOne({ entityId: id }).lean();
  assert.equal(log.action, 'approve');
  assert.equal(log.before.authStatus, 'pending');
  assert.equal(log.after.authStatus, 'approved');
});

test('отклонённое объявление не публикуется, продавец видит причину', async () => {
  const res = await seller.post('/api/resale', listingForm({ title: 'Подозрительная майка', category: 'jersey', size: 'M', condition: 'used', price: 3000 }));
  const id = res.data.listing.id;
  assert.equal((await admin.post(`/api/admin/resale/${id}/auth`, { decision: 'reject', comment: 'Швы и бирка не соответствуют оригиналу' })).status, 200);
  const own = await seller.get('/api/resale/' + id);
  assert.equal(own.data.listing.authStatus, 'rejected');
  assert.match(own.data.listing.authComment, /Швы/);
  assert.equal((await new Client().get('/api/resale/' + id)).status, 404);
});

test('покупка: нехватка денег не снимает объявление; гонка двух покупателей; нельзя купить своё', async () => {
  const id = created[0];
  assert.equal((await seller.post(`/api/resale/${id}/buy`, { address: ADDRESS })).status, 400);
  const poor = await newUser({ balance: 100 });
  assert.equal((await poor.post(`/api/resale/${id}/buy`, { address: ADDRESS })).status, 402);
  assert.equal((await new Client().get('/api/resale/' + id)).data.listing.status, 'active');

  const a = await newUser({ balance: 20000 });
  const b = await newUser({ balance: 20000 });
  const [ra, rb] = await Promise.all([a.post(`/api/resale/${id}/buy`, { address: ADDRESS }), b.post(`/api/resale/${id}/buy`, { address: ADDRESS })]);
  assert.deepEqual([ra.status, rb.status].sort(), [201, 409]);
  const winner = ra.status === 201 ? a : b;
  const order = (ra.status === 201 ? ra : rb).data.order;
  assert.equal(order.type, 'resale');
  assert.equal(order.total, 7000);
  const User = mongoose.model('User');
  assert.equal((await User.findById(winner.id)).balance, 13000);
  assert.equal((await User.findById((winner === a ? b : a).id)).balance, 20000);
  winner.orderId = order.id;
  test.winner = winner;
});

test('выплата продавцу — после получения товара: цена минус 8%', async () => {
  const orders = require('../services/orders');
  const User = mongoose.model('User');
  const before = (await User.findById(seller.id)).balance;
  await orders.adminSetStatus(test.winner.orderId, 'assembling');
  await orders.adminSetStatus(test.winner.orderId, 'shipped');
  assert.equal((await User.findById(seller.id)).balance, before);
  await orders.adminSetStatus(test.winner.orderId, 'delivered');
  assert.equal((await User.findById(seller.id)).balance, before + 6440);
  // Возврат товара с перепродажи не предусмотрен
  assert.equal((await test.winner.post(`/api/orders/${test.winner.orderId}/return`, {})).status, 400);
});

test('история цен по модели', async () => {
  const id = await createApproved({ title: 'Джерси Tatum Replica, новое', size: 'M', condition: 'new_tags', price: 6500, productId: String(data.p.jerseyBos.product._id) });
  const res = await new Client().get('/api/resale/' + id);
  assert.equal(res.data.listing.priceHistory.points.length, 1);
  assert.equal(res.data.listing.priceHistory.points[0].price, 7000);
  assert.equal(res.data.listing.priceHistory.retail, 5990);
});

test('отмена покупки до отправки возвращает деньги и объявление в продажу', async () => {
  const id = created[created.length - 1];
  const buyer = await newUser({ balance: 10000 });
  const { data: d } = await buyer.post(`/api/resale/${id}/buy`, { address: ADDRESS });
  assert.equal((await new Client().get('/api/resale')).data.items.some((l) => String(l.id) === String(id)), false);
  const res = await buyer.post(`/api/orders/${d.order.id}/cancel`, {});
  assert.equal(res.status, 200);
  assert.equal((await mongoose.model('User').findById(buyer.id)).balance, 10000);
  const listing = await new Client().get('/api/resale/' + id);
  assert.equal(listing.data.listing.status, 'active');
});

test('продавец снимает своё объявление; чужое снять нельзя', async () => {
  const id = created[created.length - 1];
  const other = await newUser();
  assert.equal((await other.post(`/api/resale/${id}/cancel`, {})).status, 404);
  assert.equal((await seller.post(`/api/resale/${id}/cancel`, {})).status, 200);
  assert.equal((await new Client().get('/api/resale/' + id)).status, 404);
});
