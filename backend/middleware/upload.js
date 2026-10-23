// Загрузка фото: память → проверка сигнатуры → запись со случайным именем
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');
const { RULES } = require('../config/constants');
const { badRequest } = require('../utils/httpError');

const UPLOADS_ROOT = path.join(__dirname, '..', '..', 'uploads');
const ALLOWED_DIRS = ['products', 'resale', 'reviews', 'banners'];

// Определяем тип файла по первым байтам, а не по имени и заголовку Content-Type
function detectImageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// multer держит файлы в памяти до проверки — на диск попадают только настоящие картинки
function imagesUpload(field, maxCount) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: RULES.UPLOAD_MAX_BYTES, files: maxCount, fields: 30 },
  }).array(field, maxCount);
}

// Сохраняем проверенные файлы и возвращаем публичные пути
async function saveImages(files, dir) {
  if (!ALLOWED_DIRS.includes(dir)) throw new Error('Недопустимая папка загрузки');
  const list = files || [];
  const checked = list.map((f) => {
    const ext = detectImageType(f.buffer);
    if (!ext) throw badRequest(`Файл «${f.originalname}» не является изображением JPEG, PNG или WebP`);
    return { buffer: f.buffer, ext };
  });
  const target = path.join(UPLOADS_ROOT, dir);
  await fs.mkdir(target, { recursive: true });
  const saved = [];
  for (const f of checked) {
    const name = `${crypto.randomBytes(16).toString('hex')}.${f.ext}`;
    await fs.writeFile(path.join(target, name), f.buffer);
    saved.push(`/uploads/${dir}/${name}`);
  }
  return saved;
}

// Удаление ранее загруженных файлов (например, при откате)
async function removeImages(paths) {
  for (const p of paths || []) {
    if (typeof p !== 'string' || !p.startsWith('/uploads/')) continue;
    const full = path.join(UPLOADS_ROOT, p.replace('/uploads/', ''));
    if (!full.startsWith(UPLOADS_ROOT)) continue;
    await fs.unlink(full).catch(() => {});
  }
}

module.exports = { imagesUpload, saveImages, removeImages, detectImageType, UPLOADS_ROOT };
