// Справочные данные для наполнения базы.
// Названия команд и имена игроков — только характеристики товаров (как в любом каталоге).
// Составы ориентировочные, на начало сезона 2025-26; номера могут отличаться от фактических.

// [город, название, slug, аббревиатура, конференция, дивизион, основной цвет, дополнительный цвет, игроки]
// игрок: [имя, slug, номер, позиция]
const TEAMS = [
  // ---------- Восточная конференция ----------
  ['Boston', 'Celtics', 'boston-celtics', 'BOS', 'East', 'Atlantic', '#007A33', '#BA9653', [
    ['Jayson Tatum', 'jayson-tatum', 0, 'SF'], ['Jaylen Brown', 'jaylen-brown', 7, 'SG'],
    ['Derrick White', 'derrick-white', 9, 'SG'], ['Payton Pritchard', 'payton-pritchard', 11, 'PG']]],
  ['Brooklyn', 'Nets', 'brooklyn-nets', 'BKN', 'East', 'Atlantic', '#2A2A2A', '#FFFFFF', [
    ['Cam Thomas', 'cam-thomas', 24, 'SG'], ['Nic Claxton', 'nic-claxton', 33, 'C'],
    ['Noah Clowney', 'noah-clowney', 21, 'PF']]],
  ['New York', 'Knicks', 'new-york-knicks', 'NYK', 'East', 'Atlantic', '#006BB6', '#F58426', [
    ['Jalen Brunson', 'jalen-brunson', 11, 'PG'], ['Karl-Anthony Towns', 'karl-anthony-towns', 32, 'C'],
    ['Mikal Bridges', 'mikal-bridges', 25, 'SF'], ['OG Anunoby', 'og-anunoby', 8, 'SF']]],
  ['Philadelphia', '76ers', 'philadelphia-76ers', 'PHI', 'East', 'Atlantic', '#006BB6', '#ED174C', [
    ['Joel Embiid', 'joel-embiid', 21, 'C'], ['Tyrese Maxey', 'tyrese-maxey', 0, 'PG'],
    ['Paul George', 'paul-george', 8, 'SF']]],
  ['Toronto', 'Raptors', 'toronto-raptors', 'TOR', 'East', 'Atlantic', '#CE1141', '#2A2A2A', [
    ['Scottie Barnes', 'scottie-barnes', 4, 'PF'], ['RJ Barrett', 'rj-barrett', 9, 'SF'],
    ['Immanuel Quickley', 'immanuel-quickley', 5, 'PG'], ['Brandon Ingram', 'brandon-ingram', 3, 'SF']]],
  ['Chicago', 'Bulls', 'chicago-bulls', 'CHI', 'East', 'Central', '#CE1141', '#2A2A2A', [
    ['Josh Giddey', 'josh-giddey', 3, 'PG'], ['Coby White', 'coby-white', 0, 'SG'],
    ['Nikola Vucevic', 'nikola-vucevic', 9, 'C'], ['Matas Buzelis', 'matas-buzelis', 14, 'SF']]],
  ['Cleveland', 'Cavaliers', 'cleveland-cavaliers', 'CLE', 'East', 'Central', '#860038', '#FDBB30', [
    ['Donovan Mitchell', 'donovan-mitchell', 45, 'SG'], ['Darius Garland', 'darius-garland', 10, 'PG'],
    ['Evan Mobley', 'evan-mobley', 4, 'PF'], ['Jarrett Allen', 'jarrett-allen', 31, 'C']]],
  ['Detroit', 'Pistons', 'detroit-pistons', 'DET', 'East', 'Central', '#C8102E', '#1D42BA', [
    ['Cade Cunningham', 'cade-cunningham', 2, 'PG'], ['Jalen Duren', 'jalen-duren', 0, 'C'],
    ['Ausar Thompson', 'ausar-thompson', 9, 'SF']]],
  ['Indiana', 'Pacers', 'indiana-pacers', 'IND', 'East', 'Central', '#002D62', '#FDBB30', [
    ['Tyrese Haliburton', 'tyrese-haliburton', 0, 'PG'], ['Pascal Siakam', 'pascal-siakam', 43, 'PF'],
    ['Andrew Nembhard', 'andrew-nembhard', 2, 'PG']]],
  ['Milwaukee', 'Bucks', 'milwaukee-bucks', 'MIL', 'East', 'Central', '#00471B', '#EEE1C6', [
    ['Giannis Antetokounmpo', 'giannis-antetokounmpo', 34, 'PF'], ['Kyle Kuzma', 'kyle-kuzma', 18, 'PF'],
    ['Bobby Portis', 'bobby-portis', 9, 'PF']]],
  ['Atlanta', 'Hawks', 'atlanta-hawks', 'ATL', 'East', 'Southeast', '#E03A3E', '#C1D32F', [
    ['Trae Young', 'trae-young', 11, 'PG'], ['Jalen Johnson', 'jalen-johnson', 1, 'SF'],
    ['Dyson Daniels', 'dyson-daniels', 5, 'SG']]],
  ['Charlotte', 'Hornets', 'charlotte-hornets', 'CHA', 'East', 'Southeast', '#1D1160', '#00788C', [
    ['LaMelo Ball', 'lamelo-ball', 1, 'PG'], ['Brandon Miller', 'brandon-miller', 24, 'SF'],
    ['Miles Bridges', 'miles-bridges', 0, 'PF']]],
  ['Miami', 'Heat', 'miami-heat', 'MIA', 'East', 'Southeast', '#98002E', '#F9A01B', [
    ['Bam Adebayo', 'bam-adebayo', 13, 'C'], ['Tyler Herro', 'tyler-herro', 14, 'SG'],
    ['Andrew Wiggins', 'andrew-wiggins', 22, 'SF']]],
  ['Orlando', 'Magic', 'orlando-magic', 'ORL', 'East', 'Southeast', '#0077C0', '#C4CED4', [
    ['Paolo Banchero', 'paolo-banchero', 5, 'PF'], ['Franz Wagner', 'franz-wagner', 22, 'SF'],
    ['Jalen Suggs', 'jalen-suggs', 4, 'SG']]],
  ['Washington', 'Wizards', 'washington-wizards', 'WAS', 'East', 'Southeast', '#002B5C', '#E31837', [
    ['Alex Sarr', 'alex-sarr', 20, 'C'], ['Bilal Coulibaly', 'bilal-coulibaly', 0, 'SF'],
    ['Bub Carrington', 'bub-carrington', 8, 'PG']]],

  // ---------- Западная конференция ----------
  ['Denver', 'Nuggets', 'denver-nuggets', 'DEN', 'West', 'Northwest', '#0E2240', '#FEC524', [
    ['Nikola Jokic', 'nikola-jokic', 15, 'C'], ['Jamal Murray', 'jamal-murray', 27, 'PG'],
    ['Aaron Gordon', 'aaron-gordon', 32, 'PF'], ['Christian Braun', 'christian-braun', 0, 'SG']]],
  ['Minnesota', 'Timberwolves', 'minnesota-timberwolves', 'MIN', 'West', 'Northwest', '#0C2340', '#236192', [
    ['Anthony Edwards', 'anthony-edwards', 5, 'SG'], ['Julius Randle', 'julius-randle', 30, 'PF'],
    ['Rudy Gobert', 'rudy-gobert', 27, 'C']]],
  ['Oklahoma City', 'Thunder', 'oklahoma-city-thunder', 'OKC', 'West', 'Northwest', '#007AC1', '#EF3B24', [
    ['Shai Gilgeous-Alexander', 'shai-gilgeous-alexander', 2, 'PG'], ['Jalen Williams', 'jalen-williams', 8, 'SF'],
    ['Chet Holmgren', 'chet-holmgren', 7, 'C'], ['Luguentz Dort', 'luguentz-dort', 5, 'SG']]],
  ['Portland', 'Trail Blazers', 'portland-trail-blazers', 'POR', 'West', 'Northwest', '#E03A3E', '#2A2A2A', [
    ['Deni Avdija', 'deni-avdija', 8, 'SF'], ['Shaedon Sharpe', 'shaedon-sharpe', 17, 'SG'],
    ['Donovan Clingan', 'donovan-clingan', 23, 'C']]],
  ['Utah', 'Jazz', 'utah-jazz', 'UTA', 'West', 'Northwest', '#002B5C', '#F9A01B', [
    ['Lauri Markkanen', 'lauri-markkanen', 23, 'PF'], ['Keyonte George', 'keyonte-george', 3, 'PG'],
    ['Walker Kessler', 'walker-kessler', 24, 'C']]],
  ['Golden State', 'Warriors', 'golden-state-warriors', 'GSW', 'West', 'Pacific', '#1D428A', '#FFC72C', [
    ['Stephen Curry', 'stephen-curry', 30, 'PG'], ['Jimmy Butler', 'jimmy-butler', 10, 'SF'],
    ['Draymond Green', 'draymond-green', 23, 'PF']]],
  ['Los Angeles', 'Clippers', 'los-angeles-clippers', 'LAC', 'West', 'Pacific', '#C8102E', '#1D428A', [
    ['Kawhi Leonard', 'kawhi-leonard', 2, 'SF'], ['James Harden', 'james-harden', 1, 'PG'],
    ['Ivica Zubac', 'ivica-zubac', 40, 'C']]],
  ['Los Angeles', 'Lakers', 'los-angeles-lakers', 'LAL', 'West', 'Pacific', '#552583', '#FDB927', [
    ['LeBron James', 'lebron-james', 23, 'SF'], ['Luka Doncic', 'luka-doncic', 77, 'PG'],
    ['Austin Reaves', 'austin-reaves', 15, 'SG']]],
  ['Phoenix', 'Suns', 'phoenix-suns', 'PHX', 'West', 'Pacific', '#1D1160', '#E56020', [
    ['Devin Booker', 'devin-booker', 1, 'SG'], ['Jalen Green', 'jalen-green', 4, 'SG'],
    ['Dillon Brooks', 'dillon-brooks', 3, 'SF']]],
  ['Sacramento', 'Kings', 'sacramento-kings', 'SAC', 'West', 'Pacific', '#5A2D81', '#63727A', [
    ['Domantas Sabonis', 'domantas-sabonis', 11, 'C'], ['Zach LaVine', 'zach-lavine', 8, 'SG'],
    ['DeMar DeRozan', 'demar-derozan', 10, 'SF']]],
  ['Dallas', 'Mavericks', 'dallas-mavericks', 'DAL', 'West', 'Southwest', '#00538C', '#B8C4CA', [
    ['Anthony Davis', 'anthony-davis', 3, 'PF'], ['Kyrie Irving', 'kyrie-irving', 11, 'PG'],
    ['Klay Thompson', 'klay-thompson', 31, 'SG'], ['Cooper Flagg', 'cooper-flagg', 32, 'SF']]],
  ['Houston', 'Rockets', 'houston-rockets', 'HOU', 'West', 'Southwest', '#CE1141', '#C4CED4', [
    ['Kevin Durant', 'kevin-durant', 7, 'SF'], ['Alperen Sengun', 'alperen-sengun', 28, 'C'],
    ['Amen Thompson', 'amen-thompson', 1, 'SF'], ['Fred VanVleet', 'fred-vanvleet', 5, 'PG']]],
  ['Memphis', 'Grizzlies', 'memphis-grizzlies', 'MEM', 'West', 'Southwest', '#5D76A9', '#12173F', [
    ['Ja Morant', 'ja-morant', 12, 'PG'], ['Jaren Jackson Jr.', 'jaren-jackson-jr', 13, 'PF'],
    ['Zach Edey', 'zach-edey', 14, 'C']]],
  ['New Orleans', 'Pelicans', 'new-orleans-pelicans', 'NOP', 'West', 'Southwest', '#0C2340', '#C8102E', [
    ['Zion Williamson', 'zion-williamson', 1, 'PF'], ['Trey Murphy III', 'trey-murphy-iii', 25, 'SF'],
    ['Herbert Jones', 'herbert-jones', 5, 'SF']]],
  ['San Antonio', 'Spurs', 'san-antonio-spurs', 'SAS', 'West', 'Southwest', '#6B7177', '#C4CED4', [
    ['Victor Wembanyama', 'victor-wembanyama', 1, 'C'], ["De'Aaron Fox", 'deaaron-fox', 4, 'PG'],
    ['Stephon Castle', 'stephon-castle', 5, 'SG']]],
];

