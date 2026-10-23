// Сокращённый документ «Схема базы данных HoopMarket»: одна общая схема EN и RU, обозначения, краткая расшифровка
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, ImageRun, Table, TableRow, TableCell, WidthType,
  BorderStyle, ShadingType, LevelFormat, Footer, PageNumber, PageOrientation,
} = require('docx');

const DIR = __dirname;
const { entities, relations } = JSON.parse(fs.readFileSync(path.join(DIR, 'spec_compact.json'), 'utf8'));
const FONT = 'Times New Roman';

const run = (text, o = {}) => new TextRun({ text, font: FONT, size: 24, ...o });
const p = (text, o = {}) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, indent: { firstLine: 709 }, spacing: { after: 120, line: 276 }, ...o, children: Array.isArray(text) ? text : [run(text)] });
const h1 = (text, pageBreak = true) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: pageBreak, spacing: { after: 200 }, children: [run(text, { size: 32 })] });
const h2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 80 }, keepNext: true, children: [run(text, { size: 26, bold: true })] });
const bullets = (items) => items.map((t) => new Paragraph({ numbering: { reference: 'bullets', level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: 60 }, children: [run(t)] }));

const border = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const borders = { top: border, bottom: border, left: border, right: border };
function table(headers, rows, widths, size = 20) {
  const cell = (content, w, head) =>
    new TableCell({
      borders,
      width: { size: w, type: WidthType.DXA },
      shading: head ? { fill: 'E7E6E6', type: ShadingType.CLEAR, color: 'auto' } : undefined,
      margins: { top: 30, bottom: 30, left: 70, right: 70 },
      children: String(content).split('\n').map((line, i) => new Paragraph({ children: [run(line, { size, bold: head, color: i ? '555555' : undefined })] })),
    });
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, widths[i], true)) }), ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i], false)) }))],
  });
}
let tableNo = 0;
const tCap = (text) => new Paragraph({ spacing: { before: 160, after: 80 }, keepNext: true, children: [run(`Таблица ${++tableNo} – ${text}`)] });

let figNo = 0;
function figurePage(file, caption, land, reserve = 0) {
  const buf = fs.readFileSync(path.join(DIR, file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  // полезная область страницы в пикселях (96 dpi) при полях 1–1,5 см с местом под подпись
  const k = Math.min((land ? 1060 : 690) / w, ((land ? 660 : 990) - reserve) / h);
  figNo += 1;
  return {
    properties: { page: { size: land ? { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE } : { width: 11906, height: 16838 }, margin: { top: 567, right: 567, bottom: 567, left: 851 } } },
    footers: footer(),
    children: [
      new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new ImageRun({ type: 'png', data: buf, transformation: { width: Math.round(w * k), height: Math.round(h * k) }, altText: { name: 'er' + figNo, title: caption, description: caption } })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60 }, children: [run(`Рисунок ${figNo} – ${caption}`)] }),
    ],
  };
}

const portrait = { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, right: 850, bottom: 1134, left: 1701 } } };
const footer = () => ({ default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 20 })] })] }) });
const ru = (key) => entities.find((e) => e.key === key).ru.replace(/_/g, ' ');

// ---------- 1. Титул, общие сведения, обозначения ----------
const intro = [
  new Paragraph({ spacing: { before: 2600 }, alignment: AlignmentType.CENTER, children: [run('СХЕМА БАЗЫ ДАННЫХ', { size: 36, bold: true })] }),
  new Paragraph({ spacing: { before: 200 }, alignment: AlignmentType.CENTER, children: [run('веб-приложения «HoopMarket» — маркетплейса баскетбольной атрибутики', { size: 28 })] }),
  new Paragraph({ spacing: { before: 200 }, alignment: AlignmentType.CENTER, children: [run('ER-диаграмма на английском и русском языках, расшифровка таблиц и полей', { size: 24, italics: true })] }),
  new Paragraph({ spacing: { before: 3600 }, alignment: AlignmentType.CENTER, children: [run('2026')] }),

  h1('1. Общие сведения'),
  p('Данные HoopMarket хранятся в документо-ориентированной СУБД MongoDB; схемы коллекций (поля, типы, обязательность, индексы) задаются библиотекой Mongoose. Рабочая база — hoopmarket, для автотестов — отдельная база hoopmarket_test.'),
  p(`На общей схеме показаны ${entities.length} основных таблиц и ${relations.length} связи между ними. Для каждой таблицы указаны первичный ключ, внешние ключи и главные поля. Списки, которые MongoDB хранит внутри документа (позиции корзины, история статусов заказа, заявки и победители розыгрыша, кто использовал промокод, подписки на команды), показаны полями-массивами своей таблицы.`),
  p('Служебные коллекции на схему не вынесены, чтобы она оставалась читаемой: операции с балансом и баллами (transactions), уведомления (notifications), журнал действий администраторов (admin_actions), баннеры главной страницы (banners), счётчики номеров заказов (counters), подписки «Сообщить о поступлении» (stock_alerts) и таблицы размеров (size_charts). Они ссылаются на пользователей, заказы и товары и не влияют на структуру основных связей.'),
  p('Все суммы хранятся в целых рублях (Int). Остатки, деньги, промокоды и розыгрыши изменяются условными атомарными обновлениями (например, остаток уменьшается только при условии «остаток ≥ количества»), поэтому два покупателя не могут купить последнюю штуку размера одновременно.'),

  h1('2. Условные обозначения', false),
  p('Схема выполнена в нотации «вороньей лапки» (crow’s foot). Таблица — прямоугольник: в заголовке название, над чертой первичный ключ, под чертой остальные поля. Таблицы расположены по сетке, линии связей идут только по горизонтали и вертикали.'),
  tCap('Обозначения на схеме'),
  table(['Обозначение', 'Значение'], [
    ['Подчёркнутое поле над чертой', 'Первичный ключ (PK) — однозначно определяет запись'],
    ['● перед полем (английская схема)', 'Обязательное поле'],
    ['FK / (FK)', 'Внешний ключ — ссылка на запись другой таблицы'],
    ['UQ', 'Уникальное значение'],
    ['Array{…}, ObjectId[]', 'Массив внутри документа (список вложенных записей или ссылок)'],
    ['|| (две черты)', 'Ровно один'],
    ['|o (черта и кружок)', 'Ноль или один'],
    ['o< (кружок и «лапка»)', 'Ноль или много'],
    ['|< (черта и «лапка»)', 'Один или много'],
    ['Цвет заголовка', 'Голубой — каталог, оранжевый — пользователи, зелёный — покупки, сиреневый — перепродажа и релизы, жёлтый — активность'],
  ], [3300, 6055]),
  p('Типы: ObjectId — идентификатор MongoDB; String(n) — строка до n символов; Text(n) — длинный текст; Int — целое число (в скобках или после знака — допустимый диапазон); Boolean — да/нет; Date — дата и время; Enum(…) — значение из фиксированного списка; Object — вложенный объект.', { spacing: { before: 160, after: 120, line: 276 } }),
];

