// Подписка «Сообщить о поступлении» на закончившийся размер
const { Schema, model } = require('mongoose');

const stockAlertSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    variantId: { type: Schema.Types.ObjectId, ref: 'Variant', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

stockAlertSchema.index({ userId: 1, variantId: 1 }, { unique: true });

module.exports = model('StockAlert', stockAlertSchema);
