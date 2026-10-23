# Сборка общей ER-диаграммы: таблицы по сетке, связи ортогональными линиями
import os
os.environ.setdefault('SPEC', 'spec_compact.json')
from render import Diagram
N = None
GRID = [['players', 'teams', 'promo_codes', 'carts'],
        ['variants', 'products', 'drops', 'users'],
        ['order_items', 'resale_listings', 'favorites', 'orders'],
        [N, N, 'reviews', N]]
for lang in ('en', 'ru'):
    print(lang, Diagram(GRID, lang, font=20, gap=190).draw(f'../er-{lang}.png'))
