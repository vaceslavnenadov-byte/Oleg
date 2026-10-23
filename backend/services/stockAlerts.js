// Уведомления о поступлении размера
const { StockAlert, Variant, Product } = require('../models');
const notify = require('./notify');

// Вызывается, когда остаток размера вырос с нуля: уведомляем подписчиков и удаляем подписки
async function notifyRestock(variantId) {
  const variant = await Variant.findById(variantId).lean();
  if (!variant || variant.stock <= 0) return 0;
  const product = await Product.findById(variant.productId).select('title category').lean();
  const alerts = await StockAlert.find({ variantId }).lean();
  for (const a of alerts) {
    const size = product && product.category === 'sneakers' ? `US ${variant.size}` : variant.size;
    await notify.send(a.userId, {
      type: 'restock',
      title: 'Размер снова в наличии',
      text: `${product ? product.title : 'Товар'}, размер ${size}`,
      link: `#/product/${variant.productId}`,
    });
  }
  await StockAlert.deleteMany({ _id: { $in: alerts.map((a) => a._id) } });
  return alerts.length;
}

module.exports = { notifyRestock };
