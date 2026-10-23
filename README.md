# HoopMarket

Учебный маркетплейс баскетбольной атрибутики (курсовая работа).

> Проект учебный и не связан с NBA, клубами и производителями экипировки.
> Названия команд и имена игроков используются только как характеристики товаров.
> Все деньги на сайте виртуальные.

## Стек

- **Backend:** Node.js 20.19+ / Express 5, MongoDB + Mongoose, JWT в httpOnly-cookie
- **Frontend:** HTML5, Tailwind CSS (CDN), Vanilla JS, Chart.js, Font Awesome 6
- Сайт и API работают на одном адресе: Express отдаёт папку `frontend`

## Запуск (Windows, PowerShell)

```powershell
npm.cmd install
Copy-Item .env.example .env      # затем заполнить .env
npm.cmd run check                # проверка Node.js, .env и MongoDB
npm.cmd run dev                  # сервер с перезапуском при изменениях (с шага 6)
npm.cmd test                     # автотесты (база hoopmarket_test)
```

## Структура

```
backend/
  config/       настройки и чтение .env
  models/       схемы Mongoose
  middleware/   проверка токена, роли, CSRF, ограничители
  routes/       маршруты API
  services/     бизнес-логика (заказы, розыгрыши, уведомления)
  utils/        вспомогательные функции
  scripts/      проверка окружения, создание админа, наполнение базы
  tests/        автотесты (node:test)
frontend/
  index.html
  css/          стили и CSS-переменные тем
  js/           модули по зонам ответственности (main.js подключается последним)
  img/          собственные заглушки изображений
uploads/        загруженные фото (не хранятся в git)
docs/           ТЗ, схема БД, отчёт
```
