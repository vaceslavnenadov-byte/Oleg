// Таблица размеров категории с замерами
const { Schema, model } = require('mongoose');
const { CATEGORIES } = require('../config/constants');

const rowSchema = new Schema(
  {
    size: { type: String, required: true, trim: true, maxlength: 10 },
    chest: { type: Number, min: 0, default: null }, // обхват груди, см
    waist: { type: Number, min: 0, default: null }, // обхват талии (шорты), см
    length: { type: Number, min: 0, default: null }, // длина изделия, см
    footLength: { type: Number, min: 0, default: null }, // длина стопы (кроссовки), см
    eu: { type: String, trim: true, maxlength: 10, default: '' }, // европейский размер
    cm: { type: Number, min: 0, default: null }, // размер по стельке, см
  },
  { _id: false }
);

const sizeChartSchema = new Schema(
  {
    category: { type: String, enum: Object.keys(CATEGORIES), required: true, unique: true },
    title: { type: String, trim: true, maxlength: 100, default: '' },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    rows: { type: [rowSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = model('SizeChart', sizeChartSchema);
