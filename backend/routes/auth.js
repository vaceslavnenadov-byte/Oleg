// Регистрация, вход, выход, текущий пользователь, смена пароля
const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const v = require('../utils/validate');
const { badRequest, unauthorized, forbidden, conflict } = require('../utils/httpError');
const { verifyToken, optionalToken, issueToken, clearToken } = require('../middleware/auth');
const { limiters } = require('../middleware/security');
const { createCaptcha, verifyCaptcha } = require('../services/captcha');

const router = express.Router();
const BCRYPT_ROUNDS = 10;

// Хеш-заглушка: сравниваем пароль даже для несуществующего email,
// чтобы по времени ответа нельзя было узнать, зарегистрирован ли адрес
const DUMMY_HASH = bcrypt.hashSync('dummy-password-1', BCRYPT_ROUNDS);

function checkCaptcha(body) {
  if (!verifyCaptcha(body.captchaId, body.captchaAnswer)) {
    throw badRequest('Неверный код с картинки. Обновите капчу и попробуйте снова', { captcha: true });
  }
}

// GET /api/auth/captcha — новая капча (SVG)
router.get('/captcha', limiters.captcha, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(createCaptcha());
});

// POST /api/auth/register
router.post('/register', limiters.register, async (req, res) => {
  const body = v.obj(req.body, 'тело запроса');
  checkCaptcha(body);
  const email = v.email(body.email);
  const password = v.password(body.password);
  const name = v.str(body.name, 'имя', { max: 60, optional: true });

  if (await User.exists({ email })) throw conflict('Пользователь с таким email уже зарегистрирован');

  // role и balance из запроса игнорируются: роль всегда user, баланс 0
  const user = await User.create({
    email,
    name,
    password: await bcrypt.hash(password, BCRYPT_ROUNDS),
    role: 'user',
    balance: 0,
  });
  issueToken(res, user);
  res.status(201).json({ user: user.toPublic() });
});

// POST /api/auth/login
router.post('/login', limiters.login, async (req, res) => {
  const body = v.obj(req.body, 'тело запроса');
  checkCaptcha(body);
  const email = v.email(body.email);
  const password = v.str(body.password, 'пароль', { max: 72, trim: false });

  const user = await User.findOne({ email }).select('+password');
  const ok = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Неверный email или пароль');
  if (user.isBlocked) throw forbidden('Аккаунт заблокирован. Обратитесь к администратору');

  issueToken(res, user);
  res.json({ user: user.toPublic() });
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  clearToken(res);
  res.json({ ok: true });
});

// GET /api/auth/me — текущий пользователь или null для гостя
router.get('/me', optionalToken, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ user: req.user ? req.user.toPublic() : null });
});

// PUT /api/auth/password — смена пароля завершает все остальные сессии
router.put('/password', verifyToken, async (req, res) => {
  const body = v.obj(req.body, 'тело запроса');
  const oldPassword = v.str(body.oldPassword, 'текущий пароль', { max: 72, trim: false });
  const newPassword = v.password(body.newPassword, 'новый пароль');

  const user = await User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(oldPassword, user.password))) throw badRequest('Текущий пароль неверен');
  if (oldPassword === newPassword) throw badRequest('Новый пароль совпадает с текущим');

  // Условное обновление по версии токена: параллельная смена пароля не пройдёт дважды
  const updated = await User.findOneAndUpdate(
    { _id: user._id, tokenVersion: user.tokenVersion },
    { $set: { password: await bcrypt.hash(newPassword, BCRYPT_ROUNDS) }, $inc: { tokenVersion: 1 } },
    { new: true }
  );
  if (!updated) throw conflict('Пароль уже был изменён. Войдите заново');
  // Текущей сессии выдаём новый токен, остальные становятся недействительными
  issueToken(res, updated);
  res.json({ ok: true });
});

module.exports = router;
