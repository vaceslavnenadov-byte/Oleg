// Деньги и бонусные баллы: только атомарные условные обновления + запись в журнал операций
const { User, Transaction } = require('../models');

// Запись в журнал операций
function record(userId, type, amount, { currency = 'rub', balanceAfter = null, orderId = null, description = '' } = {}) {
  return Transaction.create({ userId, type, amount, currency, balanceAfter, orderId, description });
}

// Зачисление денег (возврат, пополнение, выплата продавцу)
async function credit(userId, amount, type, opts = {}) {
  if (!amount) return null;
  const user = await User.findOneAndUpdate({ _id: userId }, { $inc: { balance: amount } }, { new: true });
  if (!user) return null;
  await record(userId, type, amount, { ...opts, balanceAfter: user.balance });
  return user;
}

// Начисление баллов
async function addPoints(userId, points, type, opts = {}) {
  if (!points) return null;
  const user = await User.findOneAndUpdate({ _id: userId }, { $inc: { bonusPoints: points } }, { new: true });
  if (user) await record(userId, type, points, { ...opts, currency: 'points', balanceAfter: user.bonusPoints });
  return user;
}

// Отмена начисленных баллов: если часть уже потрачена, баланс баллов не уходит в минус
async function revokePoints(userId, points, opts = {}) {
  if (!points) return null;
  const user = await User.findOneAndUpdate(
    { _id: userId },
    [{ $set: { bonusPoints: { $max: [0, { $subtract: ['$bonusPoints', points] }] } } }],
    { new: true }
  );
  if (user) await record(userId, 'bonus_revoke', -points, { ...opts, currency: 'points', balanceAfter: user.bonusPoints });
  return user;
}

module.exports = { record, credit, addPoints, revokePoints };
