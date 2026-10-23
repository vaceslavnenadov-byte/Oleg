// Журнал действий администраторов: что изменено, кем, значения «было» и «стало»
const { Schema, model } = require('mongoose');

const adminActionSchema = new Schema(
  {
    adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    adminEmail: { type: String, default: '' },
    action: { type: String, required: true }, // create | update | delete | approve | reject | block | ...
    entity: { type: String, required: true }, // product | variant | team | ...
    entityId: { type: Schema.Types.ObjectId, default: null },
    summary: { type: String, maxlength: 300, default: '' },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

adminActionSchema.index({ createdAt: -1 });
adminActionSchema.index({ entity: 1, entityId: 1 });

module.exports = model('AdminAction', adminActionSchema);
