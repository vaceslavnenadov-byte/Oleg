// Тесты панели администратора: доступ, товары и варианты, пользователи, промокоды, баннеры, журналы
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startServer, stopServer, newUser, Client } = require('./helpers');
const { seedBasic } = require('./fixtures');

let data;
let admin;
let user;
const ADDRESS = { city: 'Тула', street: 'ул. Советская, 2', zip: '300000', recipient: 'Иван', phone: '+7 910 000-00-00' };

test.before(async () => {
  await startServer();
  data = await seedBasic();
  admin = await newUser({ role: 'admin' });
  user = await newUser({ balance: 100000 });
});
test.after(stopServer);

test('все разделы администратора закрыты для покупателя и гостя', async () => {
  const paths = ['/api/admin/products', '/api/admin/teams', '/api/admin/orders', '/api/admin/users', '/api/admin/promos', '/api/admin/banners',
    '/api/admin/reviews', '/api/admin/resale', '/api/admin/drops', '/api/admin/logs/transactions', '/api/admin/logs/actions', '/api/admin/size-charts'];
  for (const p of paths) {
    assert.equal((await user.get(p)).status, 403, p);
    assert.equal((await new Client().get(p)).status, 401, p);
    assert.equal((await admin.get(p)).status, 200, p);
  }
});

test('роль проверяется по базе: снятие роли сразу закрывает доступ', async () => {
  const a2 = await newUser({ role: 'admin' });
  assert.equal((await a2.get('/api/admin/users')).status, 200);
  await mongoose.model('User').updateOne({ _id: a2.id }, { $set: { role: 'user' } });
  assert.equal((await a2.get('/api/admin/users')).status, 403);
});

test('товар: создание, изменение с журналом «было/стало», размер, поступление с уведомлением', async () => {
  const res = await admin.post('/api/admin/products', { title: 'Тестовое джерси', category: 'jersey', brand: 'Nike', price: 5000, gender: 'men', season: '2025-26', teamId: String(data.teams.lakers._id) });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  const id = res.data.id;
  assert.equal((await admin.patch('/api/admin/products/' + id, { price: 4500, oldPrice: 4000 })).status, 400);
  assert.equal((await admin.patch('/api/admin/products/' + id, { price: 4500, oldPrice: 6000 })).status, 200);
  const log = await mongoose.model('AdminAction').findOne({ entity: 'product', entityId: id, action: 'update' }).lean();
  assert.equal(log.before.price, 5000);
  assert.equal(log.after.price, 4500);
  assert.equal(log.after.discountPercent, 25);

  const v1 = await admin.post(`/api/admin/products/${id}/variants`, { size: 'M', stock: 0, sku: 'TEST-M-1' });
  assert.equal(v1.status, 201);
  assert.equal((await admin.post(`/api/admin/products/${id}/variants`, { size: 'M', stock: 1, sku: 'TEST-M-2' })).status, 409);
  // Покупатель подписывается на поступление, админ пополняет остаток
  await user.post('/api/stock-alerts', { variantId: String(v1.data.variant._id) });
  const upd = await admin.patch('/api/admin/variants/' + v1.data.variant._id, { stock: 5 });
  assert.equal(upd.data.notified, 1);
  // Скрытие товара
  assert.equal((await admin.delete('/api/admin/products/' + id)).status, 200);
  assert.equal((await new Client().get('/api/products/' + id)).status, 404);
});

test('пользователи: блокировка завершает сессию, себя заблокировать нельзя', async () => {
  const victim = await newUser();
  assert.equal((await admin.patch('/api/admin/users/' + victim.id, { isBlocked: true })).status, 200);
  assert.equal((await victim.get('/api/auth/me')).data.user, null);
  assert.equal((await victim.login(victim.email)).status, 403);
  assert.equal((await admin.patch('/api/admin/users/' + admin.id, { isBlocked: true })).status, 400);
  const list = await admin.get('/api/admin/users?blocked=true');
  assert.ok(list.data.items.some((u) => u.email === victim.email));
});

test('заказы: смена статуса администратором по допустимым переходам', async () => {
  await user.post('/api/cart/items', { variantId: String(data.p.shortsLal.variants[0]._id) });
  const { data: d } = await user.post('/api/orders', { address: ADDRESS });
  assert.equal((await admin.patch(`/api/admin/orders/${d.order.id}/status`, { status: 'delivered' })).status, 400);
  for (const s of ['assembling', 'shipped', 'delivered']) {
    assert.equal((await admin.patch(`/api/admin/orders/${d.order.id}/status`, { status: s })).status, 200, s);
  }
  const list = await admin.get('/api/admin/orders?status=delivered');
  assert.equal(list.data.total, 1);
  assert.equal(list.data.items[0].userEmail, user.email);
});

