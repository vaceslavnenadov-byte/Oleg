// Точка входа: подключение к базе и запуск HTTP-сервера (сайт + API на одном адресе)
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { createApp } = require('./app');
const drops = require('./services/drops');

async function main() {
  await connectDB();
  console.log(`MongoDB подключена: ${env.MONGODB_URI.replace(/\/\/[^@]*@/, '//***@')}`);

  const app = createApp();
  const server = app.listen(env.PORT, (err) => {
    // Express 5 передаёт ошибку запуска (например, занятый порт) в этот обработчик
    if (err) {
      console.error(err.code === 'EADDRINUSE' ? `Порт ${env.PORT} уже занят — возможно, сервер уже запущен в другом окне` : err.message);
      process.exit(1);
    }
    console.log(`HoopMarket запущен: http://localhost:${env.PORT}`);
    // Планировщик розыгрышей: открытие приёма заявок, розыгрыш, истечение права покупки
    drops.startScheduler();
  });

  // Корректное завершение по Ctrl+C
  const shutdown = async () => {
    console.log('\nОстановка сервера…');
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Не удалось запустить сервер:', err.message);
  process.exit(1);
});
