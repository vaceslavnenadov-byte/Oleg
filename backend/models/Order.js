// Заказ: магазин (type: shop) или покупка на перепродаже (type: resale)
const { Schema, model } = require('mongoose');
const { ORDER_STATUSES } = require('../config/constants');

const orderItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
    variantId: { type: Schema.Types.ObjectId, ref: 'Variant', default: null },
    listingId: { type: Schema.Types.ObjectId, ref: 'ResaleListing', default: null },
    title: { type: String, required: true },
    category: { type: String, default: '' },
    size: { type: String, default: '' },
    image: { type: String, default: '' },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
    playerId: { type: Schema.Types.ObjectId, ref: 'Player', default: null },
    price: { type: Number, required: true }, // цена единицы с персонализацией
    quantity: { type: Number, required: true, min: 1 },
    kitDiscount: { type: Number, default: 0 },
    promoDiscount: { type: Number, default: 0 },
    personalization: {
      type: new Schema({ name: String, number: Number }, { _id: false }),
      default: null,
    },
    fromDrop: { type: Schema.Types.ObjectId, ref: 'Drop', default: null },
  },
  { _id: true }
);

const addressSchema = new Schema(
  {
    city: String,
    street: String,
    zip: String,
    recipient: String,
    phone: String,
  },
  { _id: false }
);

const orderSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    number: { type: String, required: true, unique: true },
    type: { type: String, enum: ['shop', 'resale'], default: 'shop' },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true },
    discount: { type: Number, default: 0 }, // все скидки: комплект + промокод
    kitDiscount: { type: Number, default: 0 },
    promoDiscount: { type: Number, default: 0 },
    promoCode: { type: String, default: '' },
    promoCodeId: { type: Schema.Types.ObjectId, ref: 'PromoCode', default: null },
    bonusUsed: { type: Number, default: 0 },
    bonusEarned: { type: Number, default: 0 },
    deliveryCost: { type: Number, default: 0 },
    total: { type: Number, required: true }, // списано с баланса
    address: { type: addressSchema, required: true },
    status: { type: String, enum: ORDER_STATUSES, default: 'created' },
    statusHistory: [{ status: { type: String, enum: ORDER_STATUSES }, at: { type: Date, default: Date.now }, _id: false }],
    // Для перепродажи: продавец и его выплата после получения
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    sellerPayout: { type: Number, default: 0 },
  },
  { timestamps: true }
);

orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1 });

module.exports = model('Order', orderSchema);
