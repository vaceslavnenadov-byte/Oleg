// sizes.js — выбор размера, таблица размеров, подсказка по посадке, запомненные размеры
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const sizes = (HM.sizes = {});

  // Кнопки размеров: закончившиеся зачёркнуты, но их можно выбрать, чтобы подписаться на поступление
  sizes.selectorHtml = (variants, category, selectedId) =>
    html`<div class="flex flex-wrap gap-2" role="radiogroup" aria-label="${t('Размер')}" data-size-selector>${variants.map((v) =>
      raw(html`<button type="button" role="radio" aria-checked="${String(v.id) === String(selectedId)}"
        class="size-btn ${v.stock > 0 ? '' : 'out'} ${String(v.id) === String(selectedId) ? 'selected' : ''}"
        data-variant="${v.id}" data-size="${v.size}" data-stock="${v.stock}"
        title="${v.stock > 0 ? (v.stock <= 3 ? t('Осталось') + ': ' + v.stock : t('В наличии')) : t('Нет в наличии')}">
        ${HM.label.size(v.size, category)}${v.stock > 0 && v.stock <= 3 ? raw('<span class="absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-gold"></span>') : ''}</button>`))}</div>`;

  // Какой размер выбрать заранее: запомненный размер пользователя, если он в наличии
  sizes.preferred = (product) => {
    const user = HM.state.user;
    if (!user || !user.savedSizes) return null;
    const saved = product.category === 'sneakers' ? user.savedSizes.shoesUS : user.savedSizes.apparel;
    if (!saved) return null;
    const v = product.variants.find((x) => x.size === saved && x.stock > 0);
    return v ? v.id : null;
  };

  // Окно с таблицей размеров категории
  sizes.openChart = (product) => {
    const chart = product.sizeChart;
    if (!chart || !chart.rows.length) {
      HM.ui.info(t('Для этой категории таблица размеров пока не заполнена'));
      return;
    }
    // Показываем только колонки, где есть данные
    const cols = [
      ['size', t('Размер')],
      ['chest', t('Обхват груди, см')],
      ['waist', t('Обхват талии, см')],
      ['length', t('Длина, см')],
      ['footLength', t('Длина стопы, см')],
      ['eu', 'EU'],
      ['cm', t('Стелька, см')],
    ].filter(([key]) => chart.rows.some((r) => r[key] !== null && r[key] !== undefined && r[key] !== ''));
    const available = new Set(product.variants.map((v) => v.size));
    HM.ui.modal({
      title: `${t('Таблица размеров')}: ${chart.title || HM.label.category(product.category)}`,
      size: 'lg',
      body: html`<div class="table-wrap"><table class="table">
          <thead><tr>${cols.map(([, label]) => raw(html`<th>${label}</th>`))}</tr></thead>
          <tbody>${chart.rows.map((r) =>
            raw(html`<tr class="${available.has(r.size) ? '' : 'opacity-50'}">${cols.map(([key]) =>
              raw(html`<td class="${key === 'size' ? 'font-bold' : ''}">${key === 'size' ? HM.label.size(r.size, product.category) : r[key] === null || r[key] === undefined ? '—' : r[key]}</td>`))}</tr>`))}</tbody>
        </table></div>
        ${chart.note ? raw(html`<p class="text-sm text-muted mt-4"><i class="fa-solid fa-circle-info text-info"></i> ${chart.note}</p>`) : ''}
        <p class="text-xs text-muted mt-2">${t('Бледным показаны размеры, которых нет у этого товара.')}</p>`,
    });
  };

  // Подсказка по посадке из отзывов: «большинство пишет: в размер»
  sizes.fitHintHtml = (fit) => {
    if (!fit || !fit.total) return '';
    const labels = { small: t('маломерит'), true: t('в размер'), large: t('большемерит') };
    const icon = { small: 'fa-compress', true: 'fa-check', large: 'fa-expand' }[fit.verdict];
    const percent = Math.round((fit.counts[fit.verdict] / fit.total) * 100);
    return html`<div class="panel-2 px-3 py-2 text-sm flex items-center gap-2">
      <i class="fa-solid ${icon} text-accent"></i>
      <span>${t('Посадка по отзывам')}: <b>${t('большинство пишет')} «${labels[fit.verdict]}»</b>
      <span class="text-muted">(${percent}% ${t('из')} ${fit.total})</span></span></div>`;
  };
})();
