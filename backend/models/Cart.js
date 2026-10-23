// Корзина пользователя: одна на пользователя
const { Schema, model } = require('mongoose');

const cartItemSchema = new Schema({
  variantId: { type: Schema.Types.ObjectId, ref: 'Variant', required: true },
  quantity: { type: Number, required: true, min: 1, max: 10 },
  // Имя и номер на джерси (null — без персонализации)
  personalization: {
    type: new Schema({ name: String, number: Number }, { _id: false }),
    default: null,
  },
});

const cartSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: { type: [cartItemSchema], default: [] },
    // Блокировка на время оформления: защищает от двойной отправки заказа
    lockedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = model('Cart', cartSchema);
