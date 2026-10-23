// Капча для входа и регистрации.
// Ответ хранится в памяти сервера: одноразовый, живёт 5 минут.
// Ограничение: после перезапуска сервера выданные капчи недействительны.
const crypto = require('crypto');
const svgCaptcha = require('svg-captcha');
const env = require('../config/env');

const TTL_MS = 5 * 60 * 1000;
const MAX_STORED = 10000; // защита от переполнения памяти
const store = new Map(); // id → { text, expires }

function cleanup() {
  const now = Date.now();
  for (const [id, item] of store) if (item.expires < now) store.delete(id);
}
setInterval(cleanup, 60 * 1000).unref();

function createCaptcha() {
  if (store.size >= MAX_STORED) cleanup();
  if (store.size >= MAX_STORED) store.delete(store.keys().next().value);
  const captcha = svgCaptcha.create({
    size: 5,
    noise: 3,
    ignoreChars: '0oO1ilI',
    color: true,
    background: '#1e2633',
    width: 150,
    height: 50,
  });
  const id = crypto.randomUUID();
  store.set(id, { text: captcha.text.toLowerCase(), expires: Date.now() + TTL_MS });
  const result = { id, svg: captcha.data };
  // В автотестах ответ отдаётся в открытом виде, иначе вход не проверить автоматически
  if (env.isTest) result.answer = captcha.text;
  return result;
}

// Проверка удаляет капчу: повторно один ответ не использовать
function verifyCaptcha(id, answer) {
  if (typeof id !== 'string' || typeof answer !== 'string') return false;
  const item = store.get(id);
  if (!item) return false;
  store.delete(id);
  if (item.expires < Date.now()) return false;
  return item.text === answer.trim().toLowerCase();
}

module.exports = { createCaptcha, verifyCaptcha };
