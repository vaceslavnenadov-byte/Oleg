// Администратор: баннеры главной страницы
const express = require('express');
const { Banner } = require('../../models');
const v = require('../../utils/validate');
const { notFound } = require('../../utils/httpError');
const { imagesUpload, saveImages, removeImages } = require('../../middleware/upload');
const adminLog = require('../../services/adminLog');

const router = express.Router();

function parseBanner(body, partial) {
  const b = v.obj(body, 'тело запроса');
  const d = {};
  const has = (k) => !partial || b[k] !== undefined;
  if (has('title')) d.title = v.str(b.title, 'заголовок', { min: 2, max: 80 });
  if (has('subtitle')) d.subtitle = v.str(b.subtitle, 'подзаголовок', { max: 200, optional: true });
  if (has('link')) d.link = v.str(b.link, 'ссылка', { max: 300, pattern: /^#\/[\w\-/?=&%.,:]*$/ });
  if (has('buttonText')) d.buttonText = v.str(b.buttonText, 'текст кнопки', { min: 2, max: 30 });
  if (has('color')) d.color = v.str(b.color, 'цвет', { pattern: /^#[0-9a-fA-F]{6}$/, max: 7 });
  if (has('order')) d.order = v.int(b.order, 'порядок', { min: 0, max: 1000, optional: true }) || 0;
  if (has('isActive')) d.isActive = v.bool(b.isActive, 'показывать', { optional: true }) !== false;
  return d;
}

router.get('/', async (req, res) => {
  res.json({ items: await Banner.find().sort({ order: 1, createdAt: -1 }).lean() });
});

router.post('/', async (req, res) => {
  const banner = await Banner.create(parseBanner(req.body, false));
  await adminLog.log(req, { action: 'create', entity: 'banner', entityId: banner._id, summary: `Создан баннер: ${banner.title}`, after: banner });
  res.status(201).json({ id: banner._id });
});

router.patch('/:id', async (req, res) => {
  const banner = await Banner.findById(v.objectId(req.params.id));
  if (!banner) throw notFound('Баннер не найден');
  const before = banner.toObject();
  Object.assign(banner, parseBanner(req.body, true));
  await banner.save();
  await adminLog.log(req, { action: 'update', entity: 'banner', entityId: banner._id, summary: `Изменён баннер: ${banner.title}`, before, after: banner });
  res.json({ ok: true });
});

// POST /api/admin/banners/:id/image — фоновое изображение баннера
router.post('/:id/image', imagesUpload('image', 1), async (req, res) => {
  const banner = await Banner.findById(v.objectId(req.params.id));
  if (!banner) throw notFound('Баннер не найден');
  const before = banner.toObject();
  const [image] = await saveImages(req.files, 'banners');
  if (banner.image) await removeImages([banner.image]);
  banner.image = image || '';
  await banner.save();
  await adminLog.log(req, { action: 'update', entity: 'banner', entityId: banner._id, summary: `Новое изображение баннера: ${banner.title}`, before, after: banner });
  res.json({ image: banner.image });
});

router.delete('/:id', async (req, res) => {
  const banner = await Banner.findById(v.objectId(req.params.id)).lean();
  if (!banner) throw notFound('Баннер не найден');
  await Banner.deleteOne({ _id: banner._id });
  if (banner.image) await removeImages([banner.image]);
  await adminLog.log(req, { action: 'delete', entity: 'banner', entityId: banner._id, summary: `Удалён баннер: ${banner.title}`, before: banner });
  res.json({ ok: true });
});

module.exports = router;
