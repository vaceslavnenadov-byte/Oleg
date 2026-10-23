# Справочник API HoopMarket

Все адреса — относительно сайта (например, `http://localhost:3000/api/products`). Ответы — JSON, ошибки — `{ "error": "текст" }` с HTTP-статусом 400/401/402/403/404/409/429/500.

Изменяющие запросы (POST, PUT, PATCH, DELETE) обязаны передавать заголовок `X-Requested-With: HoopMarket` (защита от CSRF). Авторизация — httpOnly-cookie `hm_token`.

Доступ: **все** — гость и пользователь; **вход** — нужен вход; **админ** — роль администратора (проверяется по базе на каждом запросе).

## Авторизация

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/auth/captcha` | все | новая капча (SVG) |
| POST | `/api/auth/register` | все |  |
| POST | `/api/auth/login` | все |  |
| POST | `/api/auth/logout` | все |  |
| GET | `/api/auth/me` | все | текущий пользователь или null для гостя |
| PUT | `/api/auth/password` | вход | смена пароля завершает все остальные сессии |

## Каталог и главная

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/meta` | все | справочники для фронтенда |
| GET | `/api/facets` | все | значения для фильтров, зависящие от данных (бренды, сезоны, цены) |
| GET | `/api/products` | все | поиск, фильтры, сортировка, пагинация |
| GET | `/api/products/:id` | все | карточка товара |
| GET | `/api/search/suggest` | все | подсказки поиска: товары, команды, игроки |
| GET | `/api/teams` | все | все команды (фронтенд группирует по конференциям и дивизионам) |
| GET | `/api/teams/:slug` | все | команда и состав |
| GET | `/api/players` | все | список игроков (для фильтров) |
| GET | `/api/players/:slug` | все | игрок и его команда |
| GET | `/api/size-charts/:category` | все | таблица размеров |
| GET | `/api/home` | все |  |

## Корзина

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/cart` | вход | корзина с ценами и подсказками комплекта |
| GET | `/api/cart/count` | вход | число товаров для значка в шапке |
| POST | `/api/cart/items` | вход | добавить товар (размер + количество + персонализация) |
| PATCH | `/api/cart/items/:itemId` | вход | изменить количество |
| DELETE | `/api/cart/items/:itemId` | вход | удалить позицию |
| DELETE | `/api/cart` | вход | очистить корзину |

## Заказы

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| POST | `/api/orders/preview` | вход | расчёт суммы с промокодом и баллами |
| POST | `/api/orders` | вход | оформить заказ из корзины (оплата с баланса) |
| GET | `/api/orders` | вход | мои заказы |
| GET | `/api/orders/:id` | вход | только свой заказ |
| POST | `/api/orders/:id/cancel` | вход | отмена до отправки |
| POST | `/api/orders/:id/return` | вход | возврат после получения |

## Личный кабинет, избранное, подписки

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/profile` | вход |  |
| PATCH | `/api/profile` | вход | имя и запомненные размеры |
| POST | `/api/profile/topup` | вход | пополнение баланса виртуальными деньгами |
| GET | `/api/profile/transactions` | вход | история операций |
| GET | `/api/favorites` | вход | карточки избранного |
| GET | `/api/favorites/ids` | вход | только id (для сердечек на карточках) |
| POST | `/api/favorites/:productId` | вход |  |
| DELETE | `/api/favorites/:productId` | вход |  |
| GET | `/api/follows` | вход | команды и игроки, за которыми следит пользователь |
| PUT | `/api/follows` | вход | { type: team/player, id, follow: true/false } |
| GET | `/api/stock-alerts` | вход | мои подписки на размеры |
| POST | `/api/stock-alerts` | вход | { variantId } — только для закончившегося размера |
| DELETE | `/api/stock-alerts/:id` | вход | только своя подписка |

## Отзывы

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/products/:id/reviews` | все | опубликованные отзывы и сводка (оценки, посадка по размеру); параметры `page`, `sort`, `photos` |
| GET | `/api/reviews/eligibility/:productId` | вход | может ли пользователь оставить отзыв |
| POST | `/api/reviews` | вход | multipart: productId, rating, sizeFit, comment, images[] (до 5 фото) |

## Перепродажа

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/resale` | все | витрина одобренных объявлений |
| GET | `/api/resale/mine` | вход | мои объявления (все статусы) |
| GET | `/api/resale/:id` | все | объявление: публично, только если одобрено; продавцу и админу — всегда |
| POST | `/api/resale` | вход | подать объявление (multipart: поля + 3–8 фото) |
| POST | `/api/resale/:id/cancel` | вход | снять своё объявление (до продажи) |
| POST | `/api/resale/:id/buy` | вход | { address } — покупка с баланса |

