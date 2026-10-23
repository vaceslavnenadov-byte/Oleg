// Строгая проверка типов входных данных.
// Каждая функция либо возвращает очищенное значение, либо бросает ошибку 400.
// Объекты вида { "$gt": "" } на месте строки отклоняются — это защита от NoSQL-инъекций.
const mongoose = require('mongoose');
const { badRequest } = require('./httpError');

function isEmpty(v) {
  return v === undefined || v === null || v === '';
}

// Строка: trim, ограничения длины и шаблона
function str(v, field, { min = 0, max = 200, pattern, optional = false, trim = true } = {}) {
  if (isEmpty(v)) {
    if (optional) return '';
    throw badRequest(`Поле «${field}» обязательно`);
  }
  if (typeof v !== 'string') throw badRequest(`Поле «${field}» должно быть строкой`);
  const s = trim ? v.trim() : v;
  if (s.length < min) throw badRequest(`Поле «${field}»: минимум ${min} символов`);
  if (s.length > max) throw badRequest(`Поле «${field}»: максимум ${max} символов`);
  if (pattern && s && !pattern.test(s)) throw badRequest(`Поле «${field}» заполнено неверно`);
  return s;
}

// Целое число (принимает и строку из query-параметров)
function int(v, field, { min = -Infinity, max = Infinity, optional = false } = {}) {
  if (isEmpty(v)) {
    if (optional) return null;
    throw badRequest(`Поле «${field}» обязательно`);
  }
  if (typeof v !== 'number' && typeof v !== 'string') throw badRequest(`Поле «${field}» должно быть числом`);
  if (typeof v === 'string' && !/^-?\d+$/.test(v.trim())) throw badRequest(`Поле «${field}» должно быть целым числом`);
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw badRequest(`Поле «${field}» должно быть целым числом`);
  if (n < min || n > max) throw badRequest(`Поле «${field}» должно быть от ${min} до ${max}`);
  return n;
}

// Логическое значение: true/false или строки "true"/"false"/"1"/"0"
function bool(v, field, { optional = false } = {}) {
  if (isEmpty(v)) {
    if (optional) return null;
    throw badRequest(`Поле «${field}» обязательно`);
  }
  if (v === true || v === 'true' || v === '1' || v === 1) return true;
  if (v === false || v === 'false' || v === '0' || v === 0) return false;
  throw badRequest(`Поле «${field}» должно быть true или false`);
}

// Значение из допустимого списка
function oneOf(v, field, allowed, { optional = false } = {}) {
  if (isEmpty(v)) {
    if (optional) return null;
    throw badRequest(`Поле «${field}» обязательно`);
  }
  if (typeof v !== 'string' || !allowed.includes(v)) throw badRequest(`Недопустимое значение поля «${field}»`);
  return v;
}

// Идентификатор документа MongoDB
function objectId(v, field = 'id', { optional = false } = {}) {
  if (isEmpty(v)) {
    if (optional) return null;
    throw badRequest(`Поле «${field}» обязательно`);
  }
  if (typeof v !== 'string' || !mongoose.isValidObjectId(v) || !/^[0-9a-fA-F]{24}$/.test(v)) {
    throw badRequest(`Некорректный идентификатор «${field}»`);
  }
  return new mongoose.Types.ObjectId(v);
}

// Массив с проверкой каждого элемента
function arr(v, field, itemFn, { min = 0, max = 100, optional = false } = {}) {
  if (isEmpty(v)) {
    if (optional) return [];
    throw badRequest(`Поле «${field}» обязательно`);
  }
  if (!Array.isArray(v)) throw badRequest(`Поле «${field}» должно быть списком`);
  if (v.length < min || v.length > max) throw badRequest(`Поле «${field}»: от ${min} до ${max} элементов`);
  return v.map((item, i) => itemFn(item, `${field}[${i}]`));
}

// Простой объект (не массив и не null)
function obj(v, field, { optional = false } = {}) {
  if (isEmpty(v)) {
    if (optional) return null;
    throw badRequest(`Поле «${field}» обязательно`);
  }
  if (typeof v !== 'object' || Array.isArray(v)) throw badRequest(`Поле «${field}» должно быть объектом`);
  return v;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function email(v, field = 'email') {
  return str(v, field, { min: 5, max: 254, pattern: EMAIL_RE }).toLowerCase();
}

// Пароль: 8–72 символа (ограничение bcrypt), есть буква и цифра
function password(v, field = 'пароль') {
  const s = str(v, field, { min: 8, max: 72, trim: false });
  if (!/[A-Za-zА-Яа-яЁё]/.test(s) || !/\d/.test(s)) {
    throw badRequest('Пароль должен содержать буквы и цифры');
  }
  if (Buffer.byteLength(s, 'utf8') > 72) throw badRequest('Пароль слишком длинный');
  return s;
}

// Экранирование строки для использования в RegExp (поиск)
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { str, int, bool, oneOf, objectId, arr, obj, email, password, escapeRegex, isEmpty };
