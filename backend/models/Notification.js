// Уведомление пользователю (хранится в базе и доставляется в реальном времени через SSE)
const { Schema, model } = require('mongoose');

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true, maxlength: 30 }, // order | restock | drop_open | drop_win | resale_auth | resale_sold ...
    title: { type: String, required: true, maxlength: 140 },
    text: { type: String, maxlength: 500, default: '' },
    // Ссылка только внутри сайта
    link: { type: String, maxlength: 200, match: /^(#\/[\w\-/?=&%.,:]*)?$/, default: '' },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, isRead: 1 });

module.exports = model('Notification', notificationSchema);
