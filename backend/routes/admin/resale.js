// Администратор: проверка подлинности объявлений перепродажи
const express = require('express');
const { ResaleListing } = require('../../models');
const v = require('../../utils/validate');
const { conflict } = require('../../utils/httpError');
const resale = require('../../services/resale');
const adminLog = require('../../services/adminLog');
const notify = require('../../services/notify');

const router = express.Router();

// GET /api/admin/resale?authStatus=pending — очередь на проверку
router.get('/', async (req, res) => {
  const authStatus = v.oneOf(req.query.authStatus, 'статус проверки', ['pending', 'approved', 'rejected'], { optional: true }) || 'pending';
  const page = v.int(req.query.page, 'страница', { min: 1, max: 1000, optional: true }) || 1;
  const limit = 20;
  const filter = { authStatus };
  const [total, list] = await Promise.all([
    ResaleListing.countDocuments(filter),
    ResaleListing.find(filter).sort({ createdAt: authStatus === 'pending' ? 1 : -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  res.json({ items: await resale.listingViews(list, { isOwnerOf: () => true }), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// POST /api/admin/resale/:id/auth { decision: approve|reject, comment }
router.post('/:id/auth', async (req, res) => {
  const body = v.obj(req.body, 'тело запроса');
  const decision = v.oneOf(body.decision, 'решение', ['approve', 'reject']);
  const comment = v.str(body.comment, 'комментарий', { max: 500, optional: true });
  if (decision === 'reject' && comment.length < 5) {
    return res.status(400).json({ error: 'Укажите причину отклонения (не короче 5 символов)' });
  }
  const id = v.objectId(req.params.id);
  const before = await ResaleListing.findById(id).lean();
  // Решение принимается только по объявлению, которое ещё ждёт проверки
  const listing = await ResaleListing.findOneAndUpdate(
    { _id: id, authStatus: 'pending', status: 'moderation' },
    {
      $set: {
        authStatus: decision === 'approve' ? 'approved' : 'rejected',
        status: decision === 'approve' ? 'active' : 'cancelled',
        authComment: comment,
        authCheckedBy: req.user._id,
        authCheckedAt: new Date(),
      },
    },
    { new: true }
  ).lean();
  if (!listing) throw conflict('Объявление уже проверено или снято продавцом');
  await adminLog.log(req, {
    action: decision,
    entity: 'resaleListing',
    entityId: listing._id,
    summary: `${decision === 'approve' ? 'Подлинность подтверждена' : 'Отклонено'}: ${listing.title}`,
    before,
    after: listing,
  });
  await notify.send(listing.sellerId, {
    type: 'resale_auth',
    title: decision === 'approve' ? 'Подлинность подтверждена' : 'Объявление отклонено',
    text: decision === 'approve' ? `«${listing.title}» опубликовано на витрине.` : `«${listing.title}»: ${comment}`,
    link: decision === 'approve' ? `#/resale/${listing._id}` : '#/profile?tab=resale',
  });
  res.json({ ok: true, authStatus: listing.authStatus });
});

module.exports = router;
