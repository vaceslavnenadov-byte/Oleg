// Сборка Express-приложения (без запуска сервера — так его удобно тестировать)
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { helmetMiddleware, csrfGuard, limiters } = require('./middleware/security');
const { errorHandler, notFoundApi } = require('./middleware/errorHandler');

const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Простой разбор query-строки: без вложенных объектов вида a[$gt]=1
  app.set('query parser', 'simple');

  app.use(helmetMiddleware);
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // ---------- API ----------
  const api = express.Router();
  api.use(limiters.api);
  api.use(csrfGuard);
  api.use((req, res, next) => {
    // Ответы API не кешируются браузером
    res.set('Cache-Control', 'no-store');
    next();
  });

  api.use('/auth', require('./routes/auth'));
  api.use('/', require('./routes/catalog'));
  api.use('/home', require('./routes/home'));
  api.use('/cart', require('./routes/cart'));
  api.use('/orders', require('./routes/orders'));
  api.use('/profile', require('./routes/profile'));
  api.use('/', require('./routes/favorites'));
  api.use('/', require('./routes/reviews'));
  api.use('/resale', require('./routes/resale'));
  api.use('/drops', require('./routes/drops'));
  api.use('/notifications', require('./routes/notifications'));
  api.use('/admin', require('./routes/admin'));

  api.use(notFoundApi);
  app.use('/api', api);

  // ---------- Статика ----------
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      index: false,
      dotfiles: 'deny',
      setHeaders: (res) => res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'"),
    })
  );
  app.use(express.static(FRONTEND_DIR, { index: 'index.html', dotfiles: 'deny' }));

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
