// Загрузка и проверка переменных окружения.
// Все остальные модули берут настройки только отсюда, а не из process.env напрямую.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

const NODE_ENV = process.env.NODE_ENV || 'development';
const isTest = NODE_ENV === 'test';
const isProduction = NODE_ENV === 'production';

// Собираем все ошибки сразу, чтобы пользователь увидел полный список
const errors = [];

const MONGODB_URI_BASE = process.env.MONGODB_URI;
if (!MONGODB_URI_BASE) {
  errors.push('MONGODB_URI не задан');
}

const JWT_SECRET = process.env.JWT_SECRET || '';
if (JWT_SECRET.length < 32) {
  errors.push('JWT_SECRET должен быть не короче 32 символов');
} else if (JWT_SECRET.startsWith('замените')) {
  errors.push('JWT_SECRET остался из примера — сгенерируйте свой (команда в .env.example)');
}

const PORT = Number(process.env.PORT) || 3000;

// Для тестов подменяем имя базы на <имя>_test, чтобы тесты не трогали рабочие данные
function toTestUri(uri) {
  const url = new URL(uri);
  const dbName = url.pathname.replace(/^\//, '') || 'hoopmarket';
  url.pathname = '/' + (dbName.endsWith('_test') ? dbName : dbName + '_test');
  return url.toString();
}

if (errors.length) {
  console.error('Ошибка конфигурации (.env):\n - ' + errors.join('\n - '));
  console.error('Скопируйте .env.example в .env и заполните значения.');
  process.exit(1);
}

module.exports = {
  NODE_ENV,
  isTest,
  isProduction,
  PORT,
  MONGODB_URI: isTest ? toTestUri(MONGODB_URI_BASE) : MONGODB_URI_BASE,
  JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '1d',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || '',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
};
