// Объявление перепродажи: пользователь продаёт вещь, перед публикацией — проверка подлинности
const { Schema, model } = require('mongoose');
const { CATEGORIES, CONDITIONS, ALL_SIZES, RULES } = require('../config/constants');

const listingSchema = new Schema(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    // Товар каталога, если вещь из него (может быть пустым для редких вещей)
    productId: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    category: { type: String, enum: Object.keys(CATEGORIES), required: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
    playerId: { type: Schema.Types.ObjectId, ref: 'Player', default: null },
    size: { type: String, enum: ALL_SIZES, required: true },
    condition: { type: String, enum: Object.keys(CONDITIONS), required: true },
    // Подтверждение игрового (game-worn) происхождения: матч, сертификат и т. п.
    gameWornProof: { type: String, trim: true, maxlength: 1000, default: '' },
    images: {
      type: [String],
      validate: [(a) => a.length >= RULES.RESALE_MIN_IMAGES && a.length <= RULES.RESALE_MAX_IMAGES, 'Нужно от 3 до 8 фото'],
    },
    price: { type: Number, required: true, min: 100, max: 10000000 },
    fee: { type: Number, required: true, min: 0 }, // комиссия площадки 8%
    authStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    authComment: { type: String, trim: true, maxlength: 500, default: '' },
    authCheckedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    authCheckedAt: { type: Date, default: null },
    status: { type: String, enum: ['moderation', 'active', 'sold', 'cancelled'], default: 'moderation' },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    soldAt: { type: Date, default: null },
  },
  { timestamps: true }
);

listingSchema.index({ status: 1, authStatus: 1, createdAt: -1 });
listingSchema.index({ productId: 1, status: 1 });

module.exports = model('ResaleListing', listingSchema);
