// Точка входа: подключение к базе и запуск HTTP-сервера (сайт + API на одном адресе)
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { createApp } = require('./app');

async function main() {
  await connectDB();
  console.log(`MongoDB подключена: ${env.MONGODB_URI.replace(/\/\/[^@]*@/, '//***@')}`);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`HoopMarket запущен: http://localhost:${env.PORT}`);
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
