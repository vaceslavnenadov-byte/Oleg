// Журнал операций: движения денег и бонусных баллов
const { Schema, model } = require('mongoose');

const TYPES = [
  'topup', // пополнение баланса
  'purchase', // оплата заказа
  'refund', // возврат денег (отмена, возврат товара)
  'bonus_earn', // начисление баллов
  'bonus_spend', // списание баллов при оплате
  'bonus_return', // возврат списанных баллов при отмене
  'bonus_revoke', // отмена начисленных баллов
  'resale_payout', // выплата продавцу на перепродаже
];

const transactionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: TYPES, required: true },
    currency: { type: String, enum: ['rub', 'points'], default: 'rub' },
    amount: { type: Number, required: true }, // со знаком: + приход, − расход
    balanceAfter: { type: Number, default: null },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    description: { type: String, maxlength: 300, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

transactionSchema.index({ createdAt: -1 });

module.exports = model('Transaction', transactionSchema);
module.exports.TYPES = TYPES;