// US → EU и длина стопы (см) для кроссовок
const SHOE_TABLE = {
  6: ['38.5', 24], 6.5: ['39', 24.5], 7: ['40', 25], 7.5: ['40.5', 25.5], 8: ['41', 26], 8.5: ['42', 26.5],
  9: ['42.5', 27], 9.5: ['43', 27.5], 10: ['44', 28], 10.5: ['44.5', 28.5], 11: ['45', 29], 11.5: ['45.5', 29.5],
  12: ['46', 30], 12.5: ['47', 30.5], 13: ['47.5', 31], 13.5: ['48', 31.5], 14: ['48.5', 32], 14.5: ['49', 32.5],
  15: ['49.5', 33],
};

// Таблицы размеров по категориям: замеры изделия в сантиметрах
const JERSEY_ROWS = [
  { size: 'XS', chest: 88, length: 70 }, { size: 'S', chest: 94, length: 72 }, { size: 'M', chest: 100, length: 74 },
  { size: 'L', chest: 106, length: 76 }, { size: 'XL', chest: 112, length: 79 }, { size: 'XXL', chest: 120, length: 82 },
  { size: '3XL', chest: 128, length: 85 },
  // Authentic: числовые размеры, плотнее посадка
  { size: '40', chest: 92, length: 73 }, { size: '44', chest: 98, length: 75 }, { size: '48', chest: 104, length: 78 },
  { size: '52', chest: 110, length: 81 }, { size: '56', chest: 118, length: 84 },
];

