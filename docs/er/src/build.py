from render import Diagram
from layouts import DIAGRAMS, GROUPS
from render import overview
import sys
only = sys.argv[1:] 
for name, title, grid, refs in DIAGRAMS:
    if only and name not in only: continue
    for lang in ('en', 'ru'):
        size = Diagram(grid, lang, refs).draw(f'{name}-{lang}.png')
        print(name, lang, size)
if not only or 'overview' in only:
    for lang in ('en', 'ru'):
        print('overview', lang, overview(f'00-overview-{lang}.png', lang, GROUPS))