## Релизы

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/drops` | все | текущие и ближайшие релизы + недавно разыгранные (за 7 дней) |
| GET | `/api/drops/mine` | вход | мои заявки и результаты |
| GET | `/api/drops/:id` | все |  |
| POST | `/api/drops/:id/enter` | вход | { variantId } — одна заявка на пользователя, размер выбирается заранее |

## Уведомления

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/notifications/stream` | вход | Server-Sent Events |
| GET | `/api/notifications` | вход |  |
| GET | `/api/notifications/unread-count` | вход |  |
| POST | `/api/notifications/read-all` | вход |  |
| POST | `/api/notifications/:id/read` | вход | только своё уведомление |

## Администратор

| Метод | Адрес | Доступ | Назначение |
|---|---|---|---|
| GET | `/api/admin/resale` | админ | очередь на проверку |
| POST | `/api/admin/resale/:id/auth` | админ | { decision: approve/reject, comment } |
| GET | `/api/admin/drops` | админ |  |
| POST | `/api/admin/drops` | админ | новый релиз (товар помечается как «только через розыгрыш») |
| PATCH | `/api/admin/drops/:id` | админ | изменить можно только до розыгрыша |
| POST | `/api/admin/drops/:id/draw` | админ | провести розыгрыш сейчас (приём заявок закрывается) |
| DELETE | `/api/admin/drops/:id` | админ | только если нет заявок |
| GET | `/api/admin/products` | админ | все товары, включая скрытые |
| GET | `/api/admin/products/:id` | админ | товар с вариантами |
| POST | `/api/admin/products` | админ |  |
| PATCH | `/api/admin/products/:id` | админ |  |
| DELETE | `/api/admin/products/:id` | админ | товар скрывается (заказы и отзывы на него сохраняются) |
| POST | `/api/admin/products/:id/images` | админ | загрузка фото (всего не больше 8) |
| DELETE | `/api/admin/products/:id/images` | админ | { image } |
| POST | `/api/admin/products/:id/variants` | админ | { size, stock, sku } |
| PATCH | `/api/admin/variants/:id` | админ | { stock?, sku? } — при поступлении уведомляем подписчиков |
| DELETE | `/api/admin/variants/:id` | админ |  |
| GET | `/api/admin/teams` | админ |  |
| POST | `/api/admin/teams` | админ |  |
| PATCH | `/api/admin/teams/:id` | админ |  |
| GET | `/api/admin/players` | админ |  |
| POST | `/api/admin/players` | админ |  |
| PATCH | `/api/admin/players/:id` | админ |  |
| GET | `/api/admin/size-charts` | админ | ---------- Таблицы размеров ---------- |
| PUT | `/api/admin/size-charts/:category` | админ | { title, note, rows: [...] } |
| GET | `/api/admin/orders` | админ |  |
| PATCH | `/api/admin/orders/:id/status` | админ | { status } |
| GET | `/api/admin/reviews` | админ |  |
| PATCH | `/api/admin/reviews/:id` | админ | { status: published/hidden, moderationComment } |
| GET | `/api/admin/users` | админ |  |
| PATCH | `/api/admin/users/:id` | админ | { isBlocked?, role? } |
| GET | `/api/admin/promos` | админ |  |
| POST | `/api/admin/promos` | админ |  |
| PATCH | `/api/admin/promos/:id` | админ |  |
| DELETE | `/api/admin/promos/:id` | админ |  |
| GET | `/api/admin/banners` | админ |  |
| POST | `/api/admin/banners` | админ |  |
| PATCH | `/api/admin/banners/:id` | админ |  |
| POST | `/api/admin/banners/:id/image` | админ | фоновое изображение баннера |
| DELETE | `/api/admin/banners/:id` | админ |  |
| GET | `/api/admin/logs/transactions` | админ |  |
| GET | `/api/admin/logs/actions` | админ | журнал действий администраторов («было» / «стало») |
| GET | `/api/admin/stats` | админ |  |
| GET | `/api/admin/export/orders.csv` | админ |  |
| GET | `/api/admin/export/transactions.csv` | админ | с теми же фильтрами, что журнал операций |
| GET | `/api/admin/export/stock.csv` | админ | остатки по размерам |

## Основные параметры каталога

`GET /api/products`: `q`, `category` (через запятую), `subcategory`, `team` (slug), `conference` (East/West), `player` (slug), `position`, `edition`, `kit`, `season`, `allStar`, `size` (только в наличии), `brand`, `gender`, `priceMin`, `priceMax`, `sale`, `personalizable`, `sort` (popular, new, price_asc, price_desc, rating, discount), `page`, `limit` (до 48).
