# Схема базы данных HoopMarket

СУБД — MongoDB, доступ через Mongoose. Рабочая база — `hoopmarket`, для автотестов — `hoopmarket_test`.
Все суммы — **целые рубли**, баллы — целые числа. Поля `createdAt` / `updatedAt` добавляются автоматически (`timestamps`).

## Связи между коллекциями

```
teams 1───* players
teams 1───* products *───1 players
products 1───* variants            (остаток — по каждому размеру)
products 1───1 sizeCharts           (через категорию)
users 1───1 carts ───* variants
users 1───* orders ───* products / variants / resaleListings
users 1───* resaleListings (продавец / покупатель) ───0..1 products
drops *───1 products;  drops.entries / drops.winners ───* users
users 1───* reviews *───1 products;  reviews *───1 orders
users 1───* favorites *───1 products
users 1───* stockAlerts *───1 variants
users 1───* transactions, notifications
promoCodes *───0..1 teams;  promoCodes.usedBy ───* users
adminActions *───1 users (администратор)
```

---

## users — пользователи

| Поле | Тип | Описание |
|---|---|---|
| email | String, **unique**, lowercase | логин |
| password | String, `select: false` | хеш bcrypt (10 раундов); по умолчанию не выбирается из базы |
| name | String ≤ 60 | отображаемое имя |
| role | `user` \| `admin` | роль; при регистрации всегда `user` |
| balance | Number ≥ 0 | виртуальные рубли |
| bonusPoints | Number ≥ 0 | бонусные баллы (1 балл = 1 ₽) |
| isBlocked | Boolean | блокировка администратором |
| tokenVersion | Number | версия токена; увеличивается при смене пароля, блокировке, смене роли — старые сессии перестают действовать |
| favoriteTeams | [ObjectId → teams] | подписки на команды |
| favoritePlayers | [ObjectId → players] | подписки на игроков |
| savedSizes.apparel | String | запомненный размер одежды |
| savedSizes.shoesUS | String | запомненный размер обуви (US) |
| lastAddress | { city, street, zip, recipient, phone } | последний адрес доставки — подставляется при оформлении |

## teams — команды

| Поле | Тип | Описание |
|---|---|---|
| name, city | String | название и город |
| slug | String, **unique** | адрес страницы `#/team/:slug` |
| abbr | String ≤ 4 | аббревиатура (LAL, BOS) |
| conference | `East` \| `West` | конференция |
| division | String | дивизион (Atlantic, Pacific, …) |
| colors.primary, colors.secondary | `#RRGGBB` | цвета для страницы команды и рисунков товаров |

Индекс: `{ conference, division, name }`.

## players — игроки

| Поле | Тип | Описание |
|---|---|---|
| name | String | имя |
| slug | String, **unique** | адрес `#/player/:slug` |
| teamId | ObjectId → teams, индекс | команда |
| number | Number 0–99 | игровой номер |
| position | `PG` \| `SG` \| `SF` \| `PF` \| `C` | позиция |
| isActive | Boolean | в составе |

## products — товары магазина

| Поле | Тип | Описание |
|---|---|---|
| title, description | String | название (≤ 140), описание (≤ 3000) |
| category | `jersey` \| `allstar` \| `shorts` \| `tshirt` \| `sneakers` \| `apparel` | категория |
| subcategory | String | подкатегория (club, national, player, training, shooting, game, lifestyle, hoodie, jacket, cap, socks) |
| brand | String | бренд |
| teamId / playerId | ObjectId \| null | команда и игрок (характеристики товара) |
| edition | `replica` \| `swingman` \| `authentic` \| null | версия джерси |
| kit | `home` \| `away` \| `alternate` \| `city` \| `classic` \| null | комплект |
| season | String `YYYY-YY` | сезон, например 2025-26 |
| isAllStar | Boolean | товар Матча всех звёзд |
| gender | `men` \| `women` \| `kids` \| `unisex` | для кого |
| material | String | материал |
| images | [String] ≤ 8 | пути к собственным фото `/uploads/products/<32 hex>.jpg`; пусто — показывается SVG-рисунок |
| price | Number ≥ 1 | цена |
| oldPrice | Number \| null | старая цена (для скидки) |
| discountPercent | Number | процент скидки — пересчитывается при сохранении, нужен для сортировки «по скидке» |
| personalizable | Boolean | можно нанести имя и номер |
| dropOnly | Boolean | товар релиза: купить может только победитель розыгрыша |
| isActive | Boolean | показывать в каталоге (вместо удаления товар скрывается) |
| ratingAverage, ratingCount | Number | рейтинг по опубликованным отзывам |
| soldCount | Number | продано штук (сортировка «популярные») |