test('промокоды: создание на команду, дубликаты, удаление только неиспользованного', async () => {
  const res = await admin.post('/api/admin/promos', { code: 'bos20', type: 'percent', amount: 20, maxUses: 10, teamId: String(data.teams.celtics._id) });
  assert.equal(res.status, 201);
  assert.equal((await admin.post('/api/admin/promos', { code: 'BOS20', type: 'fixed', amount: 100, maxUses: 1 })).status, 409);
  assert.equal((await admin.post('/api/admin/promos', { code: 'BIG', type: 'percent', amount: 95, maxUses: 1 })).status, 400);
  const list = await admin.get('/api/admin/promos');
  assert.equal(list.data.items[0].teamName, 'Boston Celtics');
  assert.equal((await admin.delete('/api/admin/promos/' + res.data.id)).status, 200);
});

test('баннеры: ссылка только внутри сайта', async () => {
  assert.equal((await admin.post('/api/admin/banners', { title: 'XSS', link: 'javascript:alert(1)', buttonText: 'Go', color: '#ff0000' })).status, 400);
  assert.equal((await admin.post('/api/admin/banners', { title: 'Внешний', link: 'https://evil.example', buttonText: 'Go', color: '#ff0000' })).status, 400);
  const ok = await admin.post('/api/admin/banners', { title: 'Скидки', link: '#/catalog?sale=true', buttonText: 'Смотреть', color: '#f97316' });
  assert.equal(ok.status, 201);
  assert.equal((await new Client().get('/api/home')).data.banners[0].title, 'Скидки');
});

test('таблица размеров сохраняется; журнал операций и журнал действий доступны', async () => {
  const res = await admin.put('/api/admin/size-charts/shorts', { title: 'Шорты', rows: [{ size: 'M', waist: 80, length: 50 }, { size: 'L', waist: 86, length: 52 }] });
  assert.equal(res.status, 200);
  assert.equal((await new Client().get('/api/size-charts/shorts')).data.chart.rows.length, 2);
  const tx = await admin.get('/api/admin/logs/transactions?type=purchase');
  assert.ok(tx.data.total >= 1);
  const actions = await admin.get('/api/admin/logs/actions');
  assert.ok(actions.data.total >= 5);
  assert.ok(actions.data.items.every((a) => a.adminEmail === admin.email));
});

test('модерация отзыва пересчитывает рейтинг товара', async () => {
  const Review = mongoose.model('Review');
  const Order = mongoose.model('Order');
  const order = await Order.findOne({ userId: user.id, status: 'delivered' });
  const pid = data.p.shortsLal.product._id;
  await Review.create({ userId: user.id, productId: pid, orderId: order._id, rating: 2, sizeFit: 'true' });
  await require('../services/reviews').recalcRating(pid);
  assert.equal((await new Client().get('/api/products/' + pid)).data.product.ratingCount, 1);
  const list = await admin.get('/api/admin/reviews');
  assert.equal((await admin.patch('/api/admin/reviews/' + list.data.items[0].id, { status: 'hidden', moderationComment: 'Оскорбления' })).status, 200);
  assert.equal((await new Client().get('/api/products/' + pid)).data.product.ratingCount, 0);
});

test('статистика: выручка, категории, команды, игроки, заканчивающиеся размеры', async () => {
  const res = await admin.get('/api/admin/stats?days=30');
  assert.equal(res.status, 200);
  assert.ok(res.data.summary.revenue > 0);
  assert.equal(res.data.byDay.length, 30);
  assert.ok(res.data.byCategory.some((c) => c.category === 'shorts'));
  assert.ok(res.data.byTeam[0].name.includes('Lakers'));
  // Джерси LeBron, размер M: остаток 0 — в списке заканчивающихся
  assert.ok(res.data.lowStock.some((x) => x.size === 'M' && x.stock === 0));
  assert.equal((await user.get('/api/admin/stats')).status, 403);
});

test('экспорт CSV: заголовки, BOM, защита от CSV-инъекции', async () => {
  const res = await admin.get('/api/admin/export/orders.csv');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.match(res.headers.get('content-disposition'), /attachment; filename="orders-/);
  // fetch().text() убирает BOM, поэтому проверяем сырые байты
  const bytes = Buffer.from(await (await fetch(require('./helpers').baseUrlOf() + '/api/admin/export/orders.csv', { headers: { Cookie: admin.cookieHeader() } })).arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(res.data, /"Номер";"Дата"/);
  const { cell } = require('../routes/admin/stats');
  assert.equal(cell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal((await admin.get('/api/admin/export/stock.csv')).status, 200);
  assert.equal((await user.get('/api/admin/export/stock.csv')).status, 403);
});
