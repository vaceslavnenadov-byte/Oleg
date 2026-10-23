# HoopMarket

Учебный маркетплейс баскетбольной атрибутики (курсовая работа): магазин джерси, шорт, футболок, кроссовок и клубной одежды, перепродажа между пользователями с проверкой подлинности и розыгрыши лимитированных релизов.

> Проект учебный и не связан с NBA, клубами и производителями экипировки.
> Названия команд и имена игроков используются только как характеристики товаров.
> Все деньги на сайте виртуальные.

![Главная](docs/screenshots/16-telefon-glavnaya.jpg)

## Стек

- **Backend:** Node.js 20.19+, Express 5, MongoDB + Mongoose, JWT в httpOnly-cookie, bcryptjs, helmet (CSP), express-rate-limit, multer, svg-captcha
- **Frontend:** HTML5, Tailwind CSS (CDN), Vanilla JS (одностраничное приложение), Chart.js, Font Awesome 6
- **Тесты:** `node:test`, отдельная база `hoopmarket_test` — 93 теста
- Сайт и API работают на одном адресе: Express отдаёт папку `frontend`

## Запуск (Windows, PowerShell)

Нужны Node.js 20.19+ и запущенная MongoDB (служба `MongoDB`).

```powershell
npm.cmd install
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
# вставьте строку в .env как JWT_SECRET, задайте ADMIN_EMAIL и ADMIN_PASSWORD

npm.cmd run check          # проверка Node.js, .env и подключения к MongoDB
npm.cmd run seed           # 30 команд, 99 игроков, 159 товаров, размеры, таблицы, баннеры, промокоды, перепродажа, релизы
npm.cmd run create-admin   # администратор из .env
npm.cmd run seed:demo      # (необязательно) демо-покупатели, заказы за 30 дней и отзывы
npm.cmd run dev            # сервер с перезапуском при изменениях → http://localhost:3000
npm.cmd test               # автотесты
```

Повторное наполнение каталога: `npm.cmd run seed:reset` (пользователи и заказы сохраняются).

### Демо-доступ

| Роль | Логин | Пароль |
|---|---|---|
| Администратор | `ADMIN_EMAIL` из `.env` | `ADMIN_PASSWORD` из `.env` |
| Продавец на перепродаже | `seller@hoopmarket.local` | `Demo12345` |
| Покупатели (после `seed:demo`) | `buyer1…buyer8@hoopmarket.local` | `Demo12345` |

Промокоды: `WELCOME500` (−500 ₽ от 3000 ₽), `HOOP10` (−10 %), `LAKERS15` (−15 % на товары Lakers).
Баланс новому пользователю можно пополнить в личном кабинете (деньги виртуальные).

## Структура

```
backend/
  config/       настройки (.env), справочники, подключение к БД
  models/       19 схем Mongoose
  middleware/   авторизация, CSRF, helmet/CSP, ограничители, загрузка фото, ошибки
  routes/       маршруты API (admin/ — панель администратора)
  services/     бизнес-логика: цены, заказы, перепродажа, розыгрыши, уведомления (SSE), кошелёк
  utils/        проверка входных данных, ошибки, маскирование email
  scripts/      проверка окружения, создание админа, наполнение базы, демо-данные
  tests/        автотесты (node:test)
frontend/
  index.html    единственная страница приложения
  css/app.css   стиль «баскетбольная площадка», темы на CSS-переменных
  js/           core, ui, router, auth, sizes, catalog, product, reviews, cart, checkout,
                orders, profile, resale, drops, admin, realtime, main, i18n-en
uploads/        загруженные фото (не хранятся в git)
docs/           документы для отчёта
```

## Документы

- [Техническое задание (Word, по шаблону)](docs/TZ-HoopMarket.docx) · [PDF](docs/TZ-HoopMarket.pdf) · [Markdown](docs/01-tehnicheskoe-zadanie.md)
- [Схема базы данных: общая ER-диаграмма EN/RU и расшифровка полей (Word)](docs/Skhema-BD-HoopMarket.docx) · [PDF](docs/Skhema-BD-HoopMarket.pdf) · [картинки](docs/er) · [Markdown](docs/02-skhema-bd.md)
- [Отчёт: архитектура, безопасность, тесты, ограничения](docs/03-otchet.md)
- [Справочник API (106 маршрутов)](docs/04-api.md)
- [Скриншоты](docs/screenshots)
