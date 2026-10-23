// Промокод: фиксированная сумма или процент, опционально — только на товары одной команды
const { Schema, model } = require('mongoose');

const promoSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, match: /^[A-Z0-9_-]{3,30}$/ },
    type: { type: String, enum: ['fixed', 'percent'], required: true },
    amount: { type: Number, required: true, min: 1 },
    minOrder: { type: Number, default: 0, min: 0 },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
    maxUses: { type: Number, default: 100, min: 1 },
    usedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    expiresAt: { type: Date, default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

promoSchema.path('amount').validate(function checkPercent(v) {
  return this.type !== 'percent' || v <= 90;
}, 'Процентная скидка — не больше 90%');

module.exports = model('PromoCode', promoSchema);
