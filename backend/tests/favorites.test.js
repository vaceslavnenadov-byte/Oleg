// Тесты избранного, подписок на команды/игроков и «Сообщить о поступлении»
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startServer, stopServer, newUser, Client } = require('./helpers');
const { seedBasic } = require('./fixtures');

let data;
test.before(async () => {
  await startServer();
  data = await seedBasic();
});
test.after(stopServer);

test('избранное: добавление без дубликатов, список, удаление', async () => {
  const c = await newUser();
  const id = String(data.p.jerseyLal.product._id);
  assert.equal((await c.post('/api/favorites/' + id, {})).status, 201);
  assert.equal((await c.post('/api/favorites/' + id, {})).status, 201);
  assert.deepEqual((await c.get('/api/favorites/ids')).data.ids, [id]);
  assert.equal((await c.get('/api/favorites')).data.items[0].title, data.p.jerseyLal.product.title);
  await c.delete('/api/favorites/' + id);
  assert.equal((await c.get('/api/favorites')).data.items.length, 0);
  assert.equal((await new Client().get('/api/favorites')).status, 401);
  assert.equal((await c.post('/api/favorites/' + data.p.hidden.product._id, {})).status, 404);
});

test('подписка на команду и игрока наполняет раздел «Для вас»', async () => {
  const c = await newUser();
  let home = await c.get('/api/home');
  assert.equal(home.data.forYou.length, 0);
  assert.equal((await c.put('/api/follows', { type: 'team', id: String(data.teams.celtics._id), follow: true })).status, 200);
  assert.equal((await c.put('/api/follows', { type: 'player', id: String(data.players.james._id), follow: true })).status, 200);
  const follows = await c.get('/api/follows');
  assert.equal(follows.data.teams[0].slug, 'boston-celtics');
  assert.equal(follows.data.players[0].slug, 'lebron-james');
  home = await c.get('/api/home');
  const titles = home.data.forYou.map((p) => p.title);
  assert.ok(titles.includes('Джерси Jayson Tatum Replica Away'));
  assert.ok(titles.includes('Кроссовки LeBron 22'));
  await c.put('/api/follows', { type: 'team', id: String(data.teams.celtics._id), follow: false });
  assert.equal((await c.get('/api/follows')).data.teams.length, 0);
  assert.equal((await c.put('/api/follows', { type: 'coach', id: String(data.teams.celtics._id), follow: true })).status, 400);
});

test('«Сообщить о поступлении»: только для закончившегося размера; уведомление при поступлении', async () => {
  const c = await newUser();
  const out = String(data.p.jerseyLal.variants.find((v) => v.size === 'M')._id);
  const inStock = String(data.p.jerseyLal.variants.find((v) => v.size === 'L')._id);
  assert.equal((await c.post('/api/stock-alerts', { variantId: inStock })).status, 400);
  assert.equal((await c.post('/api/stock-alerts', { variantId: out })).status, 201);
  assert.equal((await c.get('/api/stock-alerts')).data.items[0].size, 'M');
  await mongoose.model('Variant').updateOne({ _id: out }, { $set: { stock: 5 } });
  const sent = await require('../services/stockAlerts').notifyRestock(out);
  assert.equal(sent, 1);
  assert.equal((await c.get('/api/stock-alerts')).data.items.length, 0);
});
