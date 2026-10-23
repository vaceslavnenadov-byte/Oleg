// Создание администратора (или повышение существующего пользователя до администратора).
// Данные берутся из .env: ADMIN_EMAIL и ADMIN_PASSWORD.
// Запуск: npm.cmd run create-admin
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { User } = require('../models');
const v = require('../utils/validate');

(async () => {
  let email;
  let password;
  try {
    email = v.email(env.ADMIN_EMAIL, 'ADMIN_EMAIL');
    password = v.password(env.ADMIN_PASSWORD, 'ADMIN_PASSWORD');
    if (password.startsWith('ЗамениНа')) throw new Error('ADMIN_PASSWORD остался из примера — придумайте свой пароль');
  } catch (err) {
    console.error('Проверьте ADMIN_EMAIL и ADMIN_PASSWORD в .env:', err.message);
    process.exit(1);
  }
  await connectDB();
  const hash = await bcrypt.hash(password, 10);
  const existing = await User.findOne({ email });
  if (existing) {
    // Смена пароля повышает версию токена — старые сессии завершаются
    await User.updateOne({ _id: existing._id }, { $set: { role: 'admin', password: hash, isBlocked: false }, $inc: { tokenVersion: 1 } });
    console.log(`Пользователь ${email} назначен администратором, пароль обновлён.`);
  } else {
    await User.create({ email, password: hash, role: 'admin', name: 'Администратор' });
    console.log(`Администратор ${email} создан.`);
  }
  await disconnectDB();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
