// Товар магазина. Остатки по размерам хранятся отдельно — в коллекции variants
const { Schema, model } = require('mongoose');
const { CATEGORIES, EDITIONS, KITS, GENDERS, RULES } = require('../config/constants');

const productSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 3000, default: '' },
    category: { type: String, enum: Object.keys(CATEGORIES), required: true },
    subcategory: { type: String, trim: true, default: '' },
    brand: { type: String, trim: true, maxlength: 40, required: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
    playerId: { type: Schema.Types.ObjectId, ref: 'Player', default: null },
    // Версия и комплект имеют смысл для джерси и шорт
    edition: { type: String, enum: [...Object.keys(EDITIONS), null], default: null },
    kit: { type: String, enum: [...Object.keys(KITS), null], default: null },
    season: { type: String, match: /^\d{4}-\d{2}$/, default: '2025-26' },
    isAllStar: { type: Boolean, default: false },
    gender: { type: String, enum: Object.keys(GENDERS), default: 'men' },
    material: { type: String, trim: true, maxlength: 120, default: '' },
    images: {
      type: [String],
      validate: [(a) => a.length <= RULES.MAX_PRODUCT_IMAGES, 'Не больше 8 фото'],
      default: [],
    },
    // Цены — целые рубли
    price: { type: Number, required: true, min: 1 },
    oldPrice: { type: Number, min: 0, default: null },
    // Процент скидки — хранится для сортировки «по скидке»
    discountPercent: { type: Number, default: 0 },
    personalizable: { type: Boolean, default: false },
    // Товар лимитированного релиза: купить можно только победителю розыгрыша
    dropOnly: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    ratingAverage: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    soldCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Пересчёт процента скидки при каждом сохранении
productSchema.pre('save', function calcDiscount() {
  this.discountPercent =
    this.oldPrice && this.oldPrice > this.price
      ? Math.round(((this.oldPrice - this.price) / this.oldPrice) * 100)
      : 0;
});

productSchema.index({ category: 1, isActive: 1 });
productSchema.index({ teamId: 1 });
productSchema.index({ playerId: 1 });
productSchema.index({ soldCount: -1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ price: 1 });

module.exports = model('Product', productSchema);
