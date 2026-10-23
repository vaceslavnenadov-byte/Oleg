// Размерный вариант товара: остаток считается по каждому размеру отдельно
const { Schema, model } = require('mongoose');
const { ALL_SIZES } = require('../config/constants');

const variantSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    size: { type: String, enum: ALL_SIZES, required: true },
    stock: { type: Number, required: true, min: 0, default: 0 },
    sku: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 40 },
  },
  { timestamps: true }
);

// У товара не может быть двух вариантов одного размера
variantSchema.index({ productId: 1, size: 1 }, { unique: true });
// Для фильтра «размер в наличии»
variantSchema.index({ size: 1, stock: 1 });

module.exports = model('Variant', variantSchema);