const SIZE_CHARTS = [
  { category: 'jersey', title: 'Джерси игроков', note: 'Authentic сидит плотнее: числовой размер 44 ≈ M, 48 ≈ L, 52 ≈ XL. Обхват груди — по телу.', rows: JERSEY_ROWS },
  { category: 'allstar', title: 'Джерси All-Star', note: 'Посадка как у клубных джерси той же версии.', rows: JERSEY_ROWS.slice(0, 7) },
  { category: 'shorts', title: 'Баскетбольные шорты', note: 'Пояс на резинке со шнурком; длина — по боковому шву.', rows: [
    { size: 'S', waist: 74, length: 48 }, { size: 'M', waist: 80, length: 50 }, { size: 'L', waist: 86, length: 52 },
    { size: 'XL', waist: 94, length: 54 }, { size: 'XXL', waist: 102, length: 56 }, { size: '3XL', waist: 110, length: 58 }] },
  { category: 'tshirt', title: 'Футболки', note: 'Шутинг-футболки свободного кроя — при сомнениях берите свой размер.', rows: [
    { size: 'XS', chest: 86, length: 66 }, { size: 'S', chest: 92, length: 69 }, { size: 'M', chest: 98, length: 72 },
    { size: 'L', chest: 104, length: 74 }, { size: 'XL', chest: 112, length: 76 }, { size: 'XXL', chest: 120, length: 78 },
    { size: '3XL', chest: 128, length: 80 }] },
  { category: 'sneakers', title: 'Кроссовки', note: 'Измерьте стопу от пятки до большого пальца и выберите размер, где длина стопы равна или чуть больше.',
    rows: Object.entries(SHOE_TABLE).map(([us, [eu, cm]]) => ({ size: String(us), eu, cm, footLength: cm })) },
  { category: 'apparel', title: 'Клубная одежда', note: 'Кепки — один размер (OS), регулировка на обхват головы 55–60 см. Носки: S — 36–39, M — 40–43, L — 44–47 (EU).', rows: [
    { size: 'S', chest: 100, length: 66, eu: '36–39' }, { size: 'M', chest: 106, length: 69, eu: '40–43' },
    { size: 'L', chest: 112, length: 72, eu: '44–47' }, { size: 'XL', chest: 120, length: 74 }, { size: 'XXL', chest: 128, length: 76 },
    { size: 'OS' }] },
];

