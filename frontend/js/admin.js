// admin.js — панель администратора: вкладки разделов, таблицы, формы редактирования
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const admin = (HM.admin = { tabs: [] });

  admin.addTab = (tab) => {
    admin.tabs.push(tab);
    admin.tabs.sort((a, b) => a.order - b.order);
  };

  // ======================================================================
  // Общие помощники
  // ======================================================================

  // Универсальная форма в модальном окне. fields: [{ name, label, type, options, value, required, hint, full }]
  admin.formModal = ({ title, fields, submitText = t('Сохранить'), size = 'lg', onSubmit }) => {
    const fieldHtml = (f) => {
      const val = f.value === undefined || f.value === null ? '' : f.value;
      const id = 'af-' + f.name;
      let input;
      if (f.type === 'select') {
        input = html`<select id="${id}" name="${f.name}" class="select">${(f.options || []).map(([v, l]) =>
          raw(html`<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${l}</option>`))}</select>`;
      } else if (f.type === 'textarea') {
        input = html`<textarea id="${id}" name="${f.name}" class="textarea" maxlength="${f.max || 3000}">${val}</textarea>`;
      } else if (f.type === 'checkbox') {
        return html`<label class="checkbox ${f.full ? 'sm:col-span-2' : ''}"><input type="checkbox" name="${f.name}" ${val ? 'checked' : ''}><span>${f.label}</span></label>`;
      } else {
        input = html`<input id="${id}" name="${f.name}" class="input" type="${f.type || 'text'}" value="${val}" ${f.max ? raw(`maxlength="${f.max}"`) : ''} ${f.step ? raw(`step="${f.step}"`) : ''}>`;
      }
      return html`<div class="${f.full ? 'sm:col-span-2' : ''}"><label class="label" for="${id}">${f.label}${f.required ? ' *' : ''}</label>${raw(input)}
        ${f.hint ? raw(html`<p class="text-xs text-muted mt-1">${f.hint}</p>`) : ''}</div>`;
    };
    const m = HM.ui.modal({
      title,
      size,
      body: html`<form class="grid sm:grid-cols-2 gap-4" novalidate>${raw(fields.map(fieldHtml).join(''))}
        <div class="sm:col-span-2 flex justify-end gap-2 pt-2"><button type="button" class="btn btn-secondary" data-cancel>${t('Отмена')}</button>
        <button class="btn btn-primary">${submitText}</button></div></form>`,
    });
    const form = m.root.querySelector('form');
    m.root.querySelector('[data-cancel]').addEventListener('click', () => m.close());
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = {};
      for (const f of fields) {
        const el = form.elements[f.name];
        if (!el) continue;
        if (f.type === 'checkbox') values[f.name] = el.checked;
        else if (f.type === 'number') values[f.name] = el.value === '' ? null : Number(el.value);
        else values[f.name] = el.value.trim();
        if (f.required && (values[f.name] === '' || values[f.name] === null)) {
          el.classList.add('invalid');
          return HM.ui.warning(t('Заполните поле «{f}»', { f: f.label }));
        }
      }
      await HM.ui.withLoading(e.submitter, async () => {
        try {
          await onSubmit(values);
          m.close();
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    });
    return m;
  };

  // Таблица: columns [{ title, render(item) → html, cls }]
  admin.table = (items, columns, empty = t('Нет данных')) =>
    items.length
      ? html`<div class="table-wrap"><table class="table"><thead><tr>${columns.map((c) => raw(html`<th class="${c.cls || ''}">${c.title}</th>`))}</tr></thead>
          <tbody>${items.map((it) => raw(`<tr>${columns.map((c) => `<td class="${c.cls || ''}">${c.render(it)}</td>`).join('')}</tr>`))}</tbody></table></div>`
      : HM.ui.empty('fa-inbox', empty);

  // Список с пагинацией и фильтрами: loader(page) → { items, page, pages }, render(data) → html
  admin.paged = (box, { loader, render }) => {
    let page = 1;
    const load = async () => {
      box.innerHTML = HM.ui.skeletonLines(6);
      try {
        const data = await loader(page);
        box.innerHTML = render(data) + HM.ui.pagination(data.page || 1, data.pages || 1);
      } catch (err) {
        box.innerHTML = HM.ui.errorState(err);
      }
    };
    box.addEventListener('click', (e) => {
      const p = e.target.closest('[data-page]');
      if (p && !p.disabled && p.closest('nav')) {
        page = Number(p.dataset.page);
        load();
      }
    });
    return {
      load,
      reset() {
        page = 1;
        return load();
      },
    };
  };

  // Действие с подтверждением и обновлением
  admin.act = async ({ confirm, call, success, after }) => {
    if (confirm && !(await HM.ui.confirm(confirm))) return;
    try {
      await call();
      if (success) HM.ui.success(success);
      if (after) after();
    } catch (err) {
      HM.ui.apiError(err);
    }
  };

  const toLocalInput = (d) => {
    const date = new Date(d);
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };
  const teamOptions = (withEmpty = true) => [
    ...(withEmpty ? [['', '—']] : []),
    ...HM.state.teams.map((tm) => [tm.id, `${tm.city} ${tm.name}`]),
  ];

  // ======================================================================
  // Статистика и графики
  // ======================================================================
  // Скачивание CSV: GET-запрос с cookie сессии, файл отдаёт сервер
  admin.downloadCsv = (path) => {
    const a = document.createElement('a');
    a.href = '/api' + path;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const charts = [];
  function chartTheme() {
    const css = getComputedStyle(document.documentElement);
    const get = (n) => css.getPropertyValue(n).trim();
    return { accent: get('--hm-accent'), muted: get('--hm-muted'), line: get('--hm-line'), text: get('--hm-text'), panel: get('--hm-panel') };
  }
  // Один цвет на величину (выручка), одна ось, подсказки при наведении
  function barChart(canvas, labels, values, { horizontal = false, money = true } = {}) {
    const th = chartTheme();
    const fmt = (v) => (money ? HM.fmtPrice(v) : HM.fmtNumber(v));
    charts.push(new window.Chart(canvas, {
      type: 'bar',
      data: { labels, datasets: [{ data: values, backgroundColor: th.accent, borderRadius: 4, borderSkipped: false, maxBarThickness: 28 }] },
      options: {
        indexAxis: horizontal ? 'y' : 'x',
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmt(c.parsed[horizontal ? 'x' : 'y']) } } },
        // Подписи категорий — стандартные, у оси значений — форматированные числа
        scales: horizontal
          ? { x: { beginAtZero: true, ticks: { color: th.muted, callback: (v) => HM.fmtNumber(v) }, grid: { color: th.line } }, y: { ticks: { color: th.muted }, grid: { display: false } } }
          : { x: { ticks: { color: th.muted }, grid: { display: false } }, y: { beginAtZero: true, ticks: { color: th.muted, callback: (v) => HM.fmtNumber(v) }, grid: { color: th.line } } },
      },
    }));
  }
  function lineChart(canvas, labels, values) {
    const th = chartTheme();
    charts.push(new window.Chart(canvas, {
      type: 'line',
      data: { labels, datasets: [{ data: values, borderColor: th.accent, backgroundColor: th.accent, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, cubicInterpolationMode: 'monotone', fill: false }] },
      options: {
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => HM.fmtPrice(c.parsed.y) } } },
        scales: {
          x: { ticks: { color: th.muted, maxTicksLimit: 8 }, grid: { color: 'transparent' } },
          y: { beginAtZero: true, ticks: { color: th.muted, callback: (v) => HM.fmtNumber(v) }, grid: { color: th.line } },
        },
      },
    }));
  }

  admin.addTab({
    key: 'stats',
    order: 10,
    icon: 'fa-chart-line',
    label: () => t('Статистика'),
    async render(box, query) {
      while (charts.length) charts.pop().destroy();
      const days = Number(query && query.days) || 30;
      box.innerHTML = HM.ui.skeletonLines(8);
      const s = await HM.api('/admin/stats' + HM.toQuery({ days }));
      const tile = (icon, label, value, hint = '') => html`<div class="panel-2 p-4"><div class="text-xs text-muted"><i class="fa-solid ${icon} text-accent"></i> ${label}</div>
        <div class="text-2xl font-black mt-1">${value}</div>${hint ? raw(html`<div class="text-xs text-muted">${hint}</div>`) : ''}</div>`;
      const dataTable = (rows, cols) => html`<details class="mt-2"><summary class="text-xs text-muted cursor-pointer">${t('Показать таблицей')}</summary>
        ${raw(admin.table(rows, cols))}</details>`;
      box.innerHTML = html`<div class="flex flex-wrap gap-2 items-center mb-5">
          <div class="flex gap-1">${[7, 30, 90, 365].map((d) => raw(html`<a href="#/admin?tab=stats&days=${d}" class="tab-btn ${d === days ? 'active' : ''}">${d} ${t('дн.')}</a>`))}</div>
          <div class="ml-auto flex flex-wrap gap-2">
            <button class="btn btn-secondary btn-sm" data-csv="/admin/export/orders.csv?days=${days}"><i class="fa-solid fa-file-csv"></i> ${t('Заказы CSV')}</button>
            <button class="btn btn-secondary btn-sm" data-csv="/admin/export/stock.csv"><i class="fa-solid fa-file-csv"></i> ${t('Остатки CSV')}</button>
          </div></div>
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
          ${raw(tile('fa-sack-dollar', t('Выручка'), HM.fmtPrice(s.summary.revenue), t('оплаченные и выполненные заказы')))}
          ${raw(tile('fa-box', t('Заказов'), HM.fmtNumber(s.summary.orders), t('средний чек') + ' ' + HM.fmtPrice(s.summary.avgCheck)))}
          ${raw(tile('fa-arrows-rotate', t('Комиссия перепродажи'), HM.fmtPrice(s.summary.resaleFees)))}
          ${raw(tile('fa-user-plus', t('Новых покупателей'), HM.fmtNumber(s.summary.newUsers), `${t('на проверке')}: ${s.summary.pendingAuth} · ${t('релизов')}: ${s.summary.openDrops}`))}
        </div>
        <section class="panel-2 p-4 mb-4"><h3 class="font-bold mb-3">${t('Выручка по дням')}</h3><div class="h-64"><canvas data-c="day" aria-label="${t('Выручка по дням')}"></canvas></div></section>
        <div class="grid lg:grid-cols-2 gap-4 mb-4">
          <section class="panel-2 p-4"><h3 class="font-bold mb-3">${t('Выручка по категориям')}</h3><div class="h-64"><canvas data-c="cat"></canvas></div>
            ${raw(dataTable(s.byCategory, [{ title: t('Категория'), render: (c) => HM.esc(t(c.label)) }, { title: t('Шт.'), render: (c) => String(c.units) }, { title: t('Выручка'), cls: 'text-right', render: (c) => HM.esc(HM.fmtPrice(c.revenue)) }]))}</section>
          <section class="panel-2 p-4"><h3 class="font-bold mb-3">${t('Топ команд по выручке')}</h3><div class="h-64"><canvas data-c="team"></canvas></div>
            ${raw(dataTable(s.byTeam, [{ title: t('Команда'), render: (c) => HM.esc(c.name) }, { title: t('Шт.'), render: (c) => String(c.units) }, { title: t('Выручка'), cls: 'text-right', render: (c) => HM.esc(HM.fmtPrice(c.revenue)) }]))}</section>
        </div>
        <div class="grid lg:grid-cols-2 gap-4">
          <section class="panel-2 p-4"><h3 class="font-bold mb-3">${t('Топ игроков по продажам')}</h3>
            ${raw(admin.table(s.topPlayers, [
              { title: '#', render: (p) => html`<b class="text-accent">${p.number === null ? '' : p.number}</b>` },
              { title: t('Игрок'), render: (p) => html`<a href="#/player/${p.slug}" class="hover:text-accent">${p.name}</a>` },
              { title: t('Шт.'), render: (p) => String(p.units) },
              { title: t('Выручка'), cls: 'text-right whitespace-nowrap', render: (p) => HM.esc(HM.fmtPrice(p.revenue)) },
            ], t('Продаж пока нет')))}</section>
          <section class="panel-2 p-4"><h3 class="font-bold mb-3"><i class="fa-solid fa-triangle-exclamation" style="color:var(--hm-warn)"></i> ${t('Размеры, которые заканчиваются')}</h3>
            ${raw(admin.table(s.lowStock, [
              { title: t('Товар'), render: (x) => html`<a href="#/product/${x.productId}" class="hover:text-accent text-sm">${x.title}</a><div class="text-xs text-muted">${x.sku}</div>` },
              { title: t('Размер'), render: (x) => html`<b>${HM.label.size(x.size, x.category)}</b>` },
              { title: t('Остаток'), cls: 'text-right', render: (x) => (x.stock === 0 ? html`<span class="chip chip-err">${t('нет')}</span>` : html`<span class="chip" style="color:var(--hm-warn)">${x.stock}</span>`) },
            ], t('Все размеры в достатке')))}</section>
        </div>`;
      box.onclick = (e) => {
        const b = e.target.closest('[data-csv]');
        if (b) admin.downloadCsv(b.dataset.csv);
      };
      if (!window.Chart) return;
      const shortDate = (d) => new Date(d).toLocaleDateString(HM.i18n.lang === 'en' ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'short' });
      lineChart(box.querySelector('[data-c=day]'), s.byDay.map((d) => shortDate(d.date)), s.byDay.map((d) => d.revenue));
      barChart(box.querySelector('[data-c=cat]'), s.byCategory.map((c) => t(c.label)), s.byCategory.map((c) => c.revenue), { horizontal: true });
      barChart(box.querySelector('[data-c=team]'), s.byTeam.map((c) => c.name), s.byTeam.map((c) => c.revenue), { horizontal: true });
    },
  });

  // ======================================================================
  // Заказы
  // ======================================================================
  admin.addTab({
    key: 'orders',
    order: 20,
    icon: 'fa-box',
    label: () => t('Заказы'),
    render(box) {
      const statuses = HM.state.meta.orderStatuses;
      box.innerHTML = html`<form class="flex flex-wrap gap-2 mb-4" data-f>
          <input class="input w-56" name="q" placeholder="${t('Номер или email')}">
          <select class="select w-44" name="status"><option value="">${t('Все статусы')}</option>${Object.keys(statuses).map((s) => raw(html`<option value="${s}">${HM.label.status(s)}</option>`))}</select>
          <select class="select w-40" name="type"><option value="">${t('Все типы')}</option><option value="shop">${t('Магазин')}</option><option value="resale">${t('Перепродажа')}</option></select>
        </form><div data-list></div>`;
      const form = box.querySelector('[data-f]');
      const list = admin.paged(box.querySelector('[data-list]'), {
        loader: (page) => HM.api('/admin/orders' + HM.toQuery({ ...Object.fromEntries(new FormData(form)), page })),
        render: (d) => admin.table(d.items, [
          { title: t('Заказ'), render: (o) => html`<b>${o.number}</b>${o.type === 'resale' ? raw(html`<br><span class="chip chip-info">${t('Перепродажа')}</span>`) : ''}<div class="text-xs text-muted">${HM.fmtDate(o.createdAt, true)}</div>` },
          { title: t('Покупатель'), render: (o) => html`${o.userEmail}<div class="text-xs text-muted">${o.address.city}</div>` },
          { title: t('Состав'), render: (o) => html`${o.items.map((i) => raw(html`<div class="text-xs">${i.title} · ${i.size} × ${i.quantity}${i.personalization ? ` · ${i.personalization.name} #${i.personalization.number}` : ''}</div>`))}` },
          { title: t('Сумма'), cls: 'text-right whitespace-nowrap', render: (o) => html`<b>${HM.fmtPrice(o.total)}</b>` },
          { title: t('Статус'), render: (o) => HM.orders.statusChip(o.status) },
          { title: '', cls: 'text-right', render: (o) => html`<div class="flex flex-wrap gap-1 justify-end">${(o.next || []).map((s) =>
            raw(html`<button class="btn btn-sm ${s === 'cancelled' ? 'btn-secondary text-err' : 'btn-secondary'}" data-status="${s}" data-id="${o.id}" data-number="${o.number}">${HM.label.status(s)}</button>`))}</div>` },
        ]),
      });
      form.addEventListener('change', list.reset);
      form.addEventListener('input', HM.debounce(list.reset, 400));
      form.addEventListener('submit', (e) => e.preventDefault());
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-status]');
        if (!b) return;
        const to = b.dataset.status;
        admin.act({
          confirm: { title: t('Заказ {n}', { n: b.dataset.number }), text: t('Перевести в статус «{s}»?', { s: HM.label.status(to) }) + (to === 'cancelled' ? ' ' + t('Деньги и баллы вернутся покупателю.') : ''), okText: t('Подтвердить'), danger: to === 'cancelled' },
          call: () => HM.api(`/admin/orders/${b.dataset.id}/status`, { method: 'PATCH', body: { status: to } }),
          success: t('Статус изменён'),
          after: list.load,
        });
      });
      list.load();
    },
  });

  // ======================================================================
  // Товары и размеры
  // ======================================================================
  function productFields(p = {}) {
    const meta = HM.state.meta;
    const subs = [['', '—']];
    for (const [cat, c] of Object.entries(meta.categories)) for (const [k, l] of Object.entries(c.sub)) subs.push([k, `${t(c.label)}: ${t(l)}`]);
    return [
      { name: 'title', label: t('Название'), required: true, value: p.title, full: true, max: 140 },
      { name: 'category', label: t('Категория'), type: 'select', options: Object.entries(meta.categories).map(([k, c]) => [k, t(c.label)]), value: p.category },
      { name: 'subcategory', label: t('Подкатегория'), type: 'select', options: subs, value: p.subcategory },
      { name: 'brand', label: t('Бренд'), required: true, value: p.brand, max: 40 },
      { name: 'teamId', label: t('Команда'), type: 'select', options: teamOptions(), value: p.teamId },
      { name: 'playerId', label: t('Игрок (id)'), value: p.playerId || '', hint: t('Можно оставить пустым; id игрока — во вкладке «Команды и игроки»'), max: 24 },
      { name: 'edition', label: t('Версия'), type: 'select', options: [['', '—'], ...Object.entries(meta.editions).map(([k, e]) => [k, e.label])], value: p.edition },
      { name: 'kit', label: t('Комплект'), type: 'select', options: [['', '—'], ...Object.entries(meta.kits).map(([k, l]) => [k, t(l)])], value: p.kit },
      { name: 'season', label: t('Сезон'), value: p.season || '2025-26', max: 7 },
      { name: 'gender', label: t('Для кого'), type: 'select', options: Object.entries(meta.genders).map(([k, l]) => [k, t(l)]), value: p.gender || 'men' },
      { name: 'price', label: t('Цена, ₽'), type: 'number', required: true, value: p.price },
      { name: 'oldPrice', label: t('Старая цена, ₽ (для скидки)'), type: 'number', value: p.oldPrice },
      { name: 'material', label: t('Материал'), value: p.material, full: true, max: 120 },
      { name: 'description', label: t('Описание'), type: 'textarea', value: p.description, full: true },
      { name: 'personalizable', label: t('Можно нанести имя и номер'), type: 'checkbox', value: p.personalizable },
      { name: 'isAllStar', label: 'All-Star', type: 'checkbox', value: p.isAllStar },
      { name: 'isActive', label: t('Показывать в каталоге'), type: 'checkbox', value: p.isActive !== false },
    ];
  }
  const cleanProduct = (v) => ({ ...v, teamId: v.teamId || null, playerId: v.playerId || null, edition: v.edition || null, kit: v.kit || null, subcategory: v.subcategory || '', oldPrice: v.oldPrice || null });

  async function variantsModal(productId, onDone) {
    const { product, variants } = await HM.api('/admin/products/' + productId);
    const meta = HM.state.meta;
    const all = [...meta.sizes.apparel, ...meta.sizes.authentic, meta.sizes.oneSize, ...meta.sizes.shoesUS];
    const m = HM.ui.modal({
      title: t('Размеры и остатки') + ': ' + product.title,
      size: 'lg',
      body: html`<div class="table-wrap"><table class="table"><thead><tr><th>${t('Размер')}</th><th>${t('Артикул')}</th><th>${t('Остаток')}</th><th></th></tr></thead>
        <tbody>${variants.map((x) => raw(html`<tr data-variant="${x._id}"><td class="font-bold">${HM.label.size(x.size, product.category)}</td><td class="text-xs text-muted">${x.sku}</td>
          <td><input class="input w-24 !min-h-[34px]" type="number" min="0" value="${x.stock}" data-stock></td>
          <td class="text-right whitespace-nowrap"><button class="btn btn-sm btn-secondary" data-save>${t('Сохранить')}</button>
          <button class="icon-btn" data-del aria-label="${t('Удалить')}"><i class="fa-regular fa-trash-can"></i></button></td></tr>`))}</tbody></table></div>
        <form class="flex flex-wrap gap-2 items-end mt-4 panel-2 p-3" data-add>
          <div><label class="label">${t('Новый размер')}</label><select class="select w-32" name="size">${all.map((s) => raw(html`<option value="${s}">${HM.label.size(s)}</option>`))}</select></div>
          <div><label class="label">${t('Остаток')}</label><input class="input w-24" type="number" min="0" name="stock" value="5"></div>
          <div class="flex-1 min-w-[140px]"><label class="label">${t('Артикул')}</label><input class="input" name="sku" maxlength="40" placeholder="LAL-0001-M"></div>
          <button class="btn btn-primary">${t('Добавить')}</button></form>
        <p class="text-xs text-muted mt-2">${t('Когда остаток закончившегося размера становится больше нуля, подписчики «Сообщить о поступлении» получают уведомление.')}</p>`,
      onClose: onDone,
    });
    m.root.addEventListener('click', async (e) => {
      const row = e.target.closest('[data-variant]');
      if (!row) return;
      if (e.target.closest('[data-save]')) {
        try {
          const res = await HM.api('/admin/variants/' + row.dataset.variant, { method: 'PATCH', body: { stock: Number(row.querySelector('[data-stock]').value) } });
          HM.ui.success(res.notified ? t('Остаток сохранён, уведомлений отправлено: {n}', { n: res.notified }) : t('Остаток сохранён'));
        } catch (err) {
          HM.ui.apiError(err);
        }
      }
      if (e.target.closest('[data-del]')) {
        admin.act({
          confirm: { title: t('Удалить размер?'), text: t('Если размер лежит в корзинах, удалить его нельзя — обнулите остаток.'), okText: t('Удалить'), danger: true },
          call: () => HM.api('/admin/variants/' + row.dataset.variant, { method: 'DELETE' }),
          after: () => row.remove(),
        });
      }
    });
    m.root.querySelector('[data-add]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      try {
        await HM.api(`/admin/products/${productId}/variants`, { method: 'POST', body: { size: fd.size, stock: Number(fd.stock), sku: fd.sku } });
        m.close();
        HM.ui.success(t('Размер добавлен'));
        variantsModal(productId, onDone);
      } catch (err) {
        HM.ui.apiError(err);
      }
    });
  }

  async function photosModal(productId, onDone) {
    const { product } = await HM.api('/admin/products/' + productId);
    const m = HM.ui.modal({
      title: t('Фото товара') + ': ' + product.title,
      size: 'lg',
      body: html`<div class="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-4">${product.images.map((src) => raw(html`<div class="relative">
          <img src="${src}" alt="" class="w-full aspect-square object-cover rounded-lg border border-line">
          <button class="fav-btn !top-1 !right-1" data-del="${src}" aria-label="${t('Удалить')}"><i class="fa-solid fa-xmark"></i></button></div>`))}</div>
        ${product.images.length ? '' : raw(html`<p class="text-sm text-muted mb-4">${t('Фото нет — на сайте показывается собственный рисунок-заглушка в цветах команды.')}</p>`)}
        <form class="flex flex-wrap gap-2 items-center" data-up><input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple class="text-sm flex-1">
          <button class="btn btn-primary">${t('Загрузить')}</button></form>
        <p class="text-xs text-muted mt-2">${t('До 8 фото, JPEG/PNG/WebP, до 10 МБ. Используйте только собственные фотографии.')}</p>`,
      onClose: onDone,
    });
    m.root.querySelector('[data-up]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData();
      for (const f of e.target.images.files) fd.append('images', f);
      if (!e.target.images.files.length) return HM.ui.warning(t('Выберите фото'));
      try {
        await HM.api(`/admin/products/${productId}/images`, { method: 'POST', form: fd });
        m.close();
        photosModal(productId, onDone);
      } catch (err) {
        HM.ui.apiError(err);
      }
    });
    m.root.addEventListener('click', async (e) => {
      const del = e.target.closest('[data-del]');
      if (!del) return;
      try {
        await HM.api(`/admin/products/${productId}/images`, { method: 'DELETE', body: { image: del.dataset.del } });
        del.parentElement.remove();
      } catch (err) {
        HM.ui.apiError(err);
      }
    });
  }

  admin.addTab({
    key: 'products',
    order: 30,
    icon: 'fa-shirt',
    label: () => t('Товары'),
    render(box) {
      const meta = HM.state.meta;
      box.innerHTML = html`<div class="flex flex-wrap gap-2 mb-4 items-center"><form class="flex flex-wrap gap-2 flex-1" data-f>
          <input class="input w-64" name="q" placeholder="${t('Поиск по названию')}">
          <select class="select w-48" name="category"><option value="">${t('Все категории')}</option>${Object.entries(meta.categories).map(([k, c]) => raw(html`<option value="${k}">${t(c.label)}</option>`))}</select>
        </form><button class="btn btn-primary" data-new><i class="fa-solid fa-plus"></i> ${t('Новый товар')}</button></div><div data-list></div>`;
      const form = box.querySelector('[data-f]');
      const list = admin.paged(box.querySelector('[data-list]'), {
        loader: (page) => HM.api('/admin/products' + HM.toQuery({ ...Object.fromEntries(new FormData(form)), page })),
        render: (d) => admin.table(d.items, [
          { title: '', render: (p) => `<div class="w-12 h-12 rounded-lg bg-panel2 overflow-hidden flex items-center justify-center [&>svg]:w-10">${HM.ui.productImage(p)}</div>` },
          { title: t('Товар'), render: (p) => html`<a href="#/product/${p.id}" class="font-semibold hover:text-accent">${p.title}</a>
            <div class="text-xs text-muted">${HM.label.category(p.category)} · ${p.brand}${p.team ? ' · ' + p.team.name : ''}</div>
            <div class="flex gap-1 mt-1">${raw(HM.ui.editionChip(p.edition))}${p.dropOnly ? raw(html`<span class="chip chip-drop">${t('Релиз')}</span>`) : ''}${!p.isActive ? raw(html`<span class="chip chip-err">${t('Скрыт')}</span>`) : ''}</div>` },
          { title: t('Цена'), cls: 'whitespace-nowrap', render: (p) => html`${HM.fmtPrice(p.price)}${p.oldPrice ? raw(html`<div class="price-old">${HM.fmtPrice(p.oldPrice)}</div>`) : ''}` },
          { title: t('Остаток'), render: (p) => html`<b>${p.stockTotal}</b> <span class="text-xs text-muted">/ ${p.sizesCount} ${t('разм.')}</span>${p.sizesEmpty ? raw(html`<div class="text-xs text-err">${t('закончилось')}: ${p.sizesEmpty}</div>`) : ''}` },
          { title: t('Продано'), render: (p) => String(p.soldCount) },
          { title: '', cls: 'text-right whitespace-nowrap', render: (p) => html`<button class="btn btn-sm btn-secondary" data-edit="${p.id}">${t('Изменить')}</button>
            <button class="btn btn-sm btn-secondary" data-sizes="${p.id}">${t('Размеры')}</button>
            <button class="btn btn-sm btn-secondary" data-photos="${p.id}"><i class="fa-regular fa-image"></i></button>
            ${p.isActive ? raw(html`<button class="btn btn-sm btn-secondary text-err" data-hide="${p.id}">${t('Скрыть')}</button>`) : raw(html`<button class="btn btn-sm btn-secondary" data-show="${p.id}">${t('Показать')}</button>`)}` },
        ]),
      });
      form.addEventListener('change', list.reset);
      form.addEventListener('input', HM.debounce(list.reset, 400));
      form.addEventListener('submit', (e) => e.preventDefault());
      box.querySelector('[data-new]').addEventListener('click', () =>
        admin.formModal({
          title: t('Новый товар'),
          fields: productFields(),
          submitText: t('Создать'),
          onSubmit: async (vals) => {
            const res = await HM.api('/admin/products', { method: 'POST', body: cleanProduct(vals) });
            HM.ui.success(t('Товар создан. Добавьте размеры и остатки'));
            list.load();
            variantsModal(res.id, list.load);
          },
        })
      );
      box.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.edit) {
          const { product } = await HM.api('/admin/products/' + b.dataset.edit);
          admin.formModal({
            title: t('Изменить товар'),
            fields: productFields(product),
            onSubmit: async (vals) => {
              await HM.api('/admin/products/' + b.dataset.edit, { method: 'PATCH', body: cleanProduct(vals) });
              HM.ui.success(t('Товар сохранён'));
              list.load();
            },
          });
        }
        if (b.dataset.sizes) variantsModal(b.dataset.sizes, list.load);
        if (b.dataset.photos) photosModal(b.dataset.photos, list.load);
        if (b.dataset.hide) admin.act({ confirm: { title: t('Скрыть товар?'), text: t('Товар пропадёт из каталога; заказы и отзывы сохранятся.'), okText: t('Скрыть'), danger: true }, call: () => HM.api('/admin/products/' + b.dataset.hide, { method: 'DELETE' }), after: list.load });
        if (b.dataset.show) admin.act({ call: () => HM.api('/admin/products/' + b.dataset.show, { method: 'PATCH', body: { isActive: true } }), success: t('Товар снова в каталоге'), after: list.load });
      });
      list.load();
    },
  });

  // ======================================================================
  // Команды и игроки
  // ======================================================================
  admin.addTab({
    key: 'teams',
    order: 40,
    icon: 'fa-people-group',
    label: () => t('Команды и игроки'),
    async render(box) {
      const meta = HM.state.meta;
      box.innerHTML = HM.ui.skeletonLines(6);
      const [{ items: teams }, { items: players }] = await Promise.all([HM.api('/admin/teams'), HM.api('/admin/players')]);
      const teamName = new Map(teams.map((tm) => [String(tm._id), `${tm.city} ${tm.name}`]));
      const divisions = Object.values(meta.divisions).flat().map((d) => [d, d]);
      const teamFields = (tm = {}) => [
        { name: 'city', label: t('Город'), required: true, value: tm.city },
        { name: 'name', label: t('Название'), required: true, value: tm.name },
        { name: 'slug', label: 'Slug', required: true, value: tm.slug, hint: t('латиница, цифры, дефис') },
        { name: 'abbr', label: t('Аббревиатура'), value: tm.abbr, max: 4 },
        { name: 'conference', label: t('Конференция'), type: 'select', options: meta.conferences.map((c) => [c, c]), value: tm.conference },
        { name: 'division', label: t('Дивизион'), type: 'select', options: divisions, value: tm.division },
        { name: 'primary', label: t('Основной цвет'), type: 'color', value: tm.colors ? tm.colors.primary : '#f97316' },
        { name: 'secondary', label: t('Дополнительный цвет'), type: 'color', value: tm.colors ? tm.colors.secondary : '#151b26' },
      ];
      const teamBody = (v) => ({ city: v.city, name: v.name, slug: v.slug, abbr: v.abbr, conference: v.conference, division: v.division, colors: { primary: v.primary, secondary: v.secondary } });
      const playerFields = (p = {}) => [
        { name: 'name', label: t('Имя'), required: true, value: p.name },
        { name: 'slug', label: 'Slug', required: true, value: p.slug },
        { name: 'teamId', label: t('Команда'), type: 'select', options: teamOptions(false), value: p.teamId },
        { name: 'number', label: t('Номер'), type: 'number', required: true, value: p.number },
        { name: 'position', label: t('Позиция'), type: 'select', options: meta.positions.map((x) => [x, x]), value: p.position },
        { name: 'isActive', label: t('В составе'), type: 'checkbox', value: p.isActive !== false },
      ];
      const reload = () => this.render(box);
      box.innerHTML = html`<div class="flex justify-between items-center mb-3"><h3 class="font-extrabold">${t('Команды')} (${teams.length})</h3>
          <button class="btn btn-primary btn-sm" data-new-team><i class="fa-solid fa-plus"></i> ${t('Команда')}</button></div>
        ${raw(admin.table(teams, [
          { title: '', render: (tm) => html`<span class="team-dot !w-6 !h-6" style="background:${HM.safeColor(tm.colors.primary)};border-color:${HM.safeColor(tm.colors.secondary)}"></span>` },
          { title: t('Команда'), render: (tm) => html`<a href="#/team/${tm.slug}" class="font-semibold hover:text-accent">${tm.city} ${tm.name}</a><div class="text-xs text-muted">${tm.abbr} · ${tm.slug}</div>` },
          { title: t('Конференция'), render: (tm) => html`${tm.conference} · ${tm.division}` },
          { title: t('Игроков'), render: (tm) => String(tm.playersCount) },
          { title: '', cls: 'text-right', render: (tm) => html`<button class="btn btn-sm btn-secondary" data-edit-team="${tm._id}">${t('Изменить')}</button>` },
        ]))}
        <div class="flex justify-between items-center mt-8 mb-3"><h3 class="font-extrabold">${t('Игроки')} (${players.length})</h3>
          <button class="btn btn-primary btn-sm" data-new-player><i class="fa-solid fa-plus"></i> ${t('Игрок')}</button></div>
        ${raw(admin.table(players, [
          { title: '#', render: (p) => html`<b class="text-accent">${p.number}</b>` },
          { title: t('Игрок'), render: (p) => html`<a href="#/player/${p.slug}" class="font-semibold hover:text-accent">${p.name}</a><div class="text-xs text-muted">id: ${p._id}</div>` },
          { title: t('Команда'), render: (p) => HM.esc(teamName.get(String(p.teamId)) || '—') },
          { title: t('Позиция'), render: (p) => HM.esc(p.position) },
          { title: '', render: (p) => (p.isActive ? '' : html`<span class="chip chip-muted">${t('не в составе')}</span>`) },
          { title: '', cls: 'text-right', render: (p) => html`<button class="btn btn-sm btn-secondary" data-edit-player="${p._id}">${t('Изменить')}</button>` },
        ]))}`;
      box.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-new-team')) admin.formModal({ title: t('Новая команда'), fields: teamFields(), submitText: t('Создать'), onSubmit: async (v) => { await HM.api('/admin/teams', { method: 'POST', body: teamBody(v) }); await HM.loadMeta(); reload(); } });
        if (b.dataset.editTeam) {
          const tm = teams.find((x) => x._id === b.dataset.editTeam);
          admin.formModal({ title: t('Изменить команду'), fields: teamFields(tm), onSubmit: async (v) => { await HM.api('/admin/teams/' + tm._id, { method: 'PATCH', body: teamBody(v) }); await HM.loadMeta(); HM.ui.success(t('Сохранено')); reload(); } });
        }
        if (b.hasAttribute('data-new-player')) admin.formModal({ title: t('Новый игрок'), fields: playerFields(), submitText: t('Создать'), onSubmit: async (v) => { await HM.api('/admin/players', { method: 'POST', body: v }); reload(); } });
        if (b.dataset.editPlayer) {
          const p = players.find((x) => x._id === b.dataset.editPlayer);
          admin.formModal({ title: t('Изменить игрока'), fields: playerFields(p), onSubmit: async (v) => { await HM.api('/admin/players/' + p._id, { method: 'PATCH', body: v }); HM.ui.success(t('Сохранено')); reload(); } });
        }
      };
    },
  });

  // ======================================================================
  // Таблицы размеров
  // ======================================================================
  admin.addTab({
    key: 'sizecharts',
    order: 50,
    icon: 'fa-ruler',
    label: () => t('Таблицы размеров'),
    async render(box) {
      const meta = HM.state.meta;
      const { items } = await HM.api('/admin/size-charts');
      const COLS = [['size', t('Размер')], ['chest', t('Грудь')], ['waist', t('Талия')], ['length', t('Длина')], ['footLength', t('Стопа')], ['eu', 'EU'], ['cm', t('Стелька')]];
      let category = Object.keys(meta.categories)[0];
      const draw = () => {
        const chart = items.find((c) => c.category === category) || { title: '', note: '', rows: [] };
        box.innerHTML = html`<div class="flex flex-wrap gap-2 mb-4">${Object.entries(meta.categories).map(([k, c]) =>
            raw(html`<button class="tab-btn ${k === category ? 'active' : ''}" data-cat="${k}">${t(c.label)}</button>`))}</div>
          <form data-chart class="space-y-3">
            <div class="grid sm:grid-cols-2 gap-3"><input class="input" name="title" placeholder="${t('Заголовок')}" value="${chart.title}">
              <input class="input" name="note" placeholder="${t('Примечание для покупателя')}" value="${chart.note}"></div>
            <div class="table-wrap"><table class="table"><thead><tr>${COLS.map(([, l]) => raw(html`<th>${l}</th>`))}<th></th></tr></thead>
              <tbody data-rows>${chart.rows.map((r) => raw(rowHtml(r)))}</tbody></table></div>
            <div class="flex gap-2"><button type="button" class="btn btn-secondary btn-sm" data-add-row><i class="fa-solid fa-plus"></i> ${t('Строка')}</button>
              <button class="btn btn-primary btn-sm ml-auto">${t('Сохранить таблицу')}</button></div>
          </form>`;
      };
      const rowHtml = (r = {}) => html`<tr>${COLS.map(([k]) => raw(html`<td><input class="input !min-h-[32px] w-20" data-k="${k}" value="${r[k] === null || r[k] === undefined ? '' : r[k]}"></td>`))}
        <td><button type="button" class="icon-btn" data-del-row><i class="fa-solid fa-xmark"></i></button></td></tr>`;
      box.onclick = (e) => {
        const cat = e.target.closest('[data-cat]');
        if (cat) {
          category = cat.dataset.cat;
          draw();
        }
        if (e.target.closest('[data-add-row]')) box.querySelector('[data-rows]').insertAdjacentHTML('beforeend', rowHtml());
        const del = e.target.closest('[data-del-row]');
        if (del) del.closest('tr').remove();
      };
      box.onsubmit = async (e) => {
        e.preventDefault();
        const form = e.target;
        const rows = HM.qsa('[data-rows] tr', form).map((tr) => Object.fromEntries(HM.qsa('[data-k]', tr).map((i) => [i.dataset.k, i.value.trim() === '' ? null : i.dataset.k === 'size' || i.dataset.k === 'eu' ? i.value.trim() : Number(i.value)])));
        try {
          const res = await HM.api('/admin/size-charts/' + category, { method: 'PUT', body: { title: form.title.value, note: form.note.value, rows: rows.filter((r) => r.size) } });
          const idx = items.findIndex((c) => c.category === category);
          if (idx >= 0) items[idx] = res.chart;
          else items.push(res.chart);
          HM.ui.success(t('Таблица размеров сохранена'));
        } catch (err) {
          HM.ui.apiError(err);
        }
      };
      draw();
    },
  });

  // ======================================================================
  // Проверка подлинности (перепродажа)
  // ======================================================================
  admin.addTab({
    key: 'auth',
    order: 60,
    icon: 'fa-shield-halved',
    label: () => t('Проверка подлинности'),
    render(box) {
      let status = 'pending';
      box.innerHTML = html`<div class="flex gap-1 mb-4" data-st>
        <button class="tab-btn active" data-s="pending">${t('Ожидают')}</button><button class="tab-btn" data-s="approved">${t('Одобрены')}</button><button class="tab-btn" data-s="rejected">${t('Отклонены')}</button></div><div data-list></div>`;
      const list = admin.paged(box.querySelector('[data-list]'), {
        loader: (page) => HM.api('/admin/resale' + HM.toQuery({ authStatus: status, page })),
        render: (d) => (d.items.length
          ? d.items.map((l) => html`<article class="panel-2 p-4 mb-3" data-listing="${l.id}">
              <div class="flex flex-wrap justify-between gap-2 mb-2"><div><a href="#/resale/${l.id}" class="font-bold hover:text-accent">${l.title}</a>
                <div class="text-sm text-muted">${HM.label.category(l.category)} · ${t('размер')} ${l.size} · ${HM.label.condition(l.condition)} · ${HM.fmtPrice(l.price)} · ${t('продавец')} ${l.seller}</div></div>
                <div class="text-xs text-muted">${HM.fmtDate(l.createdAt, true)}</div></div>
              ${l.gameWornProof ? raw(html`<div class="text-sm mb-2"><b>${t('Подтверждение game-worn')}:</b> ${l.gameWornProof}</div>`) : ''}
              ${l.description ? raw(html`<div class="text-sm text-muted mb-2">${l.description}</div>`) : ''}
              <div class="flex gap-2 flex-wrap mb-3">${l.images.filter((s) => /^\/uploads\/resale\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(s)).map((s) =>
                raw(html`<a href="${s}" target="_blank" rel="noopener" class="block w-24 h-24 rounded-lg overflow-hidden border border-line"><img src="${s}" alt="" class="w-full h-full object-cover"></a>`))}</div>
              ${l.authComment ? raw(html`<div class="text-sm ${l.authStatus === 'rejected' ? 'text-err' : 'text-muted'}">${t('Комментарий')}: ${l.authComment}</div>`) : ''}
              ${status === 'pending' ? raw(html`<div class="flex gap-2"><button class="btn btn-ok btn-sm" data-approve><i class="fa-solid fa-check"></i> ${t('Подлинность подтверждена')}</button>
                <button class="btn btn-danger btn-sm" data-reject><i class="fa-solid fa-xmark"></i> ${t('Отклонить')}</button></div>`) : ''}
            </article>`).join('')
          : HM.ui.empty('fa-shield-halved', status === 'pending' ? t('Очередь проверки пуста') : t('Нет объявлений'))),
      });
      box.querySelector('[data-st]').addEventListener('click', (e) => {
        const b = e.target.closest('[data-s]');
        if (!b) return;
        status = b.dataset.s;
        HM.qsa('[data-s]', box).forEach((x) => x.classList.toggle('active', x === b));
        list.reset();
      });
      box.addEventListener('click', async (e) => {
        const card = e.target.closest('[data-listing]');
        if (!card) return;
        const id = card.dataset.listing;
        if (e.target.closest('[data-approve]')) {
          admin.act({ call: () => HM.api(`/admin/resale/${id}/auth`, { method: 'POST', body: { decision: 'approve' } }), success: t('Объявление опубликовано'), after: list.load });
        }
        if (e.target.closest('[data-reject]')) {
          const comment = await HM.ui.prompt({ title: t('Причина отклонения'), label: t('Продавец увидит этот комментарий'), multiline: true, okText: t('Отклонить'), maxLength: 500 });
          if (comment) admin.act({ call: () => HM.api(`/admin/resale/${id}/auth`, { method: 'POST', body: { decision: 'reject', comment } }), success: t('Объявление отклонено'), after: list.load });
        }
      });
      list.load();
    },
  });

  // ======================================================================
  // Релизы
  // ======================================================================
  admin.addTab({
    key: 'drops',
    order: 70,
    icon: 'fa-ticket',
    label: () => t('Релизы'),
    async render(box) {
      const { items } = await HM.api('/admin/drops');
      const phases = { upcoming: t('Скоро'), open: t('Приём заявок'), closed: t('Ждёт розыгрыша'), drawn: t('Разыграно') };
      const dropFields = (d = {}) => {
        const now = Date.now();
        return [
          { name: 'productId', label: t('id товара'), required: true, value: d.productId, hint: t('Товар будет доступен только победителям розыгрыша'), full: true, max: 24 },
          { name: 'title', label: t('Заголовок'), value: d.title, full: true },
          { name: 'description', label: t('Описание'), type: 'textarea', value: d.description, full: true },
          { name: 'startsAt', label: t('Начало приёма заявок'), type: 'datetime-local', value: toLocalInput(d.startsAt || now + 3600e3) },
          { name: 'endsAt', label: t('Конец приёма заявок'), type: 'datetime-local', value: toLocalInput(d.endsAt || now + 3 * 86400e3) },
          { name: 'drawAt', label: t('Время розыгрыша'), type: 'datetime-local', value: toLocalInput(d.drawAt || now + 3 * 86400e3 + 3600e3) },
          { name: 'winnersCount', label: t('Число победителей'), type: 'number', value: d.winnersCount || 5 },
        ];
      };
      const body = (v) => ({ ...v, startsAt: new Date(v.startsAt).toISOString(), endsAt: new Date(v.endsAt).toISOString(), drawAt: new Date(v.drawAt).toISOString() });
      const reload = () => this.render(box);
      box.innerHTML = html`<div class="flex justify-end mb-3"><button class="btn btn-primary btn-sm" data-new><i class="fa-solid fa-plus"></i> ${t('Новый релиз')}</button></div>
        ${raw(admin.table(items, [
          { title: t('Релиз'), render: (d) => html`<b>${d.title || d.productTitle}</b><div class="text-xs text-muted">${d.productTitle}</div>` },
          { title: t('Даты'), render: (d) => html`<div class="text-xs">${t('заявки')}: ${HM.fmtDate(d.startsAt, true)} — ${HM.fmtDate(d.endsAt, true)}<br>${t('розыгрыш')}: ${HM.fmtDate(d.drawAt, true)}</div>` },
          { title: t('Заявки'), render: (d) => html`${d.entriesCount} / ${d.winnersCount} ${t('мест')}` },
          { title: t('Этап'), render: (d) => html`<span class="chip chip-info">${phases[d.phase]}</span>` },
          { title: t('Победители'), render: (d) => d.winners.map((w) => html`<div class="text-xs">${w.email} · ${w.size} · ${w.status}</div>`).join('') || '—' },
          { title: '', cls: 'text-right whitespace-nowrap', render: (d) => (d.phase === 'drawn' ? '' : html`<button class="btn btn-sm btn-secondary" data-edit="${d.id}">${t('Изменить')}</button>
            <button class="btn btn-sm btn-primary" data-draw="${d.id}">${t('Разыграть сейчас')}</button>`) },
        ]))}`;
      box.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-new')) admin.formModal({ title: t('Новый релиз'), fields: dropFields(), submitText: t('Создать'), onSubmit: async (v) => { await HM.api('/admin/drops', { method: 'POST', body: body(v) }); HM.ui.success(t('Релиз создан')); reload(); } });
        if (b.dataset.edit) {
          const d = items.find((x) => String(x.id) === b.dataset.edit);
          admin.formModal({ title: t('Изменить релиз'), fields: dropFields(d), onSubmit: async (v) => { await HM.api('/admin/drops/' + d.id, { method: 'PATCH', body: body(v) }); HM.ui.success(t('Сохранено')); reload(); } });
        }
        if (b.dataset.draw) {
          admin.act({
            confirm: { title: t('Провести розыгрыш сейчас?'), text: t('Приём заявок закроется, победители будут выбраны случайно и получат уведомления.'), okText: t('Разыграть') },
            call: async () => {
              const r = await HM.api(`/admin/drops/${b.dataset.draw}/draw`, { method: 'POST' });
              HM.ui.success(t('Победителей: {w} из {e} заявок', { w: r.winners, e: r.entries }));
            },
            after: reload,
          });
        }
      };
    },
  });

  // ======================================================================
  // Отзывы
  // ======================================================================
  admin.addTab({
    key: 'reviews',
    order: 80,
    icon: 'fa-comment',
    label: () => t('Отзывы'),
    render(box) {
      box.innerHTML = html`<select class="select w-48 mb-4" data-st><option value="">${t('Все')}</option><option value="published">${t('Опубликованные')}</option><option value="hidden">${t('Скрытые')}</option></select><div data-list></div>`;
      const st = box.querySelector('[data-st]');
      const list = admin.paged(box.querySelector('[data-list]'), {
        loader: (page) => HM.api('/admin/reviews' + HM.toQuery({ status: st.value, page })),
        render: (d) => admin.table(d.items, [
          { title: t('Товар'), render: (r) => html`<a href="#/product/${r.productId}" class="font-semibold hover:text-accent">${r.productTitle}</a><div class="text-xs text-muted">${r.userEmail} · ${HM.fmtDate(r.createdAt)}</div>` },
          { title: t('Оценка'), render: (r) => html`${raw(HM.ui.stars(r.rating))}<div class="text-xs text-muted">${HM.label.sizeFit(r.sizeFit)}</div>` },
          { title: t('Текст'), render: (r) => html`<div class="text-sm max-w-md">${r.comment || '—'}</div>${r.images.length ? raw(html`<div class="text-xs text-muted">${t('фото')}: ${r.images.length}</div>`) : ''}${r.moderationComment ? raw(html`<div class="text-xs text-err">${r.moderationComment}</div>`) : ''}` },
          { title: '', cls: 'text-right', render: (r) => (r.status === 'published'
            ? html`<button class="btn btn-sm btn-secondary text-err" data-hide="${r.id}">${t('Скрыть')}</button>`
            : html`<button class="btn btn-sm btn-secondary" data-show="${r.id}">${t('Опубликовать')}</button>`) },
        ]),
      });
      st.addEventListener('change', list.reset);
      box.addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.hide) {
          const reason = await HM.ui.prompt({ title: t('Скрыть отзыв'), label: t('Причина (для журнала)'), okText: t('Скрыть'), maxLength: 300 });
          if (reason) admin.act({ call: () => HM.api('/admin/reviews/' + b.dataset.hide, { method: 'PATCH', body: { status: 'hidden', moderationComment: reason } }), success: t('Отзыв скрыт'), after: list.load });
        }
        if (b.dataset.show) admin.act({ call: () => HM.api('/admin/reviews/' + b.dataset.show, { method: 'PATCH', body: { status: 'published' } }), success: t('Отзыв опубликован'), after: list.load });
      });
      list.load();
    },
  });

  // ======================================================================
  // Пользователи
  // ======================================================================
  admin.addTab({
    key: 'users',
    order: 90,
    icon: 'fa-users',
    label: () => t('Пользователи'),
    render(box) {
      box.innerHTML = html`<form class="flex flex-wrap gap-2 mb-4" data-f><input class="input w-64" name="q" placeholder="${t('Email или имя')}">
        <select class="select w-40" name="role"><option value="">${t('Все роли')}</option><option value="user">${t('Покупатели')}</option><option value="admin">${t('Администраторы')}</option></select>
        <label class="checkbox"><input type="checkbox" name="blocked" value="true">${t('Только заблокированные')}</label></form><div data-list></div>`;
      const form = box.querySelector('[data-f]');
      const list = admin.paged(box.querySelector('[data-list]'), {
        loader: (page) => HM.api('/admin/users' + HM.toQuery({ ...Object.fromEntries(new FormData(form)), page })),
        render: (d) => admin.table(d.items, [
          { title: 'Email', render: (u) => html`<b>${u.email}</b><div class="text-xs text-muted">${u.name || ''} · ${HM.fmtDate(u.createdAt)}</div>` },
          { title: t('Роль'), render: (u) => html`<span class="chip ${u.role === 'admin' ? 'chip-accent' : 'chip-muted'}">${u.role}</span>${u.isBlocked ? raw(html` <span class="chip chip-err">${t('заблокирован')}</span>`) : ''}` },
          { title: t('Баланс'), cls: 'whitespace-nowrap', render: (u) => html`${HM.fmtPrice(u.balance)}<div class="text-xs text-muted">${HM.fmtNumber(u.bonusPoints)} ${t('б.')}</div>` },
          { title: t('Заказы'), render: (u) => html`${u.ordersCount}<div class="text-xs text-muted">${HM.fmtPrice(u.ordersSum)}</div>` },
          { title: '', cls: 'text-right whitespace-nowrap', render: (u) => (String(u.id) === String(HM.state.user.id) ? html`<span class="text-xs text-muted">${t('это вы')}</span>` : html`
            <button class="btn btn-sm btn-secondary ${u.isBlocked ? '' : 'text-err'}" data-block="${u.id}" data-val="${!u.isBlocked}">${u.isBlocked ? t('Разблокировать') : t('Заблокировать')}</button>
            <button class="btn btn-sm btn-secondary" data-role="${u.id}" data-val="${u.role === 'admin' ? 'user' : 'admin'}">${u.role === 'admin' ? t('Снять админа') : t('Сделать админом')}</button>`) },
        ]),
      });
      form.addEventListener('change', list.reset);
      form.addEventListener('input', HM.debounce(list.reset, 400));
      form.addEventListener('submit', (e) => e.preventDefault());
      box.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.block) {
          const block = b.dataset.val === 'true';
          admin.act({ confirm: { title: block ? t('Заблокировать пользователя?') : t('Разблокировать пользователя?'), text: block ? t('Все его сессии будут завершены, вход станет невозможен.') : '', okText: t('Подтвердить'), danger: block }, call: () => HM.api('/admin/users/' + b.dataset.block, { method: 'PATCH', body: { isBlocked: block } }), after: list.load });
        }
        if (b.dataset.role) admin.act({ confirm: { title: t('Сменить роль?'), text: t('Новая роль: {r}. Сессии пользователя будут завершены.', { r: b.dataset.val }), okText: t('Подтвердить') }, call: () => HM.api('/admin/users/' + b.dataset.role, { method: 'PATCH', body: { role: b.dataset.val } }), after: list.load });
      });
      list.load();
    },
  });

  // ======================================================================
  // Промокоды
  // ======================================================================
  admin.addTab({
    key: 'promos',
    order: 100,
    icon: 'fa-percent',
    label: () => t('Промокоды'),
    async render(box) {
      const { items } = await HM.api('/admin/promos');
      const reload = () => this.render(box);
      const fields = (p = {}) => [
        { name: 'code', label: t('Код'), required: true, value: p.code, max: 30, hint: t('латиница, цифры, _ и -') },
        { name: 'type', label: t('Тип'), type: 'select', options: [['percent', t('Процент')], ['fixed', t('Сумма, ₽')]], value: p.type },
        { name: 'amount', label: t('Размер скидки'), type: 'number', required: true, value: p.amount },
        { name: 'minOrder', label: t('Минимальная сумма заказа'), type: 'number', value: p.minOrder || 0 },
        { name: 'maxUses', label: t('Лимит использований'), type: 'number', required: true, value: p.maxUses || 100 },
        { name: 'teamId', label: t('Только на товары команды'), type: 'select', options: teamOptions(), value: p.teamId || '' },
        { name: 'expiresAt', label: t('Действует до'), type: 'date', value: p.expiresAt ? String(p.expiresAt).slice(0, 10) : '' },
        { name: 'isActive', label: t('Активен'), type: 'checkbox', value: p.isActive !== false },
      ];
      const body = (v) => ({ ...v, teamId: v.teamId || null, expiresAt: v.expiresAt ? new Date(v.expiresAt + 'T23:59:59').toISOString() : '' });
      box.innerHTML = html`<div class="flex justify-end mb-3"><button class="btn btn-primary btn-sm" data-new><i class="fa-solid fa-plus"></i> ${t('Промокод')}</button></div>
        ${raw(admin.table(items, [
          { title: t('Код'), render: (p) => html`<b class="font-mono">${p.code}</b>${p.isActive ? '' : raw(html` <span class="chip chip-muted">${t('выключен')}</span>`)}` },
          { title: t('Скидка'), render: (p) => (p.type === 'percent' ? `${p.amount}%` : HM.fmtPrice(p.amount)) + (p.minOrder ? html`<div class="text-xs text-muted">${t('от')} ${HM.fmtPrice(p.minOrder)}</div>` : '') },
          { title: t('Команда'), render: (p) => HM.esc(p.teamName || t('все товары')) },
          { title: t('Использовано'), render: (p) => `${p.usedCount} / ${p.maxUses}` },
          { title: t('До'), render: (p) => (p.expiresAt ? HM.fmtDate(p.expiresAt) : '—') },
          { title: '', cls: 'text-right whitespace-nowrap', render: (p) => html`<button class="btn btn-sm btn-secondary" data-edit="${p._id}">${t('Изменить')}</button>
            <button class="icon-btn" data-del="${p._id}" aria-label="${t('Удалить')}"><i class="fa-regular fa-trash-can"></i></button>` },
        ]))}`;
      box.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-new')) admin.formModal({ title: t('Новый промокод'), fields: fields(), submitText: t('Создать'), onSubmit: async (v) => { await HM.api('/admin/promos', { method: 'POST', body: body(v) }); reload(); } });
        if (b.dataset.edit) {
          const p = items.find((x) => x._id === b.dataset.edit);
          admin.formModal({ title: t('Промокод') + ' ' + p.code, fields: fields(p).filter((f) => f.name !== 'code'), onSubmit: async (v) => { await HM.api('/admin/promos/' + p._id, { method: 'PATCH', body: body(v) }); reload(); } });
        }
        if (b.dataset.del) admin.act({ confirm: { title: t('Удалить промокод?'), text: t('Использованный промокод удалить нельзя — его можно выключить.'), okText: t('Удалить'), danger: true }, call: () => HM.api('/admin/promos/' + b.dataset.del, { method: 'DELETE' }), after: reload });
      };
    },
  });

  // ======================================================================
  // Баннеры
  // ======================================================================
  admin.addTab({
    key: 'banners',
    order: 110,
    icon: 'fa-image',
    label: () => t('Баннеры'),
    async render(box) {
      const { items } = await HM.api('/admin/banners');
      const reload = () => this.render(box);
      const fields = (b = {}) => [
        { name: 'title', label: t('Заголовок'), required: true, value: b.title, max: 80, full: true },
        { name: 'subtitle', label: t('Подзаголовок'), value: b.subtitle, max: 200, full: true },
        { name: 'link', label: t('Ссылка'), required: true, value: b.link || '#/catalog', hint: t('Только внутри сайта, например #/catalog?sale=true') },
        { name: 'buttonText', label: t('Текст кнопки'), required: true, value: b.buttonText || t('Смотреть'), max: 30 },
        { name: 'color', label: t('Цвет'), type: 'color', value: b.color || '#f97316' },
        { name: 'order', label: t('Порядок'), type: 'number', value: b.order || 0 },
        { name: 'isActive', label: t('Показывать'), type: 'checkbox', value: b.isActive !== false },
      ];
      box.innerHTML = html`<div class="flex justify-end mb-3"><button class="btn btn-primary btn-sm" data-new><i class="fa-solid fa-plus"></i> ${t('Баннер')}</button></div>
        <div class="space-y-3">${items.map((b) => raw(html`<div class="panel-2 p-4 flex flex-wrap gap-4 items-center" style="border-left:6px solid ${HM.safeColor(b.color)}">
          ${b.image ? raw(html`<img src="${b.image}" alt="" class="w-24 h-14 object-cover rounded-lg">`) : ''}
          <div class="flex-1 min-w-[200px]"><div class="font-bold">${b.title} ${b.isActive ? '' : raw(html`<span class="chip chip-muted">${t('скрыт')}</span>`)}</div>
            <div class="text-sm text-muted">${b.subtitle}</div><div class="text-xs text-muted">${b.link} · ${t('порядок')} ${b.order}</div></div>
          <label class="btn btn-sm btn-secondary cursor-pointer"><i class="fa-regular fa-image"></i> ${t('Фон')}<input type="file" accept="image/jpeg,image/png,image/webp" class="hidden" data-img="${b._id}"></label>
          <button class="btn btn-sm btn-secondary" data-edit="${b._id}">${t('Изменить')}</button>
          <button class="icon-btn" data-del="${b._id}" aria-label="${t('Удалить')}"><i class="fa-regular fa-trash-can"></i></button></div>`))}</div>`;
      box.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-new')) admin.formModal({ title: t('Новый баннер'), fields: fields(), submitText: t('Создать'), onSubmit: async (v) => { await HM.api('/admin/banners', { method: 'POST', body: v }); reload(); } });
        if (b.dataset.edit) {
          const item = items.find((x) => x._id === b.dataset.edit);
          admin.formModal({ title: t('Изменить баннер'), fields: fields(item), onSubmit: async (v) => { await HM.api('/admin/banners/' + item._id, { method: 'PATCH', body: v }); reload(); } });
        }
        if (b.dataset.del) admin.act({ confirm: { title: t('Удалить баннер?'), okText: t('Удалить'), danger: true }, call: () => HM.api('/admin/banners/' + b.dataset.del, { method: 'DELETE' }), after: reload });
      };
      box.onchange = async (e) => {
        const input = e.target.closest('[data-img]');
        if (!input || !input.files.length) return;
        const fd = new FormData();
        fd.append('image', input.files[0]);
        admin.act({ call: () => HM.api(`/admin/banners/${input.dataset.img}/image`, { method: 'POST', form: fd }), success: t('Изображение загружено'), after: reload });
      };
    },
  });

  // ======================================================================
  // Журнал операций
  // ======================================================================
  const TX_TYPES = ['topup', 'purchase', 'refund', 'bonus_earn', 'bonus_spend', 'bonus_return', 'bonus_revoke', 'resale_payout'];
  admin.addTab({
    key: 'transactions',
    order: 120,
    icon: 'fa-receipt',
    label: () => t('Журнал операций'),
    render(box) {
      box.innerHTML = html`<form class="flex flex-wrap gap-2 mb-4" data-f>
          <input class="input w-56" name="email" placeholder="Email">
          <select class="select w-48" name="type"><option value="">${t('Все операции')}</option>${TX_TYPES.map((x) => raw(html`<option value="${x}">${x}</option>`))}</select>
          <select class="select w-36" name="currency"><option value="">${t('Деньги и баллы')}</option><option value="rub">${t('Деньги')}</option><option value="points">${t('Баллы')}</option></select>
          <a class="btn btn-secondary ml-auto" data-csv href="#"><i class="fa-solid fa-file-csv"></i> ${t('Экспорт CSV')}</a>
        </form><div data-list></div>`;
      const form = box.querySelector('[data-f]');
      const list = admin.paged(box.querySelector('[data-list]'), {
        loader: (page) => HM.api('/admin/logs/transactions' + HM.toQuery({ ...Object.fromEntries(new FormData(form)), page })),
        render: (d) => admin.table(d.items, [
          { title: t('Дата'), cls: 'whitespace-nowrap text-muted', render: (x) => HM.esc(HM.fmtDate(x.createdAt, true)) },
          { title: t('Пользователь'), render: (x) => HM.esc(x.userEmail) },
          { title: t('Операция'), render: (x) => html`<span class="chip chip-muted">${x.type}</span><div class="text-xs text-muted">${x.description}</div>` },
          { title: t('Сумма'), cls: 'text-right whitespace-nowrap', render: (x) => html`<b class="${x.amount > 0 ? 'text-ok' : ''}">${x.amount > 0 ? '+' : ''}${x.currency === 'points' ? HM.fmtNumber(x.amount) + ' ' + t('б.') : HM.fmtPrice(x.amount)}</b>` },
          { title: t('Остаток'), cls: 'text-right text-muted whitespace-nowrap', render: (x) => (x.balanceAfter === null ? '—' : HM.esc(x.currency === 'points' ? HM.fmtNumber(x.balanceAfter) : HM.fmtPrice(x.balanceAfter))) },
        ]),
      });
      form.addEventListener('change', list.reset);
      form.addEventListener('input', HM.debounce(list.reset, 400));
      form.addEventListener('submit', (e) => e.preventDefault());
      box.querySelector('[data-csv]').addEventListener('click', (e) => {
        e.preventDefault();
        if (HM.admin.downloadCsv) HM.admin.downloadCsv('/admin/export/transactions.csv' + HM.toQuery(Object.fromEntries(new FormData(form))));
      });
      list.load();
    },
  });

  // ======================================================================
  // Журнал действий администраторов («было» / «стало»)
  // ======================================================================
  const ENTITY_LABELS = () => ({
    product: t('Товар'), variant: t('Размер'), team: t('Команда'), player: t('Игрок'), sizeChart: t('Таблица размеров'),
    resaleListing: t('Объявление'), drop: t('Релиз'), review: t('Отзыв'), user: t('Пользователь'), promoCode: t('Промокод'),
    banner: t('Баннер'), order: t('Заказ'),
  });
  // Значение поля в журнале: короткая строка, объекты — компактным JSON
  const showValue = (val) => {
    if (val === null || val === undefined || val === '') return '—';
    const s = typeof val === 'object' ? JSON.stringify(val) : String(val);
    return s.length > 120 ? s.slice(0, 117) + '…' : s;
  };
  function diffHtml(a) {
    const keys = [...new Set([...Object.keys(a.before || {}), ...Object.keys(a.after || {})])];
    if (!keys.length) return html`<span class="text-xs text-muted">${t('без изменений полей')}</span>`;
    return html`<table class="text-xs w-full"><thead><tr><th class="text-left text-muted pr-2">${t('Поле')}</th><th class="text-left text-muted pr-2">${t('Было')}</th><th class="text-left text-muted">${t('Стало')}</th></tr></thead>
      <tbody>${keys.map((k) => raw(html`<tr><td class="pr-2 font-mono">${k}</td>
        <td class="pr-2 text-err break-all">${showValue(a.before ? a.before[k] : null)}</td>
        <td class="text-ok break-all">${showValue(a.after ? a.after[k] : null)}</td></tr>`))}</tbody></table>`;
  }
  admin.addTab({
    key: 'actions',
    order: 130,
    icon: 'fa-clipboard-list',
    label: () => t('Журнал действий'),
    render(box) {
      const labels = ENTITY_LABELS();
      box.innerHTML = html`<form class="flex flex-wrap gap-2 mb-4" data-f>
          <select class="select w-52" name="entity"><option value="">${t('Все объекты')}</option>${Object.entries(labels).map(([k, l]) => raw(html`<option value="${k}">${l}</option>`))}</select>
          <select class="select w-44" name="action"><option value="">${t('Все действия')}</option>${['create', 'update', 'delete', 'hide', 'approve', 'reject', 'block', 'unblock', 'role', 'status', 'draw', 'publish'].map((x) => raw(html`<option value="${x}">${x}</option>`))}</select>
        </form><div data-list></div>`;
      const form = box.querySelector('[data-f]');
      const list = admin.paged(box.querySelector('[data-list]'), {
        loader: (page) => HM.api('/admin/logs/actions' + HM.toQuery({ ...Object.fromEntries(new FormData(form)), page })),
        render: (d) => (d.items.length
          ? d.items.map((a) => html`<details class="panel-2 mb-2">
              <summary class="p-3 cursor-pointer flex flex-wrap gap-x-3 gap-y-1 items-center">
                <span class="text-xs text-muted whitespace-nowrap">${HM.fmtDate(a.createdAt, true)}</span>
                <span class="chip chip-accent">${a.action}</span><span class="chip chip-muted">${labels[a.entity] || a.entity}</span>
                <span class="text-sm flex-1 min-w-[200px]">${a.summary}</span><span class="text-xs text-muted">${a.adminEmail}</span></summary>
              <div class="px-3 pb-3 overflow-x-auto">${raw(diffHtml(a))}</div></details>`).join('')
          : HM.ui.empty('fa-clipboard-list', t('Действий пока нет'))),
      });
      form.addEventListener('change', list.reset);
      list.load();
    },
  });

  // ======================================================================
  // Экран панели
  // ======================================================================
  async function renderAdmin(app, params, query) {
    const active = admin.tabs.find((tb) => tb.key === query.tab) || admin.tabs[0];
    app.innerHTML = html`<div class="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <h1 class="h-display text-2xl sm:text-3xl"><i class="fa-solid fa-gauge text-accent"></i> ${t('Панель администратора')}</h1>
        <span class="text-sm text-muted">${HM.state.user.email}</span></div>
      <nav class="panel p-1.5 flex gap-1 overflow-x-auto lg:flex-wrap mb-5" aria-label="${t('Разделы')}">${admin.tabs.map((tb) =>
        raw(html`<a href="#/admin?tab=${tb.key}" class="tab-btn flex items-center gap-2 ${tb === active ? 'active' : ''}"><i class="fa-solid ${tb.icon}"></i>${tb.label()}</a>`))}</nav>
      <section class="panel p-4 sm:p-5 min-w-0" data-admin-body></section>`;
    const body = app.querySelector('[data-admin-body]');
    try {
      await active.render(body, query);
    } catch (err) {
      body.innerHTML = HM.ui.errorState(err);
    }
  }

  HM.router.add('/admin', renderAdmin, { admin: true });
})();
