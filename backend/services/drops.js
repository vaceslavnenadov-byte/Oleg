// Розыгрыши релизов: открытие приёма заявок, розыгрыш криптостойким генератором,
// резерв остатка для победителей, истечение права покупки через 24 часа
const crypto = require('crypto');
const { Drop, Variant, Product, User } = require('../models');
const { RULES } = require('../config/constants');
const notify = require('./notify');

const HOUR = 60 * 60 * 1000;
const buyDeadline = (drop) => new Date(new Date(drop.drawAt).getTime() + RULES.DROP_BUY_HOURS * HOUR);

// Этап розыгрыша по времени (статус в базе обновляет планировщик)
function phase(drop, now = new Date()) {
  if (drop.status === 'drawn') return 'drawn';
  if (now < drop.startsAt) return 'upcoming';
  if (now < drop.endsAt) return 'open';
  return 'closed'; // приём закрыт, ждём розыгрыша
}

// Перемешивание Фишера — Йетса на crypto.randomInt (криптостойкий генератор)
function secureShuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Открытие приёма заявок и уведомление подписчиков команды/игрока
async function openDue(now = new Date()) {
  const due = await Drop.find({ status: 'upcoming', startsAt: { $lte: now } }).lean();
  let opened = 0;
  for (const d of due) {
    const r = await Drop.updateOne({ _id: d._id, status: 'upcoming' }, { $set: { status: 'open' } });
    if (r.modifiedCount !== 1) continue; // уже открыт другим процессом
    opened += 1;
    const product = await Product.findById(d.productId).select('title teamId playerId').lean();
    const or = [];
    if (product && product.teamId) or.push({ favoriteTeams: product.teamId });
    if (product && product.playerId) or.push({ favoritePlayers: product.playerId });
    if (or.length) {
      const users = await User.find({ $or: or, isBlocked: false }).select('_id').lean();
      for (const u of users) {
        await notify.send(u._id, { type: 'drop_open', title: 'Начался приём заявок на релиз', text: d.title || (product && product.title) || '', link: '#/drops' });
      }
    }
    notify.broadcast('drop_open', { dropId: String(d._id), title: d.title || (product && product.title) || '' });
  }
  return opened;
}

// Розыгрыш: победители выбираются случайно; каждому резервируется одна штука выбранного размера.
// Если размер закончился, право переходит следующему участнику в случайном порядке.
async function draw(dropId) {
  const drop = await Drop.findById(dropId).lean();
  if (!drop || drop.status === 'drawn') return null;
  const order = secureShuffle(drop.entries);
  const winners = [];
  const reserved = [];
  for (const entry of order) {
    if (winners.length >= drop.winnersCount) break;
    const r = await Variant.updateOne({ _id: entry.variantId, stock: { $gte: 1 } }, { $inc: { stock: -1 } });
    if (r.modifiedCount === 1) {
      reserved.push(entry.variantId);
      winners.push({ userId: entry.userId, variantId: entry.variantId, size: entry.size, status: 'won' });
    }
  }
  // Фиксация результата условным обновлением: розыгрыш проводится ровно один раз
  const saved = await Drop.findOneAndUpdate(
    { _id: drop._id, status: { $ne: 'drawn' } },
    { $set: { status: 'drawn', winners, drawnAt: new Date() } },
    { new: true }
  ).lean();
  if (!saved) {
    for (const variantId of reserved) await Variant.updateOne({ _id: variantId }, { $inc: { stock: 1 } });
    return null;
  }
  const product = await Product.findById(drop.productId).select('title').lean();
  const title = drop.title || (product && product.title) || 'релиз';
  const winnerIds = new Set(winners.map((w) => String(w.userId)));
  for (const w of winners) {
    await notify.send(w.userId, {
      type: 'drop_win',
      title: 'Вы выиграли право на покупку!',
      text: `${title}, размер ${w.size}. Купить по обычной цене можно в течение ${RULES.DROP_BUY_HOURS} часов.`,
      link: `#/product/${drop.productId}`,
    });
  }
  for (const e of drop.entries) {
    if (!winnerIds.has(String(e.userId))) {
      await notify.send(e.userId, { type: 'drop_lose', title: 'Розыгрыш завершён', text: `${title}: в этот раз не повезло.`, link: '#/drops' });
    }
  }
  return saved;
}

async function drawDue(now = new Date()) {
  const due = await Drop.find({ status: { $ne: 'drawn' }, drawAt: { $lte: now } }).select('_id').lean();
  let drawn = 0;
  for (const d of due) if (await draw(d._id)) drawn += 1;
  return drawn;
}

// Истечение права покупки: резерв возвращается в остаток
async function expireDue(now = new Date()) {
  const drops = await Drop.find({ status: 'drawn', drawAt: { $lte: new Date(now.getTime() - RULES.DROP_BUY_HOURS * HOUR) }, 'winners.status': 'won' }).lean();
  let expired = 0;
  for (const d of drops) {
    for (const w of d.winners.filter((x) => x.status === 'won')) {
      const r = await Drop.updateOne(
        { _id: d._id, winners: { $elemMatch: { userId: w.userId, status: 'won' } } },
        { $set: { 'winners.$.status': 'expired' } }
      );
      if (r.modifiedCount === 1) {
        await Variant.updateOne({ _id: w.variantId }, { $inc: { stock: 1 } });
        expired += 1;
      }
    }
  }
  return expired;
}

async function tick(now = new Date()) {
  await openDue(now);
  await drawDue(now);
  await expireDue(now);
}

// Планировщик: проверка каждые 15 секунд
let timer = null;
function startScheduler(intervalMs = 15000) {
  if (timer) return;
  const run = () => tick().catch((err) => console.error('Ошибка планировщика розыгрышей:', err.message));
  run();
  timer = setInterval(run, intervalMs);
  timer.unref();
}

module.exports = { phase, secureShuffle, openDue, draw, drawDue, expireDue, tick, startScheduler, buyDeadline };
