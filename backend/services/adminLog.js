// Запись действий администратора с полями «было» и «стало»
const { AdminAction } = require('../models');

// Служебные поля не нужны в журнале
const SKIP = new Set(['_id', '__v', 'createdAt', 'updatedAt', 'password', 'tokenVersion']);

function plain(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  for (const k of Object.keys(obj)) if (SKIP.has(k)) delete obj[k];
  return JSON.parse(JSON.stringify(obj));
}

// Оставляем только изменившиеся поля, чтобы журнал был читаемым
function diff(before, after) {
  if (!before || !after) return { before, after };
  const b = {};
  const a = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      b[key] = before[key] === undefined ? null : before[key];
      a[key] = after[key] === undefined ? null : after[key];
    }
  }
  return { before: b, after: a };
}

async function log(req, { action, entity, entityId = null, summary = '', before = null, after = null }) {
  const changes = diff(plain(before), plain(after));
  await AdminAction.create({
    adminId: req.user._id,
    adminEmail: req.user.email,
    action,
    entity,
    entityId,
    summary,
    before: changes.before,
    after: changes.after,
    ip: req.ip || '',
  });
}

module.exports = { log, plain, diff };
