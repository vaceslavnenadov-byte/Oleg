// Уведомления: запись в базу и доставка в реальном времени (Server-Sent Events)
const Notification = require('../models/Notification');
const User = require('../models/User');

// userId → множество открытых SSE-соединений (вкладок)
const clients = new Map();
const MAX_CONNECTIONS_PER_USER = 5;
const HEARTBEAT_MS = 25000;

function write(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    /* соединение уже закрыто */
  }
}

// Подключение SSE: вызывается из маршрута /api/notifications/stream
function subscribe(req, res) {
  const userId = String(req.user._id);
  const tokenVersion = req.user.tokenVersion;
  const set = clients.get(userId) || new Set();
  // Старые соединения закрываются, если вкладок слишком много
  while (set.size >= MAX_CONNECTIONS_PER_USER) {
    const oldest = set.values().next().value;
    set.delete(oldest);
    oldest.end();
  }
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  set.add(res);
  clients.set(userId, set);

  // Пульс + повторная проверка по базе: заблокированный или сменивший пароль пользователь отключается
  const timer = setInterval(async () => {
    try {
      const u = await User.findById(userId).select('isBlocked tokenVersion').lean();
      if (!u || u.isBlocked || u.tokenVersion !== tokenVersion) {
        write(res, 'logout', {});
        res.end();
        return;
      }
      res.write(': ping\n\n');
    } catch {
      /* база временно недоступна — попробуем на следующем пульсе */
    }
  }, HEARTBEAT_MS);
  timer.unref();

  req.on('close', () => {
    clearInterval(timer);
    set.delete(res);
    if (!set.size) clients.delete(userId);
  });
  return res;
}

// Отправить уведомление пользователю: сохраняется всегда, в реальном времени — если он онлайн
async function send(userId, { type, title, text = '', link = '' }) {
  try {
    const doc = await Notification.create({ userId, type, title, text: String(text).slice(0, 500), link });
    const set = clients.get(String(userId));
    if (set) {
      const payload = { id: doc._id, type, title, text: doc.text, link, createdAt: doc.createdAt };
      for (const res of set) write(res, 'notification', payload);
    }
    return doc;
  } catch (err) {
    // Уведомление не должно ломать основную операцию (заказ, оплату)
    console.error('Не удалось отправить уведомление:', err.message);
    return null;
  }
}

// Событие для всех подключённых (например, начало приёма заявок на релиз)
function broadcast(event, data) {
  for (const set of clients.values()) for (const res of set) write(res, 'broadcast', { event, ...data });
}

const onlineCount = () => clients.size;

module.exports = { send, broadcast, subscribe, onlineCount };
