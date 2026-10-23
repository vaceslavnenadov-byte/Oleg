// Тесты уведомлений и событий в реальном времени (SSE)
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const mongoose = require('mongoose');
const { startServer, stopServer, newUser, Client, baseUrlOf } = require('./helpers');
const notify = require('../services/notify');

test.before(startServer);
test.after(stopServer);

// Открывает SSE-поток и собирает события
function openStream(client) {
  return new Promise((resolve, reject) => {
    const req = http.get(baseUrlOf() + '/api/notifications/stream', { headers: { Cookie: client.cookieHeader() } }, (res) => {
      const events = [];
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const ev = /^event: (.+)$/m.exec(block);
          const data = /^data: (.+)$/m.exec(block);
          if (ev && data) events.push({ event: ev[1], data: JSON.parse(data[1]) });
        }
      });
      resolve({ res, req, events, status: res.statusCode, type: res.headers['content-type'] });
    });
    req.on('error', reject);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('поток SSE требует входа', async () => {
  const res = await new Client().get('/api/notifications/stream');
  assert.equal(res.status, 401);
});

test('уведомление сохраняется и приходит в реальном времени', async () => {
  const c = await newUser();
  const stream = await openStream(c);
  assert.equal(stream.status, 200);
  assert.match(stream.type, /text\/event-stream/);
  await wait(100);
  await notify.send(c.id, { type: 'restock', title: 'Размер снова в наличии', text: 'Джерси, размер M', link: '#/product/1' });
  notify.broadcast('drop_open', { title: 'Релиз' });
  await wait(200);
  assert.equal(stream.events[0].event, 'notification');
  assert.equal(stream.events[0].data.title, 'Размер снова в наличии');
  assert.equal(stream.events[1].event, 'broadcast');
  assert.equal(stream.events[1].data.event, 'drop_open');
  stream.req.destroy();

  const list = await c.get('/api/notifications');
  assert.equal(list.data.total, 1);
  assert.equal(list.data.unread, 1);
});

test('уведомления видит и отмечает только владелец', async () => {
  const a = await newUser();
  const b = await newUser();
  const doc = await notify.send(a.id, { type: 'order', title: 'Заказ оплачен' });
  assert.equal((await b.get('/api/notifications')).data.total, 0);
  await b.post(`/api/notifications/${doc._id}/read`, {});
  assert.equal((await a.get('/api/notifications/unread-count')).data.count, 1);
  await a.post('/api/notifications/read-all', {});
  assert.equal((await a.get('/api/notifications/unread-count')).data.count, 0);
});

test('ссылка уведомления — только внутри сайта', async () => {
  const a = await newUser();
  const bad = await notify.send(a.id, { type: 'x', title: 't', link: 'javascript:alert(1)' });
  assert.equal(bad, null);
  assert.equal(await mongoose.model('Notification').countDocuments({ userId: a.id }), 0);
});

test('события бизнес-процессов создают уведомления (оплата заказа)', async () => {
  const { seedBasic } = require('./fixtures');
  const data = await seedBasic();
  const c = await newUser({ balance: 50000 });
  await c.post('/api/cart/items', { variantId: String(data.p.shortsLal.variants[0]._id) });
  await c.post('/api/orders', { address: { city: 'Курск', street: 'ул. Ленина, 1', zip: '305000', recipient: 'Яна', phone: '+79000000000' } });
  const list = await c.get('/api/notifications');
  assert.match(list.data.items[0].title, /оплачен/);
});
