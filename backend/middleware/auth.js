// Аутентификация: JWT в httpOnly-cookie и проверка пользователя по базе на каждом запросе
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/User');
const { unauthorized, forbidden } = require('../utils/httpError');

const COOKIE_NAME = 'hm_token';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function cookieOptions() {
  return {
    httpOnly: true, // недоступна из JavaScript страницы
    sameSite: 'strict', // не отправляется с чужих сайтов
    secure: env.isProduction, // только HTTPS в production
    path: '/',
  };
}

// Выдать токен и записать его в cookie
function issueToken(res, user) {
  const token = jwt.sign({ sub: String(user._id), tv: user.tokenVersion }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
    algorithm: 'HS256',
  });
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: ONE_DAY_MS });
}

function clearToken(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

// Достаём пользователя по токену. Возвращает null, если токена нет или он недействителен
async function resolveUser(req) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token || typeof token !== 'string') return null;
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  if (typeof payload.sub !== 'string' || !/^[0-9a-f]{24}$/.test(payload.sub)) return null;
  const user = await User.findById(payload.sub);
  // Токен выпущен до смены пароля — сессия завершена
  if (!user || user.tokenVersion !== payload.tv) return null;
  return user;
}

// Обязательный вход: роль и блокировка проверяются по базе, а не по токену
async function verifyToken(req, res, next) {
  const user = await resolveUser(req);
  if (!user) {
    clearToken(res);
    throw unauthorized();
  }
  if (user.isBlocked) {
    clearToken(res);
    throw forbidden('Аккаунт заблокирован');
  }
  req.user = user;
  next();
}

// Необязательный вход: гость проходит дальше с req.user = null
async function optionalToken(req, res, next) {
  const user = await resolveUser(req);
  req.user = user && !user.isBlocked ? user : null;
  next();
}

// Только администратор (ставится после verifyToken)
function isAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') throw forbidden();
  next();
}

module.exports = { verifyToken, optionalToken, isAdmin, issueToken, clearToken, COOKIE_NAME };
