// Проверка персонализации джерси: имя — латиница, пробел и дефис, до 12 символов; номер — 0–99
const { RULES } = require('../config/constants');
const { badRequest } = require('./httpError');

const NAME_RE = /^[A-Za-z]+(?:[ -][A-Za-z]+)*$/;

function parsePersonalization(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw badRequest('Персонализация указана неверно');
  const { name, number } = value;
  if (typeof name !== 'string') throw badRequest('Имя для нанесения должно быть строкой');
  const cleanName = name.trim().toUpperCase();
  if (!cleanName || cleanName.length > RULES.PERSONALIZATION_NAME_MAX || !NAME_RE.test(cleanName)) {
    throw badRequest(`Имя: только латинские буквы, пробел и дефис, до ${RULES.PERSONALIZATION_NAME_MAX} символов`);
  }
  const num = typeof number === 'string' && /^\d{1,2}$/.test(number) ? Number(number) : number;
  if (!Number.isInteger(num) || num < 0 || num > 99) throw badRequest('Номер: целое число от 0 до 99');
  return { name: cleanName, number: num };
}

const samePersonalization = (a, b) => (!a && !b) || (a && b && a.name === b.name && a.number === b.number);

module.exports = { parsePersonalization, samePersonalization };
