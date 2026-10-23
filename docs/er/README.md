# ER-диаграммы базы данных HoopMarket

| Файл | Содержание |
|---|---|
| `er-full-en.png` / `er-full-ru.png` | полная схема (28 таблиц), английская с типами и русская |
| `er-1-users-catalog-*.png` | пользователи и каталог |
| `er-2-purchases-*.png` | покупки: корзина, заказы, промокоды |
| `er-3-resale-drops-*.png` | перепродажа и релизы |
| `er-4-activity-service-*.png` | отзывы, избранное, журналы, уведомления, служебные |

Расшифровка всех таблиц и полей — в документе [`../Skhema-BD-HoopMarket.docx`](../Skhema-BD-HoopMarket.docx) (PDF рядом).

Исходники: `src/spec.js` — описание таблиц, полей и связей; `src/gen.js` создаёт файлы PlantUML (`*.puml`), из которых получаются картинки:

```powershell
node docs/er/src/gen.js            # из папки docs/er/src
java -jar plantuml.jar -tpng *.puml
```
