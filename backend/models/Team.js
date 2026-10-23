// Команда NBA (используется только как характеристика товара)
const { Schema, model } = require('mongoose');
const { CONFERENCES, DIVISIONS } = require('../config/constants');

const HEX = /^#[0-9a-fA-F]{6}$/;

const teamSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    city: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9-]+$/ },
    abbr: { type: String, trim: true, uppercase: true, maxlength: 4, default: '' },
    conference: { type: String, enum: CONFERENCES, required: true },
    division: { type: String, enum: Object.values(DIVISIONS).flat(), required: true },
    // Цвета для оформления страницы команды
    colors: {
      primary: { type: String, match: HEX, default: '#f97316' },
      secondary: { type: String, match: HEX, default: '#151b26' },
    },
  },
  { timestamps: true }
);

teamSchema.index({ conference: 1, division: 1, name: 1 });

module.exports = model('Team', teamSchema);
