// Право покупки товара релиза: только победитель, только выигранный размер, одна штука, 24 часа
const { Drop } = require('../models');
const { RULES } = require('../config/constants');

const HOUR = 60 * 60 * 1000;
const activeWindow = () => ({ $gt: new Date(Date.now() - RULES.DROP_BUY_HOURS * HOUR) });

async function canBuyDropVariant(userId, productId, variantId) {
  return !!(await Drop.exists({
    productId,
    status: 'drawn',
    drawAt: activeWindow(),
    winners: { $elemMatch: { userId, variantId, status: 'won' } },
  }));
}

// Использовать право покупки (при оформлении заказа): won → purchased. Возвращает id розыгрыша
async function consume(userId, productId, variantId) {
  const drop = await Drop.findOneAndUpdate(
    { productId, status: 'drawn', drawAt: activeWindow(), winners: { $elemMatch: { userId, variantId, status: 'won' } } },
    { $set: { 'winners.$.status': 'purchased' } },
    { new: true }
  ).lean();
  return drop ? drop._id : null;
}

// Откат при неудачном оформлении: purchased → won
async function release(dropId, userId) {
  await Drop.updateOne({ _id: dropId, winners: { $elemMatch: { userId, status: 'purchased' } } }, { $set: { 'winners.$.status': 'won' } });
}

// Заказ с товаром релиза отменён: экземпляр вернулся на склад
async function returnAfterRefund(dropId, userId) {
  await Drop.updateOne({ _id: dropId, winners: { $elemMatch: { userId, status: 'purchased' } } }, { $set: { 'winners.$.status': 'refunded' } });
}

module.exports = { canBuyDropVariant, consume, release, returnAfterRefund };
