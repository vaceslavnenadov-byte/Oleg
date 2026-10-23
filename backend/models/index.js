// Подключение всех моделей одним require, чтобы индексы создавались при старте
module.exports = {
  User: require('./User'),
  Team: require('./Team'),
  Player: require('./Player'),
  Product: require('./Product'),
  Variant: require('./Variant'),
  SizeChart: require('./SizeChart'),
  Banner: require('./Banner'),
  Cart: require('./Cart'),
  Order: require('./Order'),
  Counter: require('./Counter'),
  Transaction: require('./Transaction'),
  PromoCode: require('./PromoCode'),
  Favorite: require('./Favorite'),
  StockAlert: require('./StockAlert'),
  Review: require('./Review'),
};
