// Общие помощники автотестов: отдельная база *_test, сервер на свободном порту, клиент с cookie
process.env.NODE_ENV = 'test';

const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const { createApp } = require('../app');

let server;
let baseUrl;

// Запуск: чистая тестовая база + сервер
async function startServer() {
  await connectDB();
  if (!mongoose.connection.name.endsWith('_test')) {
    throw new Error('Тесты разрешено запускать только на базе *_test');
  }
  await mongoose.connection.dropDatabase();
  await connectDB(); // пересоздаём индексы после очистки
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  return baseUrl;
}

async function stopServer() {
  if (server) await new Promise((resolve) => server.close(resolve));
  await disconnectDB();
}

// HTTP-клиент, который хранит cookie как браузер
class Client {
  constructor() {
    this.cookies = {};
  }

  cookieHeader() {
    return Object.entries(this.cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  saveCookies(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      const expired = attrs.some((a) => /expires=thu, 01 jan 1970/i.test(a.trim()) || /max-age=0/i.test(a.trim()));
      if (expired || !value) delete this.cookies[name];
      else this.cookies[name] = value;
    }
  }

  // csrf: false — отправить запрос без служебного заголовка (проверка защиты)
  async request(method, path, body, { csrf = true, headers = {} } = {}) {
    const h = { ...headers };
    if (csrf) h['X-Requested-With'] = 'HoopMarket';
    if (Object.keys(this.cookies).length) h.Cookie = this.cookieHeader();
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      h['Content-Type'] = 'application/json';
      payload = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const res = await fetch(baseUrl + path, { method, headers: h, body: payload });
    this.saveCookies(res);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  }

  get(path, opts) {
    return this.request('GET', path, undefined, opts);
  }
  post(path, body, opts) {
    return this.request('POST', path, body, opts);
  }
  put(path, body, opts) {
    return this.request('PUT', path, body, opts);
  }
  patch(path, body, opts) {
    return this.request('PATCH', path, body, opts);
  }
  delete(path, body, opts) {
    return this.request('DELETE', path, body, opts);
  }

  async captcha() {
    const { data } = await this.get('/api/auth/captcha');
    return { captchaId: data.id, captchaAnswer: data.answer };
  }

  async register(email, password = 'Password123', extra = {}) {
    return this.post('/api/auth/register', { email, password, ...(await this.captcha()), ...extra });
  }

  async login(email, password = 'Password123') {
    return this.post('/api/auth/login', { email, password, ...(await this.captcha()) });
  }
}

let counter = 0;
// Новый зарегистрированный пользователь (опционально с балансом и ролью)
async function newUser({ balance = 0, role = 'user', bonusPoints = 0 } = {}) {
  const client = new Client();
  counter += 1;
  const email = `user${counter}_${Date.now()}@test.ru`;
  const res = await client.register(email);
  if (res.status !== 201) throw new Error('Регистрация не удалась: ' + JSON.stringify(res.data));
  const User = mongoose.model('User');
  await User.updateOne({ email }, { $set: { balance, role, bonusPoints } });
  client.email = email;
  client.id = res.data.user.id;
  return client;
}

module.exports = { startServer, stopServer, Client, newUser, baseUrlOf: () => baseUrl };
