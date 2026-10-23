// Панель администратора: все маршруты требуют входа и роли admin (проверка по базе на каждом запросе)
const express = require('express');
const { verifyToken, isAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, isAdmin);

router.use('/resale', require('./admin/resale'));
router.use('/drops', require('./admin/drops'));

module.exports = router;
