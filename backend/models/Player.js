// Игрок (используется только как характеристика товара)
const { Schema, model } = require('mongoose');
const { POSITIONS } = require('../config/constants');

const playerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9-]+$/ },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
    number: { type: Number, min: 0, max: 99, required: true },
    position: { type: String, enum: POSITIONS, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = model('Player', playerSchema);
