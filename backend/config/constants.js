// Справочники предметной области — единый источник для сервера.
// Фронтенд получает их через GET /api/meta, поэтому списки не дублируются.

// Категории товаров и их подкатегории
const CATEGORIES = {
  jersey: { label: 'Джерси игроков', sub: { club: 'Клубные', national: 'Сборных' } },
  allstar: { label: 'Джерси All-Star', sub: {} },
  shorts: { label: 'Баскетбольные шорты', sub: {} },
  tshirt: {
    label: 'Футболки',
    sub: { player: 'С именем и номером', training: 'Тренировочные', shooting: 'Шутинг-футболки' },
  },
  sneakers: { label: 'Кроссовки', sub: { game: 'Игровые', lifestyle: 'Лайфстайл' } },
  apparel: {
    label: 'Клубная одежда',
    sub: { hoodie: 'Худи', jacket: 'Куртки', cap: 'Кепки', socks: 'Носки' },
  },
};

// Версии джерси: от массовой к игровой
const EDITIONS = {
  replica: {
    label: 'Replica',
    hint: 'Массовая версия для болельщиков: печатные номера, свободный крой, самая доступная цена.',
  },
  swingman: {
    label: 'Swingman',
    hint: 'Средняя версия: нашивные номера и эмблемы, крой ближе к спортивному.',
  },
  authentic: {
    label: 'Authentic',
    hint: 'Игровая версия, как на площадке: прошитые номера, спортивный крой, технологичная ткань. Самая дорогая.',
  },
};

const KITS = {
  home: 'Home',
  away: 'Away',
  alternate: 'Alternate',
  city: 'City',
  classic: 'Classic (ретро)',
};

const GENDERS = { men: 'Мужское', women: 'Женское', kids: 'Детское', unisex: 'Унисекс' };

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
const CONFERENCES = ['East', 'West'];
const DIVISIONS = {
  East: ['Atlantic', 'Central', 'Southeast'],
  West: ['Northwest', 'Pacific', 'Southwest'],
};

// Размеры
const APPAREL_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];
// Числовые размеры Authentic-джерси (40 ≈ S … 56 ≈ XXL)
const AUTHENTIC_SIZES = ['40', '44', '48', '52', '56'];
// Кепки — один размер; носки — S/M/L из буквенной сетки
const ONE_SIZE = 'OS';
// Кроссовки: US 6–15 с шагом 0,5
const SHOE_SIZES_US = [];
for (let s = 6; s <= 15; s += 0.5) SHOE_SIZES_US.push(String(s));

const ALL_SIZES = [...APPAREL_SIZES, ...AUTHENTIC_SIZES, ONE_SIZE, ...SHOE_SIZES_US];

// Состояние вещи на перепродаже
const CONDITIONS = {
  new_tags: 'Новое с бирками',
  new_no_tags: 'Новое без бирок',
  like_new: 'Носилось немного',
  used: 'Носилось',
  game_worn: 'Игровое (game-worn)',
};

// Посадка по размеру в отзывах
const SIZE_FIT = { small: 'Маломерит', true: 'В размер', large: 'Большемерит' };

const ORDER_STATUSES = ['created', 'paid', 'assembling', 'shipped', 'delivered', 'cancelled', 'returned'];
const ORDER_STATUS_LABELS = {
  created: 'Создан',
  paid: 'Оплачен',
  assembling: 'Собирается',
  shipped: 'Отправлен',
  delivered: 'Получен',
  cancelled: 'Отменён',
  returned: 'Возвращён',
};

// Бизнес-правила в числах
const RULES = {
  PERSONALIZATION_PRICE: 990, // доплата за имя и номер, ₽
  PERSONALIZATION_NAME_MAX: 12,
  BONUS_EARN_PERCENT: 3, // начисление баллов от оплаченной суммы
  BONUS_MAX_PERCENT: 30, // списание баллов — не больше 30% суммы
  FREE_DELIVERY_FROM: 5000,
  DELIVERY_COST: 390,
  RESALE_FEE_PERCENT: 8,
  KIT_DISCOUNT_PERCENT: 10, // «Собери комплект»
  TOPUP_MAX: 1000000, // максимальная сумма одного пополнения
  DROP_BUY_HOURS: 24, // время победителя розыгрыша на покупку
  MAX_PRODUCT_IMAGES: 8,
  RESALE_MIN_IMAGES: 3,
  RESALE_MAX_IMAGES: 8,
  REVIEW_MAX_IMAGES: 5,
  REVIEW_MAX_LENGTH: 1000,
  UPLOAD_MAX_BYTES: 10 * 1024 * 1024,
};

module.exports = {
  CATEGORIES,
  EDITIONS,
  KITS,
  GENDERS,
  POSITIONS,
  CONFERENCES,
  DIVISIONS,
  APPAREL_SIZES,
  AUTHENTIC_SIZES,
  ONE_SIZE,
  SHOE_SIZES_US,
  ALL_SIZES,
  CONDITIONS,
  SIZE_FIT,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  RULES,
};