Индексы: `{ category, isActive }`, `teamId`, `playerId`, `soldCount`, `createdAt`, `price`.

## variants — размерные варианты (остатки)

| Поле | Тип | Описание |
|---|---|---|
| productId | ObjectId → products | товар |
| size | String из справочника размеров | XS…3XL, 40…56, OS, 6…15 (US) |
| stock | Number ≥ 0 | остаток этого размера |
| sku | String, **unique** | артикул |

Индексы: **уникальный `{ productId, size }`** (у товара нет двух одинаковых размеров), `{ size, stock }` — для фильтра «размер в наличии».
Списание: `updateOne({ _id, stock: { $gte: q } }, { $inc: { stock: -q } })` — два покупателя не могут купить последнюю штуку одновременно.

## sizeCharts — таблицы размеров

| Поле | Тип | Описание |
|---|---|---|
| category | String, **unique** | категория |
| title, note | String | заголовок и примечание для покупателя |
| rows | [{ size, chest, waist, length, footLength, eu, cm }] | замеры в сантиметрах; пустые значения — null |

## carts — корзины

| Поле | Тип | Описание |
|---|---|---|
| userId | ObjectId → users, **unique** | одна корзина на пользователя |
| items | [{ _id, variantId, quantity 1–10, personalization { name, number } \| null }] | позиции; один размер с разной персонализацией — разные позиции |
| lockedAt | Date \| null | блокировка на время оформления (защита от двойной отправки) |

## orders — заказы

| Поле | Тип | Описание |
|---|---|---|
| userId | ObjectId → users, индекс | покупатель |
| number | String, **unique** | номер `HM-000001` (счётчик в `counters`) |
| type | `shop` \| `resale` | заказ в магазине или покупка на перепродаже |
| items | [{ productId, variantId, listingId, title, category, size, image, teamId, playerId, price, quantity, kitDiscount, promoDiscount, personalization, fromDrop }] | снимок позиций на момент покупки (цена фиксируется) |
| subtotal | Number | товары без скидок |
| kitDiscount, promoDiscount, discount | Number | скидки «Собери комплект», промокод и их сумма |
| promoCode, promoCodeId | String, ObjectId | применённый промокод |
| bonusUsed, bonusEarned | Number | списано и начислено баллов |
| deliveryCost | Number | 0 или 390 |
| total | Number | списано с баланса |
| address | { city, street, zip, recipient, phone } | адрес доставки |
| status | `created` \| `paid` \| `assembling` \| `shipped` \| `delivered` \| `cancelled` \| `returned` | статус |
| statusHistory | [{ status, at }] | история для шкалы статусов |
| sellerId, sellerPayout | ObjectId, Number | для перепродажи: продавец и выплата (цена − 8 %) после получения |

Индексы: `userId`, `{ status, createdAt }`, `sellerId`.

## counters — счётчики

| Поле | Тип | Описание |
|---|---|---|
| _id | String | имя счётчика (`order`) |
| seq | Number | последнее значение; увеличивается атомарно `$inc` |

## resaleListings — объявления перепродажи

| Поле | Тип | Описание |
|---|---|---|
| sellerId | ObjectId → users, индекс | продавец |
| buyerId | ObjectId \| null | покупатель |
| productId | ObjectId \| null | модель из каталога (для вещей не из каталога — пусто) |
| title, description | String | название, описание |
| category, teamId, playerId | — | характеристики (из товара каталога или указаны вручную) |
| size | String | размер |
| condition | `new_tags` \| `new_no_tags` \| `like_new` \| `used` \| `game_worn` | состояние |
| gameWornProof | String | подтверждение игрового происхождения (обязательно для game-worn) |
| images | [String] 3–8 | фото: бирки, швы, номер, этикетка |
| price | Number 100–10 000 000 | цена |
| fee | Number | комиссия площадки 8 % |
| authStatus | `pending` \| `approved` \| `rejected` | проверка подлинности |
| authComment, authCheckedBy, authCheckedAt | String, ObjectId, Date | комментарий, кто и когда проверил |
| status | `moderation` \| `active` \| `sold` \| `cancelled` | статус объявления |
| orderId | ObjectId \| null | заказ покупателя |
| soldAt | Date | дата продажи (для истории цен) |

