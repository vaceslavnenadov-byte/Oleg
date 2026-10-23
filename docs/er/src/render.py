# Отрисовка ER-диаграмм по сетке: таблицы в ячейках, связи — ортогональными линиями по промежуткам
import json, sys
from PIL import Image, ImageDraw, ImageFont

SPEC = json.load(open(__import__('os').environ.get('SPEC', 'spec.json')))
ENT = {e['key']: e for e in SPEC['entities']}
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
FB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

COLORS = {'Пользователи': '#FFE8CC', 'Каталог': '#D6EAFB', 'Покупки': '#D9F2DD', 'Перепродажа и релизы': '#EBDDF5', 'Активность': '#FFF6C7', 'Служебные': '#E9E9E9'}

def short_type(t):
    if t.startswith('Enum(') and len(t) > 30: return 'Enum'
    if t.startswith('Object{'): return 'Object'
    return t.split(' «')[0]

class Diagram:
    def __init__(self, grid, lang, refs=(), compact=False, font=22, gap=120):
        self.grid, self.lang, self.refs, self.compact = grid, lang, set(refs), compact
        self.f = ImageFont.truetype(F, font)
        self.fb = ImageFont.truetype(FB, font + 2)
        self.fu = font
        self.lh = int(font * 1.45)  # высота строки поля
        self.pad = int(font * 0.6)
        self.gap = gap
        self.M = 50
        self.keys = [k for row in grid for k in row if k]
        self.lines()

    # Строки внутри таблицы: (текст, первичный ключ?)
    def lines(self):
        self.content = {}
        for k in self.keys:
            e = ENT[k]
            title = e['en'] if self.lang == 'en' else e['ru']
            pk, rest = [], []
            for x in e['fields']:
                name = x['en'] if self.lang == 'en' else x['ru']
                if self.lang == 'en':
                    s = ('● ' if x.get('req') else '   ') + f"{name} : {short_type(x['type'])}"
                    if x.get('fk'): s += '  FK'
                    if x.get('uq') and not x.get('pk'): s += '  UQ'
                else:
                    s = name + (' (FK)' if x.get('fk') else '')
                (pk if x.get('pk') else rest).append(s)
            if self.compact or k in self.refs: rest = []
            if self.compact: pk = []
            self.content[k] = (title, pk, rest)

    def measure(self):
        d = ImageDraw.Draw(Image.new('RGB', (10, 10)))
        self.size = {}
        for k, (title, pk, rest) in self.content.items():
            w = d.textlength(title, font=self.fb) + 2 * self.pad + 10
            for s in pk + rest: w = max(w, d.textlength(s, font=self.f) + 2 * self.pad)
            head = self.lh + self.pad
            h = head + (len(pk) * self.lh + self.pad if pk else 0) + (len(rest) * self.lh + self.pad if rest else 0)
            if self.compact: h = head + 8
            self.size[k] = (int(max(w, 200 if self.compact else 220)), int(h))
        R, C = len(self.grid), max(len(r) for r in self.grid)
        self.colw = [max([self.size[self.grid[r][c]][0] for r in range(R) if c < len(self.grid[r]) and self.grid[r][c]] or [0]) for c in range(C)]
        self.rowh = [max([self.size[k][1] for k in self.grid[r] if k] or [0]) for r in range(R)]
        self.colx, x = [], self.M
        for w in self.colw: self.colx.append(x); x += w + self.gap
        self.W = x - self.gap + self.M
        self.rowy, y = [], self.M
        for h in self.rowh: self.rowy.append(y); y += h + self.gap
        self.H = y - self.gap + self.M
        self.box, self.pos = {}, {}
        for r, row in enumerate(self.grid):
            for c, k in enumerate(row):
                if not k: continue
                w, h = self.size[k]
                x0 = self.colx[c] + (self.colw[c] - w) // 2  # по центру столбца
                y0 = self.rowy[r]                             # по верху строки
                self.box[k] = (x0, y0, x0 + w, y0 + h)
                self.pos[k] = (r, c)

    # ---------- Маршрутизация ----------
    def lane(self, store, key):
        n = store.get(key, 0); store[key] = n + 1
        return (n + 1) // 2 * (1 if n % 2 else -1) * 20 if n else 0

    def side_point(self, k, side, used):
        x0, y0, x1, y1 = self.box[k]
        n = used.get((k, side), 0); used[(k, side)] = n + 1
        if side in ('top', 'bottom'):
            cx = (x0 + x1) / 2 + ((n + 1) // 2) * (1 if n % 2 else -1) * 34
            return (cx, y0 if side == 'top' else y1)
        top = y0 + self.lh + self.pad + self.lh // 2 + 4
        y = min(top + n * 30, y1 - 12)
        return (x0 if side == 'left' else x1, y)

    def side_free(self, k, side):
        x0, y0, x1, y1 = self.box[k]
        cap = max(1, int((y1 - (y0 + self.lh + self.pad + self.lh // 2 + 4)) // 30) + 1)
        return self.used.get((k, side), 0) < cap

    def route(self, a, b, kind):
        ra, ca = self.pos[a]; rb, cb = self.pos[b]
        L, Rr = self.box[a], self.box[b]
        pts = None
        hch = lambda r_between: self.rowy[r_between] - self.gap / 2  # канал над строкой r
        vch = lambda c_between: self.colx[c_between] - self.gap / 2  # канал слева от столбца c
        if ra == rb and abs(ca - cb) == 1:
            # соседи в строке — прямая горизонтальная линия; точки подключения разнесены
            left, right = (a, b) if ca < cb else (b, a)
            y = max(self.side_point(left, 'right', self.used)[1], self.side_point(right, 'left', self.used)[1])
            y = min(y, min(self.box[left][3], self.box[right][3]) - 12)
            pts = [(self.box[left][2], y), (self.box[right][0], y)]
            if left != a: pts.reverse()
        elif ca == cb and abs(ra - rb) == 1:
            top, bot = (a, b) if ra < rb else (b, a)
            x1 = self.side_point(top, 'bottom', self.used)[0]; x2 = self.side_point(bot, 'top', self.used)[0]
            lo = max(self.box[top][0], self.box[bot][0]) + 20; hi = min(self.box[top][2], self.box[bot][2]) - 20
            x = min(max((x1 + x2) / 2, lo), hi)
            pts = [(x, self.box[top][3]), (x, self.box[bot][1])]
            if top != a: pts.reverse()
        elif ra == rb:
            # одна строка, не соседи — через канал под строкой
            yc = self.rowy[ra] + self.rowh[ra] + self.gap / 2 + self.lane(self.hlanes, ra + 1)
            p1 = self.side_point(a, 'bottom', self.used); p2 = self.side_point(b, 'bottom', self.used)
            pts = [p1, (p1[0], yc), (p2[0], yc), p2]
        elif ca == cb:
            # один столбец, не соседи — через канал справа от столбца
            xc = self.colx[ca] + self.colw[ca] + self.gap / 2 + self.lane(self.vlanes, ca + 1)
            p1 = self.side_point(a, 'right', self.used); p2 = self.side_point(b, 'right', self.used)
            pts = [p1, (xc, p1[1]), (xc, p2[1]), p2]
        elif not self.side_free(a, 'right' if cb > ca else 'left'):
            # сбоку у таблицы нет места: выход сверху/снизу в горизонтальный канал, затем вертикальный канал у цели, вход сбоку
            p1 = self.side_point(a, 'bottom' if rb > ra else 'top', self.used)
            yc = (self.rowy[ra] + self.rowh[ra] + self.gap / 2 if rb > ra else self.rowy[ra] - self.gap / 2) + self.lane(self.hlanes, ra + 1 if rb > ra else ra)
            vc = cb if cb > ca else cb + 1
            xc = (vch(vc) if vc < len(self.colx) else self.colx[-1] + self.colw[-1] + self.gap / 2) + self.lane(self.vlanes, vc)
            p2 = self.side_point(b, 'left' if cb > ca else 'right', self.used)
            pts = [p1, (p1[0], yc), (xc, yc), (xc, p2[1]), p2]
        else:
            # выход сбоку в вертикальный канал, затем в горизонтальный канал у строки цели, вход сверху/снизу
            side = 'right' if cb > ca else 'left'
            vc = ca + 1 if cb > ca else ca
            xc = vch(vc) if vc < len(self.colx) else self.colx[-1] + self.colw[-1] + self.gap / 2
            xc += self.lane(self.vlanes, vc)
            p1 = self.side_point(a, side, self.used)
            if rb > ra:
                yc = hch(rb) + self.lane(self.hlanes, rb); p2 = self.side_point(b, 'top', self.used)
            else:
                yc = self.rowy[rb] + self.rowh[rb] + self.gap / 2 + self.lane(self.hlanes, rb + 1); p2 = self.side_point(b, 'bottom', self.used)
            pts = [p1, (xc, p1[1]), (xc, yc), (p2[0], yc), p2]
        return pts

    # ---------- Рисование ----------
    def end(self, d, p, q, marks, s, left_side=False):
        # p — точка на рамке, q — следующая точка линии (направление наружу)
        import math
        dx, dy = q[0] - p[0], q[1] - p[1]
        ln = math.hypot(dx, dy) or 1
        ux, uy = dx / ln, dy / ln
        px, py = -uy, ux
        P = lambda t, o=0: (p[0] + ux * t * s + px * o * s, p[1] + uy * t * s + py * o * s)
        lw = max(2, int(2 * s))
        col = '#222222'
        t = 0
        if marks.endswith('{'):  # «лапка» у рамки
            d.line([P(16), P(0, -9)], fill=col, width=lw); d.line([P(16), P(0, 9)], fill=col, width=lw); d.line([P(16), P(0)], fill=col, width=lw)
            t = 16
        sym = marks.replace('{', '')
        # символы в порядке от рамки наружу
        # символ, ближайший к таблице, — максимальная кратность; дальний — минимальная
        order = sym if left_side else sym[::-1]
        for ch in order:
            t += 7
            if ch == '|':
                d.line([P(t, -9), P(t, 9)], fill=col, width=lw)
            elif ch == 'o':
                t += 5
                c = P(t); r = 6 * s
                d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], outline=col, fill='white', width=lw)
                t += 5

    def draw(self, path, scale=1):
        self.measure()
        self.used, self.hlanes, self.vlanes, self.hstraight, self.vstraight = {}, {}, {}, {}, {}
        keys = set(self.keys)
        rels = [r for r in SPEC['relations'] if r[0] in keys and r[1] in keys and not (r[0] in self.refs and r[1] in self.refs)]
        # Сначала прямые связи между соседями (они занимают лучшие точки на рамке), потом обходные
        def adjacent(r):
            (ra, ca), (rb, cb) = self.pos[r[0]], self.pos[r[1]]
            return (ra == rb and abs(ca - cb) == 1) or (ca == cb and abs(ra - rb) == 1)
        rels.sort(key=lambda r: 0 if adjacent(r) else 1)
        routes = [(r, self.route(r[0], r[1], r[2])) for r in rels]
        # холст расширяется, если обходной канал вышел за крайний столбец или строку
        mx = max([self.W] + [int(p[0]) + self.M for _, pts in routes for p in pts])
        my = max([self.H] + [int(p[1]) + self.M for _, pts in routes for p in pts])
        im = Image.new('RGB', (mx, my), 'white')
        d = ImageDraw.Draw(im)
        for r, pts in routes:
            d.line(pts, fill='#333333', width=2, joint='curve')
        # таблицы поверх линий
        for k in self.keys:
            x0, y0, x1, y1 = self.box[k]
            title, pk, rest = self.content[k]
            ref = k in self.refs
            fill = '#FAFAFA' if ref else COLORS.get(ENT[k]['group'], '#EEEEEE')
            d.rectangle([x0, y0, x1, y1], fill='white', outline='#222222', width=2)
            hh = self.lh + self.pad
            d.rectangle([x0, y0, x1, y0 + hh], fill=fill, outline='#222222', width=2)
            tw = d.textlength(title, font=self.fb)
            d.text(((x0 + x1 - tw) / 2, y0 + self.pad * 0.6), title, font=self.fb, fill='#111111')
            if ref:  # пунктирная рамка для таблиц из других схем
                for xx in range(int(x0) + 8, int(x1) - 8, 14):
                    d.line([(xx, y1), (min(xx + 6, x1 - 8), y1)], fill='white', width=3)
                for yy in range(int(y0 + hh) + 8, int(y1) - 8, 14):
                    for xs in (x0, x1): d.line([(xs, yy), (xs, min(yy + 6, y1 - 8))], fill='white', width=3)
            y = y0 + hh + self.pad // 2
            for s in pk:
                d.text((x0 + self.pad, y), s, font=self.f, fill='#111111')
                # подчёркивание имени ключа
                name = s.replace('● ', '').strip().split(' : ')[0].split(' (FK)')[0]
                off = d.textlength(s[: s.index(name)] if name in s else '', font=self.f)
                nw = d.textlength(name, font=self.f)
                d.line([(x0 + self.pad + off, y + self.fu + 3), (x0 + self.pad + off + nw, y + self.fu + 3)], fill='#111111', width=1)
                y += self.lh
            if pk and rest:
                y += self.pad // 2
                d.line([(x0, y), (x1, y)], fill='#222222', width=2)
                y += self.pad // 2
            for s in rest:
                d.text((x0 + self.pad, y), s, font=self.f, fill='#222222')
                y += self.lh
        # концы связей поверх рамок
        for r, pts in routes:
            left, right = r[2].split('--')
            self.end(d, pts[0], pts[1], left, 1.3, left_side=True)
            self.end(d, pts[-1], pts[-2], right, 1.3)
        im.save(path)
        return im.size

if __name__ == '__main__':
    pass


# ---------- Обзорная блок-схема: подсистемы и их таблицы ----------
def overview(path, lang, groups, font=24):
    f = ImageFont.truetype(F, font); fb = ImageFont.truetype(FB, font + 4); fs = ImageFont.truetype(F, font - 4)
    d0 = ImageDraw.Draw(Image.new('RGB', (10, 10)))
    lh = int(font * 1.6); pad = 22; gap = 70; M = 50
    cols = 3
    boxes = []
    for g in groups:
        title = g['title_en'] if lang == 'en' else g['title']
        names = [(ENT[k]['en'] if lang == 'en' else ENT[k]['ru']) + ('*' if ENT[k].get('embedded') else '') for k in g['keys']]
        w = max([d0.textlength(title, font=fb)] + [d0.textlength('▪ ' + n, font=f) for n in names]) + 2 * pad
        h = lh + pad * 2 + len(names) * lh
        boxes.append((title, names, w, h, g['color']))
    W = int(max(b[2] for b in boxes))
    rows = (len(boxes) + cols - 1) // cols
    rowh = [max(b[3] for b in boxes[r * cols:(r + 1) * cols]) for r in range(rows)]
    IW = M * 2 + cols * W + (cols - 1) * gap
    IH = M * 2 + sum(rowh) + (rows - 1) * gap + 50
    im = Image.new('RGB', (IW, int(IH)), 'white'); d = ImageDraw.Draw(im)
    y = M
    for r in range(rows):
        for c in range(cols):
            i = r * cols + c
            if i >= len(boxes): continue
            title, names, w, h, color = boxes[i]
            x = M + c * (W + gap)
            d.rounded_rectangle([x, y, x + W, y + rowh[r]], radius=14, fill='white', outline='#222222', width=3)
            d.rounded_rectangle([x, y, x + W, y + lh + pad], radius=14, fill=color, outline='#222222', width=3)
            d.rectangle([x + 2, y + lh + pad - 14, x + W - 2, y + lh + pad - 2], fill=color)
            d.line([(x, y + lh + pad), (x + W, y + lh + pad)], fill='#222222', width=3)
            tw = d.textlength(title, font=fb)
            d.text((x + (W - tw) / 2, y + pad / 2), title, font=fb, fill='#111111')
            yy = y + lh + pad + pad / 2
            for n in names:
                d.text((x + pad, yy), '▪ ' + n, font=f, fill='#222222'); yy += lh
        y += rowh[r] + gap
    note = '* — stored as an embedded array inside a parent document' if lang == 'en' else '* — хранится вложенным массивом внутри родительского документа'
    d.text((M, IH - M - 10), note, font=fs, fill='#444444')
    im.save(path)
    return im.size
