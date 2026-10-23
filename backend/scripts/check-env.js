// Проверка окружения: версия Node.js, файл .env, подключение к MongoDB.
// Запуск: npm.cmd run check
const mongoose = require('mongoose');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 20 || (major === 20 && minor < 19)) {
  console.error(`Нужен Node.js 20.19 или новее, установлен ${process.versions.node}`);
  process.exit(1);
}
console.log(`✔ Node.js ${process.versions.node}`);

const env = require('../config/env');
console.log(`✔ .env прочитан (режим: ${env.NODE_ENV}, порт: ${env.PORT})`);

(async () => {
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    const { databaseName } = mongoose.connection.db;
    console.log(`✔ MongoDB подключена, база: ${databaseName}`);
    await mongoose.disconnect();
    console.log('Окружение готово к работе.');
  } catch (err) {
    console.error('✘ Не удалось подключиться к MongoDB:', err.message);
    console.error('Проверьте, что служба MongoDB запущена и MONGODB_URI в .env верный.');
    process.exit(1);
  }
})();
