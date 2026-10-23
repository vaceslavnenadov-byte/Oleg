// Релиз лимитированного товара с розыгрышем права на покупку
const { Schema, model } = require('mongoose');

const entrySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    variantId: { type: Schema.Types.ObjectId, ref: 'Variant', required: true },
    size: { type: String, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const winnerSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    variantId: { type: Schema.Types.ObjectId, ref: 'Variant', required: true },
    size: { type: String, required: true },
    // won — право купить (остаток зарезервирован), purchased — купил,
    // expired — не успел за 24 часа, refunded — купил и отменил заказ
    status: { type: String, enum: ['won', 'purchased', 'expired', 'refunded'], default: 'won' },
  },
  { _id: false }
);

const dropSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    title: { type: String, trim: true, maxlength: 140, default: '' },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    startsAt: { type: Date, required: true }, // начало приёма заявок
    endsAt: { type: Date, required: true }, // конец приёма заявок
    drawAt: { type: Date, required: true }, // время розыгрыша
    winnersCount: { type: Number, required: true, min: 1, max: 1000 },
    entries: { type: [entrySchema], default: [] },
    winners: { type: [winnerSchema], default: [] },
    status: { type: String, enum: ['upcoming', 'open', 'drawn'], default: 'upcoming' },
    drawnAt: { type: Date, default: null },
  },
  { timestamps: true }
);

dropSchema.pre('validate', function checkDates() {
  if (this.startsAt && this.endsAt && this.endsAt <= this.startsAt) this.invalidate('endsAt', 'Окончание приёма заявок должно быть позже начала');
  if (this.endsAt && this.drawAt && this.drawAt < this.endsAt) this.invalidate('drawAt', 'Розыгрыш не может быть раньше окончания приёма заявок');
});

dropSchema.index({ status: 1, startsAt: 1 });
dropSchema.index({ 'entries.userId': 1 });

module.exports = model('Drop', dropSchema);
