// Баннер на главной странице
const { Schema, model } = require('mongoose');

const bannerSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    subtitle: { type: String, trim: true, maxlength: 200, default: '' },
    // Ссылка только внутри сайта: #/catalog?... — внешние адреса не допускаются
    link: { type: String, trim: true, maxlength: 300, match: /^#\/[\w\-/?=&%.,:]*$/, default: '#/catalog' },
    buttonText: { type: String, trim: true, maxlength: 30, default: 'Смотреть' },
    image: { type: String, default: '' },
    color: { type: String, match: /^#[0-9a-fA-F]{6}$/, default: '#f97316' },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = model('Banner', bannerSchema);
