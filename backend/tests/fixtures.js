// Небольшой набор тестовых данных: команды, игроки, товары с вариантами
const { Team, Player, Product, Variant, SizeChart } = require('../models');

let skuCounter = 0;

async function makeProduct(data, sizes = { M: 5, L: 5 }) {
  const product = await Product.create({ brand: 'Nike', price: 5000, ...data });
  const variants = [];
  for (const [size, stock] of Object.entries(sizes)) {
    skuCounter += 1;
    variants.push(await Variant.create({ productId: product._id, size, stock, sku: `T-${skuCounter}-${Date.now()}` }));
  }
  return { product, variants };
}

async function seedBasic() {
  const lakers = await Team.create({ name: 'Lakers', city: 'Los Angeles', slug: 'los-angeles-lakers', abbr: 'LAL', conference: 'West', division: 'Pacific', colors: { primary: '#552583', secondary: '#FDB927' } });
  const celtics = await Team.create({ name: 'Celtics', city: 'Boston', slug: 'boston-celtics', abbr: 'BOS', conference: 'East', division: 'Atlantic', colors: { primary: '#007A33', secondary: '#BA9653' } });
  const james = await Player.create({ name: 'LeBron James', slug: 'lebron-james', teamId: lakers._id, number: 23, position: 'SF' });
  const tatum = await Player.create({ name: 'Jayson Tatum', slug: 'jayson-tatum', teamId: celtics._id, number: 0, position: 'SF' });
  const davis = await Player.create({ name: 'Anthony Davis', slug: 'anthony-davis', teamId: lakers._id, number: 3, position: 'PF' });

  const p = {};
  p.jerseyLal = await makeProduct({ title: 'Джерси LeBron James Swingman Home', category: 'jersey', subcategory: 'club', teamId: lakers._id, playerId: james._id, edition: 'swingman', kit: 'home', price: 9990, oldPrice: 11990, personalizable: true, soldCount: 50 }, { M: 0, L: 3, XL: 1 });
  p.jerseyAuth = await makeProduct({ title: 'Джерси Anthony Davis Authentic Home', category: 'jersey', subcategory: 'club', teamId: lakers._id, playerId: davis._id, edition: 'authentic', kit: 'home', price: 19990, soldCount: 10, personalizable: true }, { 44: 2, 48: 2 });
  p.shortsLal = await makeProduct({ title: 'Шорты Lakers Swingman Home', category: 'shorts', teamId: lakers._id, edition: 'swingman', kit: 'home', price: 4990, soldCount: 30 }, { M: 4, L: 4 });
  p.jerseyBos = await makeProduct({ title: 'Джерси Jayson Tatum Replica Away', category: 'jersey', subcategory: 'club', teamId: celtics._id, playerId: tatum._id, edition: 'replica', kit: 'away', price: 5990, brand: 'Nike', soldCount: 70 }, { S: 2, M: 2 });
  p.allstar = await makeProduct({ title: 'Джерси All-Star Tatum', category: 'allstar', playerId: tatum._id, edition: 'swingman', isAllStar: true, price: 8990, oldPrice: 9990, brand: 'Jordan', soldCount: 5 }, { L: 1 });
  p.sneakers = await makeProduct({ title: 'Кроссовки LeBron 22', category: 'sneakers', subcategory: 'game', playerId: james._id, teamId: lakers._id, price: 18990, gender: 'unisex', soldCount: 20 }, { 9: 2, '9.5': 0, 10: 3 });
  p.hidden = await makeProduct({ title: 'Скрытый товар', category: 'tshirt', price: 1000, isActive: false }, { M: 5 });
  p.drop = await makeProduct({ title: 'Лимитированный релиз', category: 'sneakers', price: 25000, dropOnly: true }, { 10: 5 });

  await SizeChart.create({ category: 'jersey', title: 'Джерси', rows: [{ size: 'M', chest: 100, length: 74 }] });
  return { teams: { lakers, celtics }, players: { james, tatum, davis }, p };
}

module.exports = { seedBasic, makeProduct };