module.exports = { TEAMS, SIZE_CHARTS, SHOE_TABLE };

// Баннеры главной страницы
const BANNERS = [
  { title: 'Сезон 2025-26 открыт', subtitle: 'Новые джерси Swingman и Authentic всех 30 команд. Нанесём имя и номер за 990 ₽.', link: '#/catalog?sort=new', buttonText: 'Смотреть новинки', color: '#f97316', order: 1 },
  { title: 'Матч всех звёзд', subtitle: 'Джерси All-Star 2026 команд Востока и Запада.', link: '#/catalog?allStar=true', buttonText: 'К коллекции', color: '#3b82f6', order: 2 },
  { title: 'Собери комплект', subtitle: 'Шорты той же команды и комплекта — со скидкой 10% к джерси.', link: '#/catalog?category=shorts', buttonText: 'Выбрать шорты', color: '#22c55e', order: 3 },
];
module.exports.BANNERS = BANNERS;

// Промокоды для демонстрации (teamSlug — скидка только на товары команды)
const PROMOS = [
  { code: 'WELCOME500', type: 'fixed', amount: 500, minOrder: 3000, maxUses: 1000 },
  { code: 'HOOP10', type: 'percent', amount: 10, minOrder: 0, maxUses: 1000 },
  { code: 'LAKERS15', type: 'percent', amount: 15, minOrder: 0, maxUses: 500, teamSlug: 'los-angeles-lakers' },
];
module.exports.PROMOS = PROMOS;
