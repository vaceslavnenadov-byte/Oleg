// Заголовки безопасности (helmet + CSP), защита от CSRF и ограничители частоты запросов
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { HttpError } = require('../utils/httpError');

// Внешние источники: только CDN из стека (Tailwind, Chart.js, Font Awesome)
const CDN_SCRIPTS = ['https://cdn.jsdelivr.net'];
const CDN_STYLES = ['https://cdnjs.cloudflare.com'];

const helmetMiddleware = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      // Встроенные скрипты запрещены: весь JS — в отдельных файлах
      scriptSrc: ["'self'", ...CDN_SCRIPTS],
      // Tailwind CDN генерирует стили прямо в браузере, поэтому нужны встроенные стили
      styleSrc: ["'self'", "'unsafe-inline'", ...CDN_STYLES],
      fontSrc: ["'self'", ...CDN_STYLES, 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      // В разработке сайт открывается по http://localhost — не навязываем HTTPS
      upgradeInsecureRequests: env.isProduction ? [] : null,
    },
  },
  // Шрифты Font Awesome грузятся с CDN — разрешаем кросс-доменные ресурсы
  crossOriginEmbedderPolicy: false,
  hsts: env.isProduction,
});

// CSRF: изменяющие запросы к API обязаны нести служебный заголовок.
// Чужой сайт не может добавить его к запросу без разрешения CORS, а CORS мы не открываем.
const CSRF_HEADER = 'x-requested-with';
const CSRF_VALUE = 'HoopMarket';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function csrfGuard(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.get(CSRF_HEADER) !== CSRF_VALUE) {
    return next(new HttpError(403, 'Запрос отклонён: нет служебного заголовка (CSRF)'));
  }
  // Дополнительно сверяем Origin, если браузер его прислал
  const origin = req.get('origin');
  if (origin) {
    let host;
    try {
      host = new URL(origin).host;
    } catch {
      host = null;
    }
    if (host !== req.get('host')) return next(new HttpError(403, 'Запрос с чужого сайта отклонён'));
  }
  next();
}

// Ограничители частоты. В тестах отключены, чтобы проверки не упирались в лимиты
function limiter(windowMinutes, max, message) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.isTest,
    handler: (req, res) => res.status(429).json({ error: message }),
  });
}

const limiters = {
  login: limiter(15, 10, 'Слишком много попыток входа. Попробуйте через 15 минут'),
  register: limiter(60, 5, 'Слишком много регистраций. Попробуйте позже'),
  captcha: limiter(15, 60, 'Слишком часто запрашивается капча'),
  promo: limiter(10, 20, 'Слишком много попыток ввода промокода. Подождите 10 минут'),
  drops: limiter(10, 20, 'Слишком много заявок. Подождите немного'),
  api: limiter(1, 300, 'Слишком много запросов. Подождите минуту'),
};

module.exports = { helmetMiddleware, csrfGuard, limiters, CSRF_HEADER, CSRF_VALUE };
