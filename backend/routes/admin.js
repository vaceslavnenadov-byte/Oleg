// Панель администратора: все маршруты требуют входа и роли admin (проверка по базе на каждом запросе)
const express = require('express');
const { verifyToken, isAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(verifyToken, isAdmin);

router.use('/resale', require('./admin/resale'));
router.use('/drops', require('./admin/drops'));
router.use('/', require('./admin/catalog'));
router.use('/orders', require('./admin/orders'));
router.use('/reviews', require('./admin/reviews'));
router.use('/users', require('./admin/users'));
router.use('/promos', require('./admin/promos'));
router.use('/banners', require('./admin/banners'));
router.use('/logs', require('./admin/logs'));
router.use('/', require('./admin/stats'));

module.exports = router;
