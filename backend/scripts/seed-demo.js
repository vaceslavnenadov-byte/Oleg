// Демонстрационная активность: покупатели, заказы за последние 30 дней, доставки, отзывы, подписки.
// Нужна, чтобы статистика, рейтинги и «Для вас» не были пустыми при показе проекта.
// Запуск (после npm.cmd run seed): npm.cmd run seed:demo
const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('../config/db');
const { User, Product, Variant, Cart, Order, Review, Team } = require('../models');
const orders = require('../services/orders');
const reviews = require('../services/reviews');

const DAY = 24 * 60 * 60 * 1000;
const COMMENTS = [
  ['true', 5, 'Отличное качество, нашивки ровные. Размер полностью совпал с таблицей.'],
  ['true', 4, 'Хорошая ткань, носится приятно. Доставили быстро.'],
  ['small', 4, 'Качество отличное, но маломерит — берите на размер больше.'],
  ['large', 3, 'Сидит свободнее, чем ожидал. В остальном всё хорошо.'],
  ['true', 5, 'Цвета яркие, после стирки не полиняло. Рекомендую.'],
  ['small', 3, 'Плотная посадка, в плечах тесновато.'],
];

// Простой детерминированный генератор, чтобы результат повторялся
let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

(async () => {
  await connectDB();
  if (!(await Product.estimatedDocumentCount())) {
    console.log('Сначала заполните каталог: npm.cmd run seed');
    return;
  }
  const products = await Product.find({ isActive: true, dropOnly: false }).lean();
  const popular = products.filter((p) => p.category === 'jersey' || p.category === 'sneakers');
  const teams = await Team.find().lean();
  const address = { city: 'Москва', street: 'ул. Баскетбольная, д. 1', zip: '101000', recipient: 'Демо Покупатель', phone: '+7 900 000-00-00' };
  let created = 0;
  let reviewed = 0;

  for (let u = 1; u <= 8; u += 1) {
    const email = `buyer${u}@hoopmarket.local`;
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        email,
        name: `Покупатель ${u}`,
        password: await bcrypt.hash('Demo12345', 10),
        balance: 500000,
        favoriteTeams: [pick(teams)._id],
        savedSizes: { apparel: pick(['M', 'L', 'XL']), shoesUS: pick(['9', '10', '11']) },
      });
    }
    for (let k = 0; k < 4; k += 1) {
      const product = rnd() < 0.6 ? pick(popular) : pick(products);
      const variant = await Variant.findOne({ productId: product._id, stock: { $gt: 2 } });
      if (!variant) continue;
      await Cart.updateOne({ userId: user._id }, { $set: { items: [{ variantId: variant._id, quantity: 1 }], lockedAt: null } }, { upsert: true });
      let order;
      try {
        ({ order } = await orders.checkout(await User.findById(user._id), { address }));
      } catch (err) {
        console.log('Пропуск заказа:', err.message);
        continue;
      }
      created += 1;
      // Распределяем заказы по последним 30 дням и продвигаем по статусам
      const at = new Date(Date.now() - Math.floor(rnd() * 30) * DAY - Math.floor(rnd() * DAY));
      const steps = rnd() < 0.7 ? ['assembling', 'shipped', 'delivered'] : rnd() < 0.5 ? ['assembling'] : [];
      for (const s of steps) await orders.adminSetStatus(order._id, s);
      await Order.collection.updateOne({ _id: order._id }, { $set: { createdAt: at, 'statusHistory.$[].at': at } });
      // Отзыв на полученный товар
      if (steps.includes('delivered') && rnd() < 0.8 && !(await Review.exists({ userId: user._id, productId: product._id }))) {
        const [sizeFit, rating, comment] = pick(COMMENTS);
        await Review.create({ userId: user._id, productId: product._id, orderId: order._id, rating, sizeFit, size: variant.size, comment });
        await reviews.recalcRating(product._id);
        reviewed += 1;
      }
    }
  }
  console.log(`Готово: заказов ${created}, отзывов ${reviewed}. Демо-покупатели buyer1…buyer8@hoopmarket.local, пароль Demo12345.`);
})()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB().catch(() => {}));
