// Избранный товар пользователя
const { Schema, model } = require('mongoose');

const favoriteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

favoriteSchema.index({ userId: 1, productId: 1 }, { unique: true });

module.exports = model('Favorite', favoriteSchema);
