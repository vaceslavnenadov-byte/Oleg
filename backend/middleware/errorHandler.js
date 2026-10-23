// Единый обработчик ошибок: клиент получает { error }, детали — только в консоль сервера
const multer = require('multer');
const mongoose = require('mongoose');
const { HttpError } = require('../utils/httpError');
const env = require('../config/env');

function notFoundApi(req, res) {
  res.status(404).json({ error: 'Маршрут API не найден' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Файл больше 10 МБ' : 'Ошибка загрузки файла';
    return res.status(400).json({ error: msg });
  }
  // Некорректный JSON в теле запроса
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Некорректный JSON' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Слишком большой запрос' });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    return res.status(400).json({ error: first ? first.message : 'Ошибка проверки данных' });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: 'Некорректное значение параметра' });
  }
  // Нарушение уникального индекса
  if (err.code === 11000) {
    return res.status(409).json({ error: 'Такая запись уже существует' });
  }
  if (!env.isTest) console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
}

module.exports = { errorHandler, notFoundApi };
