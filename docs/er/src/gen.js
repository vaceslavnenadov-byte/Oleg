// Генерация PlantUML-описаний схемы (английская с типами и русская) из spec.js
const fs = require('fs');
const { entities, relations } = require('./spec');

const shortType = (t) => {
  if (t.startsWith('Enum(') && t.length > 26) return 'Enum';
  if (t.startsWith('Object{')) return 'Object';
  return t.replace(/ «.*»/, '');
};

const COLORS = { 'Пользователи': '#FFF3E0', 'Каталог': '#E3F2FD', 'Покупки': '#E8F5E9', 'Перепродажа и релизы': '#F3E5F5', 'Активность': '#FFFDE7', 'Служебные': '#F5F5F5' };

function build(lang, only = null, refs = []) {
  const out = ['@startuml', 'skinparam dpi 150', 'skinparam shadowing false', 'skinparam linetype polyline', 'skinparam nodesep 70', 'skinparam ranksep 90',
    'skinparam defaultFontName DejaVu Sans', 'skinparam classFontStyle bold', 'skinparam classAttributeFontSize 12', 'skinparam classFontSize 14',
    'skinparam ArrowColor #333333', 'skinparam class {', '  BorderColor #333333', '  HeaderBackgroundColor #EEEEEE', '}', 'hide methods', 'hide stereotypes'];
  const shown = only ? entities.filter((e) => only.includes(e.key) || refs.includes(e.key)) : entities;
  const keys = new Set(shown.map((e) => e.key));
  for (const e of shown) {
    const title = lang === 'en' ? e.en : e.ru;
    const isRef = refs.includes(e.key);
    // Сущности из других подсистем показываются свёрнуто (только ключ), серым
    out.push(`entity "${title}" as ${e.key} ${isRef ? '#FAFAFA;line.dashed' : COLORS[e.group] || ''} {`);
    const pk = e.fields.filter((x) => x.pk);
    const rest = isRef ? [] : e.fields.filter((x) => !x.pk);
    const line = (x, isPk) => {
      const name = lang === 'en' ? x.en : x.ru;
      const label = isPk ? `<u>${name}</u>` : name;
      if (lang === 'en') return `  ${x.req ? '* ' : ''}${label} : ${shortType(x.type)}${x.fk ? ' <<FK>>' : ''}${x.uq && !isPk ? ' <<UQ>>' : ''}`;
      return `  ${label}${x.fk ? ' (FK)' : ''}`;
    };
    pk.forEach((x) => out.push(line(x, true)));
    out.push('  --');
    rest.forEach((x) => out.push(line(x, false)));
    out.push('}');
  }
  for (const [a, b, kind] of relations) if (keys.has(a) && keys.has(b) && !(refs.includes(a) && refs.includes(b))) out.push(`${a} ${kind} ${b}`);
  out.push('@enduml');
  return out.join('\n');
}

const PARTS = [
  ['1-users-catalog', ['users', 'user_favorite_teams', 'user_favorite_players', 'teams', 'players', 'products', 'variants', 'size_charts', 'size_chart_rows'], []],
  ['2-purchases', ['carts', 'cart_items', 'orders', 'order_items', 'order_status_history', 'promo_codes', 'promo_code_uses'], ['users', 'products', 'variants', 'teams', 'resale_listings', 'drops']],
  ['3-resale-drops', ['resale_listings', 'drops', 'drop_entries', 'drop_winners'], ['users', 'products', 'variants', 'orders', 'order_items']],
  ['4-activity-service', ['reviews', 'favorites', 'stock_alerts', 'transactions', 'notifications', 'admin_actions', 'banners', 'counters'], ['users', 'products', 'variants', 'orders']],
];
module.exports.PARTS = PARTS;
fs.writeFileSync('er-en.puml', build('en'));
fs.writeFileSync('er-ru.puml', build('ru'));
for (const [name, only, refs] of PARTS) {
  fs.writeFileSync(`er-${name}-en.puml`, build('en', only, refs));
  fs.writeFileSync(`er-${name}-ru.puml`, build('ru', only, refs));
}
console.log('ok');
