// Счётчики для человекочитаемых номеров (номер заказа HM-000001)
const { Schema, model } = require('mongoose');

const counterSchema = new Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

counterSchema.statics.next = async function next(name) {
  const doc = await this.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return doc.seq;
};

module.exports = model('Counter', counterSchema);
