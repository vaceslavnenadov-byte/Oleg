// Генерация простых PNG-картинок для демонстрационных объявлений (без внешних библиотек).
// Рисуется «фото» вещи: фон, силуэт майки в цветах команды и полосы — собственная заглушка.
const zlib = require('zlib');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

function crc32(buf) {
  let c;
  const table = crc32.table || (crc32.table = Array.from({ length: 256 }, (_, n) => {
    c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// variant: 0 — спереди, 1 — бирка крупно, 2 — шов/номер
function jerseyPng(primary, secondary, variant = 0, size = 320) {
  const [pr, pg, pb] = hex(primary);
  const [sr, sg, sb] = hex(secondary);
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = [0];
    for (let x = 0; x < size; x += 1) {
      const nx = x / size;
      const ny = y / size;
      let rgb = [30 + (y % 40 < 2 ? 6 : 0), 38, 51]; // фон-«стол»
      if (variant === 0) {
        // силуэт майки
        const inBody = nx > 0.22 && nx < 0.78 && ny > 0.28 && ny < 0.92;
        const inShoulders = ny > 0.1 && ny <= 0.28 && ((nx > 0.3 && nx < 0.42) || (nx > 0.58 && nx < 0.7));
        const neck = ny < 0.3 && Math.hypot(nx - 0.5, ny - 0.1) < 0.12;
        if ((inBody || inShoulders) && !neck) rgb = [pr, pg, pb];
        const edge = (inBody && (nx < 0.25 || nx > 0.75 || ny > 0.89)) || (inShoulders && (nx < 0.33 || nx > 0.67));
        if (edge && !neck) rgb = [sr, sg, sb];
        // «номер» прямоугольниками
        if (ny > 0.45 && ny < 0.75 && ((nx > 0.38 && nx < 0.46) || (nx > 0.54 && nx < 0.62))) rgb = [sr, sg, sb];
      } else if (variant === 1) {
        // бирка: светлый прямоугольник с полосами текста
        rgb = [pr, pg, pb];
        if (nx > 0.2 && nx < 0.8 && ny > 0.25 && ny < 0.75) {
          rgb = [235, 235, 230];
          if (ny > 0.35 && ny < 0.65 && Math.floor(ny * 30) % 3 === 0 && nx > 0.28 && nx < 0.72) rgb = [60, 60, 60];
        }
      } else {
        // крупный план ткани с прошитым номером
        const mesh = (x % 8 < 2 || y % 8 < 2) ? 0.85 : 1;
        rgb = [pr * mesh, pg * mesh, pb * mesh].map(Math.round);
        if (nx > 0.3 && nx < 0.7 && ny > 0.2 && ny < 0.8) {
          rgb = [sr, sg, sb];
          if ((Math.abs(nx - 0.3) < 0.015 || Math.abs(nx - 0.7) < 0.015) && Math.floor(y / 6) % 2 === 0) rgb = [255, 255, 255];
        }
      }
      row.push(...rgb);
    }
    rows.push(Buffer.from(row));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Сохраняет три фото в uploads/resale и возвращает публичные пути
function saveDemoPhotos(primary, secondary) {
  const dir = path.join(__dirname, '..', '..', 'uploads', 'resale');
  fs.mkdirSync(dir, { recursive: true });
  return [0, 1, 2].map((variant) => {
    const name = crypto.randomBytes(16).toString('hex') + '.png';
    fs.writeFileSync(path.join(dir, name), jerseyPng(primary, secondary, variant));
    return `/uploads/resale/${name}`;
  });
}

module.exports = { jerseyPng, saveDemoPhotos };