// ---------- 3. Расшифровка таблиц ----------
const details = [h1('4. Расшифровка таблиц и полей', false),
  p('Для каждой таблицы — назначение и поля: название в программе и на русском, тип, что хранит и зачем нужно.')];
entities.forEach((e, i) => {
  details.push(h2(`4.${i + 1}. ${e.ru.replace(/_/g, ' ')} (${e.en})`));
  details.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 80 }, keepNext: true, children: [run(e.purpose + ' ' + e.why, { size: 22 })] }));
  details.push(table(['Поле', 'Тип', 'Описание', 'Зачем нужно'],
    e.fields.map((x) => [`${x.en}\n${x.ru}`, x.type + (x.pk ? ', PK' : '') + (x.fk ? ', FK' : '') + (x.uq && !x.pk ? ', UQ' : ''),
      x.pk && x.en === '_id' ? 'Первичный ключ' : x.desc, x.pk && x.en === '_id' ? 'Однозначно определяет запись, на него ссылаются другие таблицы' : x.why]),
    [1900, 1750, 2750, 2955], 18));
});

// ---------- 5. Связи ----------
const kindText = {
  '||--o{': '1 : 0..N', '||--|{': '1 : 1..N', '|o--o{': '0..1 : 0..N', '||--o|': '1 : 0..1', '|o--o|': '0..1 : 0..1',
};
details.push(h1('5. Связи между таблицами'));
details.push(tCap('Связи между таблицами'));
details.push(table(['№', 'Родитель', 'Потомок', 'Тип', 'Смысл'],
  relations.map(([a, b, k, why], i) => [String(i + 1), ru(a), ru(b), kindText[k], why]), [450, 2000, 2200, 1150, 3555], 18));
details.push(h2('Ограничения целостности'));
details.push(...bullets([
  'Уникальные индексы: email пользователя; slug команды; артикул (sku) и пара {товар, размер}; номер заказа; код промокода; одна корзина на пользователя; пара {пользователь, товар} в отзывах и избранном.',
  'Одна заявка на розыгрыш на человека: заявка добавляется только если пользователя ещё нет в списке.',
  'Остаток, баланс и баллы списываются только при достаточном значении; статус заказа меняется только по допустимым переходам.',
  'Товары не удаляются, а скрываются (isActive = false), чтобы заказы и отзывы не ссылались на несуществующие записи.',
]));

const sections = [
  { properties: { ...portrait, titlePage: true }, footers: { ...footer(), first: new Footer({ children: [] }) }, children: intro },
  (() => { const s = figurePage('er-en.png', 'ER-диаграмма базы данных HoopMarket (английская версия, с типами данных)', true, 70); s.children.unshift(h1('3. ER-диаграмма', false)); return s; })(),
  figurePage('er-ru.png', 'ER-диаграмма базы данных HoopMarket (русская версия)', false),
  { properties: portrait, footers: footer(), children: details },
];

const doc = new Document({
  creator: 'HoopMarket',
  title: 'Схема базы данных HoopMarket',
  styles: {
    default: { document: { run: { font: FONT, size: 24 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 32, font: FONT }, paragraph: { spacing: { after: 200 }, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { size: 26, bold: true, font: FONT }, paragraph: { spacing: { before: 240, after: 80 }, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
  sections,
});
Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(path.join(DIR, 'Skhema-BD-HoopMarket.docx'), buf);
  console.log('ok');
});