Индексы: `{ status, authStatus, createdAt }`, `{ productId, status }`.

## drops — релизы и розыгрыши

| Поле | Тип | Описание |
|---|---|---|
| productId | ObjectId → products | товар релиза (`dropOnly = true`) |
| title, description | String | анонс |
| startsAt, endsAt | Date | приём заявок |
| drawAt | Date ≥ endsAt | время розыгрыша |
| winnersCount | Number 1–1000 | число победителей |
| entries | [{ userId, variantId, size, at }] | заявки — по одной на пользователя (условие `entries.userId: { $ne }`) |
| winners | [{ userId, variantId, size, status }] | победители; status: `won` (право купить, остаток зарезервирован), `purchased`, `expired` (24 часа прошли — резерв вернулся), `refunded` |
| status | `upcoming` \| `open` \| `drawn` | статус (меняет планировщик) |
| drawnAt | Date | когда проведён розыгрыш |

## reviews — отзывы

| Поле | Тип | Описание |
|---|---|---|
| userId, productId | ObjectId | автор и товар; **уникальный индекс `{ userId, productId }`** |
| orderId | ObjectId → orders | полученный заказ, дающий право на отзыв |
| rating | Number 1–5 | оценка |
| sizeFit | `small` \| `true` \| `large` | маломерит / в размер / большемерит |
| size | String | купленный размер |
| comment | String ≤ 1000 | текст |
| images | [String] ≤ 5 | фото |
| status | `published` \| `hidden` | модерация |
| moderationComment | String | причина скрытия |

## favorites — избранное

| Поле | Тип | Описание |
|---|---|---|
| userId, productId | ObjectId | **уникальный индекс `{ userId, productId }`** |

## stockAlerts — «Сообщить о поступлении»

| Поле | Тип | Описание |
|---|---|---|
| userId, variantId, productId | ObjectId | подписка на закончившийся размер; уникальный `{ userId, variantId }`; удаляется после уведомления |

## promoCodes — промокоды

| Поле | Тип | Описание |
|---|---|---|
| code | String, **unique**, верхний регистр | код |
| type | `fixed` \| `percent` | сумма или процент (≤ 90 %) |
| amount | Number | размер скидки |
| minOrder | Number | минимальная сумма заказа |
| teamId | ObjectId \| null | скидка только на товары команды |
| maxUses | Number | общий лимит использований |
| usedBy | [ObjectId → users] | кто использовал (один раз на пользователя) |
| expiresAt | Date \| null | срок действия |
| isActive | Boolean | включён |

## transactions — журнал операций

| Поле | Тип | Описание |
|---|---|---|
| userId | ObjectId, индекс | пользователь |
| type | `topup` \| `purchase` \| `refund` \| `bonus_earn` \| `bonus_spend` \| `bonus_return` \| `bonus_revoke` \| `resale_payout` | тип операции |
| currency | `rub` \| `points` | деньги или баллы |
| amount | Number со знаком | + приход, − расход |
| balanceAfter | Number | остаток после операции |
| orderId | ObjectId \| null | связанный заказ |
| description | String | описание |

## notifications — уведомления

| Поле | Тип | Описание |
|---|---|---|
| userId | ObjectId | получатель |
| type | String | order, restock, drop_open, drop_win, drop_lose, resale_auth, resale_sold, resale_payout |
| title, text | String | заголовок и текст |
| link | String | ссылка только внутри сайта (`#/…`) |
| isRead | Boolean | прочитано |

Индексы: `{ userId, createdAt }`, `{ userId, isRead }`.

## banners — баннеры главной

| Поле | Тип | Описание |
|---|---|---|
| title, subtitle, buttonText | String | тексты |
| link | String `#/…` | ссылка только внутри сайта |
| image | String | фоновое изображение (необязательно) |
| color | `#RRGGBB` | цвет оформления |
| order | Number | порядок показа |
| isActive | Boolean | показывать |

## adminActions — журнал действий администраторов

| Поле | Тип | Описание |
|---|---|---|
| adminId, adminEmail | ObjectId, String | кто выполнил |
| action | String | create, update, delete, hide, approve, reject, block, unblock, role, status, draw, publish |
| entity, entityId | String, ObjectId | объект (product, variant, team, player, sizeChart, resaleListing, drop, review, user, promoCode, banner, order) |
| summary | String | краткое описание |
| before, after | Mixed | значения **только изменившихся** полей «было» и «стало» |
| ip | String | IP-адрес |
