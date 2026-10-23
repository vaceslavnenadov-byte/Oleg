// Тесты личного кабинета: пополнение, история операций, размеры, защита полей
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, stopServer, newUser } = require('./helpers');

test.before(startServer);
test.after(stopServer);

test('пополнение баланса: лимит 1 млн за раз, запись в журнал', async () => {
  const c = await newUser();
  assert.equal((await c.post('/api/profile/topup', { amount: 0 })).status, 400);
  assert.equal((await c.post('/api/profile/topup', { amount: 1000001 })).status, 400);
  assert.equal((await c.post('/api/profile/topup', { amount: 10.5 })).status, 400);
  assert.equal((await c.post('/api/profile/topup', { amount: '5000' })).status, 200);
  const res = await c.post('/api/profile/topup', { amount: 1000000 });
  assert.equal(res.data.user.balance, 1005000);
  const tx = await c.get('/api/profile/transactions');
  assert.equal(tx.data.total, 2);
  assert.equal(tx.data.items[0].amount, 1000000);
  assert.equal(tx.data.items[0].balanceAfter, 1005000);
});

test('баланс не превышает верхнюю границу даже при параллельных пополнениях', async () => {
  const c = await newUser();
  const results = await Promise.all(Array.from({ length: 12 }, () => c.post('/api/profile/topup', { amount: 1000000 })));
  assert.equal(results.filter((r) => r.status === 200).length, 10);
  assert.equal((await c.get('/api/profile')).data.user.balance, 10000000);
});

test('профиль: имя и размеры сохраняются, роль и баланс не меняются', async () => {
  const c = await newUser();
  const res = await c.patch('/api/profile', { name: 'Игрок', savedSizes: { apparel: 'L', shoesUS: '10.5' }, role: 'admin', balance: 999 });
  assert.equal(res.status, 200);
  assert.equal(res.data.user.name, 'Игрок');
  assert.deepEqual(res.data.user.savedSizes, { apparel: 'L', shoesUS: '10.5' });
  assert.equal(res.data.user.role, 'user');
  assert.equal(res.data.user.balance, 0);
  assert.equal((await c.patch('/api/profile', { savedSizes: { shoesUS: '99' } })).status, 400);
});
