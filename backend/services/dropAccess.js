// Доступ к покупке товаров релиза. Полная логика розыгрышей — в services/drops.js (шаг 17)
async function canBuyDropVariant() {
  return false;
}
// Использовать право покупки победителя: возвращает id розыгрыша или null
async function consume() {
  return null;
}
// Откат использования права покупки
async function release() {}
// Отмена заказа с товаром релиза: остаток возвращается в резерв розыгрыша
async function returnAfterRefund() {}

module.exports = { canBuyDropVariant, consume, release, returnAfterRefund };
