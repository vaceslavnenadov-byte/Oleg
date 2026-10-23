// Тесты авторизации: капча, регистрация, вход, роли, блокировка, смена пароля, CSRF
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { startServer, stopServer, Client } = require('./helpers');

test.before(startServer);
test.after(stopServer);

test('капча выдаётся в виде SVG', async () => {
  const c = new Client();
  const res = await c.get('/api/auth/captcha');
  assert.equal(res.status, 200);
  assert.match(res.data.svg, /^<svg/);
  assert.ok(res.data.id);
});

test('регистрация: роль всегда user, баланс 0, пароль хешируется', async () => {
  const c = new Client();
  const res = await c.register('Buyer@Test.ru', 'Password123', { role: 'admin', balance: 1e6 });
  assert.equal(res.status, 201);
  assert.equal(res.data.user.email, 'buyer@test.ru');
  assert.equal(res.data.user.role, 'user');
  assert.equal(res.data.user.balance, 0);
  assert.equal(res.data.user.password, undefined);
  const stored = await mongoose.model('User').findOne({ email: 'buyer@test.ru' }).select('+password');
  assert.match(stored.password, /^\$2[aby]\$10\$/);
  // cookie выставлена с нужными флагами
  const cookie = res.headers.getSetCookie().join(';');
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
});

test('повторная регистрация того же email — 409', async () => {
  const c = new Client();
  const res = await c.register('buyer@test.ru');
  assert.equal(res.status, 409);
});

test('неверная капча отклоняется, капча одноразовая', async () => {
  const c = new Client();
  const cap = await c.captcha();
  const bad = await c.post('/api/auth/register', { email: 'x1@test.ru', password: 'Password123', captchaId: cap.captchaId, captchaAnswer: 'zzzzz' });
  assert.equal(bad.status, 400);
  // После неудачной попытки та же капча уже недействительна
  const again = await c.post('/api/auth/register', { email: 'x1@test.ru', password: 'Password123', ...cap });
  assert.equal(again.status, 400);
});

test('слабый пароль и некорректный email отклоняются', async () => {
  const c = new Client();
  assert.equal((await c.register('bad-email', 'Password123')).status, 400);
  assert.equal((await c.register('weak@test.ru', 'short1')).status, 400);
  assert.equal((await c.register('weak@test.ru', 'onlyletters')).status, 400);
});

test('NoSQL-инъекция в полях входа не проходит', async () => {
  const c = new Client();
  const cap = await c.captcha();
  const res = await c.post('/api/auth/login', { email: { $gt: '' }, password: { $gt: '' }, ...cap });
  assert.equal(res.status, 400);
});

test('вход и /me', async () => {
  const c = new Client();
  const bad = await c.login('buyer@test.ru', 'WrongPass123');
  assert.equal(bad.status, 401);
  const ok = await c.login('buyer@test.ru');
  assert.equal(ok.status, 200);
  const me = await c.get('/api/auth/me');
  assert.equal(me.data.user.email, 'buyer@test.ru');
  const guest = await new Client().get('/api/auth/me');
  assert.equal(guest.data.user, null);
});

test('без служебного заголовка изменяющий запрос отклоняется (CSRF)', async () => {
  const c = new Client();
  const cap = await c.captcha();
  const res = await c.post('/api/auth/login', { email: 'buyer@test.ru', password: 'Password123', ...cap }, { csrf: false });
  assert.equal(res.status, 403);
  const foreign = await c.post('/api/auth/logout', {}, { headers: { Origin: 'https://evil.example' } });
  assert.equal(foreign.status, 403);
});

test('подделанный токен не принимается', async () => {
  const c = new Client();
  c.cookies.hm_token = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiIxMjMifQ.';
  const me = await c.get('/api/auth/me');
  assert.equal(me.data.user, null);
  const res = await c.put('/api/auth/password', { oldPassword: 'a', newPassword: 'Password999' });
  assert.equal(res.status, 401);
});

test('блокировка проверяется по базе на каждом запросе', async () => {
  const c = new Client();
  await c.register('blocked@test.ru');
  await mongoose.model('User').updateOne({ email: 'blocked@test.ru' }, { isBlocked: true });
  const me = await c.get('/api/auth/me');
  assert.equal(me.data.user, null);
  const login = await new Client().login('blocked@test.ru');
  assert.equal(login.status, 403);
});

test('смена пароля завершает остальные сессии, текущая продолжает работать', async () => {
  const a = new Client();
  const b = new Client();
  await a.register('sessions@test.ru');
  await b.login('sessions@test.ru');
  const res = await a.put('/api/auth/password', { oldPassword: 'Password123', newPassword: 'NewPassword456' });
  assert.equal(res.status, 200);
  assert.equal((await a.get('/api/auth/me')).data.user.email, 'sessions@test.ru');
  assert.equal((await b.get('/api/auth/me')).data.user, null);
  assert.equal((await new Client().login('sessions@test.ru', 'NewPassword456')).status, 200);
});

test('выход очищает cookie', async () => {
  const c = new Client();
  await c.login('buyer@test.ru');
  await c.post('/api/auth/logout', {});
  assert.equal((await c.get('/api/auth/me')).data.user, null);
});

test('заголовки безопасности и CSP выставлены', async () => {
  const res = await new Client().get('/api/auth/me');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});
