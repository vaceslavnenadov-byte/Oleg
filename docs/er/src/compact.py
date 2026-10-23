# Сокращённая схема: основные таблицы и главные поля; вложенные массивы — полями родителя
import json
src = json.load(open('spec.json'))
E = {e['key']: e for e in src['entities']}

def pick(key, names, extra=()):
    e = dict(E[key])
    fields = [f for f in E[key]['fields'] if f['en'] in names]
    fields.sort(key=lambda f: names.index(f['en']))
    e['fields'] = fields + list(extra)
    return e

arr = lambda en, ru, t, desc, why: {'en': en, 'ru': ru, 'type': t, 'desc': desc, 'why': why}
ents = [
  pick('users', ['_id', 'email', 'password', 'role', 'balance', 'bonusPoints', 'isBlocked', 'tokenVersion'],
       [arr('favoriteTeams', 'Подписки_на_команды', 'ObjectId[]', 'Команды, за которыми следит пользователь', 'Раздел «Для вас» и уведомления о релизах.')]),
  pick('teams', ['_id', 'name', 'city', 'slug', 'conference', 'colors']),
  pick('players', ['_id', 'name', 'teamId', 'number', 'position']),
  pick('products', ['_id', 'title', 'category', 'teamId', 'playerId', 'edition', 'kit', 'price', 'oldPrice', 'personalizable', 'dropOnly', 'isActive']),
  pick('variants', ['_id', 'productId', 'size', 'stock', 'sku']),
  pick('carts', ['_id', 'userId'],
       [arr('items', 'Позиции', 'Array{variantId, quantity, persName, persNumber}', 'Позиции корзины: размер, количество, имя и номер на джерси', 'Хранит выбранные товары; одна позиция — один размер с одной надписью.')]),
  pick('orders', ['_id', 'number', 'userId', 'promoCodeId', 'total', 'bonusUsed', 'address', 'status', 'createdAt'],
       [arr('statusHistory', 'История_статусов', 'Array{status, at}', 'Даты смены статусов', 'Шкала статусов в «Моих заказах».')]),
  pick('order_items', ['_id', 'orderId', 'productId', 'variantId', 'listingId', 'price', 'quantity', 'persName', 'persNumber']),
  pick('promo_codes', ['_id', 'code', 'type', 'amount', 'teamId', 'maxUses'],
       [arr('usedBy', 'Использовали', 'ObjectId[]', 'Пользователи, применившие промокод', 'Один раз на пользователя и общий лимит.')]),
  pick('resale_listings', ['_id', 'sellerId', 'buyerId', 'productId', 'size', 'condition', 'price', 'fee', 'authStatus', 'status']),
  pick('drops', ['_id', 'productId', 'startsAt', 'endsAt', 'drawAt', 'winnersCount', 'status'],
       [arr('entries', 'Заявки', 'Array{userId, variantId}', 'Заявки участников (одна на пользователя)', 'Участники розыгрыша и выбранный размер.'),
        arr('winners', 'Победители', 'Array{userId, variantId, status}', 'Победители и их право покупки', 'Резерв штуки и 24 часа на покупку.')]),
  pick('reviews', ['_id', 'userId', 'productId', 'orderId', 'rating', 'sizeFit', 'comment']),
  pick('favorites', ['userId', 'productId']),
]
# Ключевые поля связей-массивов помечаем как ссылки для подписи (FK)
for e in ents:
    for f in e['fields']:
        if f['en'] in ('favoriteTeams', 'usedBy'): f['fk'] = 'teams' if f['en'] == 'favoriteTeams' else 'users'
keys = {e['key'] for e in ents}
rels = [r for r in src['relations'] if r[0] in keys and r[1] in keys]
rels += [
  ['variants', 'carts', '||--o{', 'Размеры в позициях корзин (carts.items)'],
  ['users', 'drops', '||--o{', 'Заявки и победы пользователя (drops.entries / winners)'],
  ['teams', 'users', '||--o{', 'Подписки на команды (users.favoriteTeams)'],
  ['users', 'promo_codes', '||--o{', 'Использования промокодов (promoCodes.usedBy)'],
]
# Связи, которые засоряют схему и дублируют смысл, убираем
drop = {('drops', 'order_items'), ('resale_listings', 'order_items'), ('teams', 'users'), ('users', 'promo_codes')}
rels = [r for r in rels if (r[0], r[1]) not in drop]
json.dump({'entities': ents, 'relations': rels}, open('spec_compact.json', 'w'), ensure_ascii=False)
print(len(ents), len(rels))
for r in rels: print(r[0], r[2], r[1])
