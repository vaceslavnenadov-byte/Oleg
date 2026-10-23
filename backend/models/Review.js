// Отзыв о товаре: оставляет только получивший товар, один отзыв на товар
const { Schema, model } = require('mongoose');
const { SIZE_FIT, RULES } = require('../config/constants');

const reviewSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    // Посадка: small — маломерит, true — в размер, large — большемерит
    sizeFit: { type: String, enum: Object.keys(SIZE_FIT), required: true },
    size: { type: String, default: '' }, // какой размер купил автор
    comment: { type: String, trim: true, maxlength: RULES.REVIEW_MAX_LENGTH, default: '' },
    images: { type: [String], validate: [(a) => a.length <= RULES.REVIEW_MAX_IMAGES, 'Не больше 5 фото'], default: [] },
    // published — виден всем; hidden — скрыт модератором
    status: { type: String, enum: ['published', 'hidden'], default: 'published' },
    moderationComment: { type: String, maxlength: 300, default: '' },
  },
  { timestamps: true }
);

reviewSchema.index({ userId: 1, productId: 1 }, { unique: true });
reviewSchema.index({ status: 1, createdAt: -1 });

module.exports = model('Review', reviewSchema);
