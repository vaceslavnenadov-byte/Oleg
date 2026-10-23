// Подключение к MongoDB
const mongoose = require('mongoose');
const env = require('./env');
// Регистрируем все модели до подключения, чтобы syncIndexes их увидел
require('../models');

// Запрещаем фильтры по полям, которых нет в схеме
mongoose.set('strictQuery', true);

async function connectDB(uri = env.MONGODB_URI) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  // Создаём объявленные в схемах индексы (уникальность email, slug, sku и т. д.)
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  return mongoose.connection;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
