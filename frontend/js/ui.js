// ui.js — элементы интерфейса: уведомления, окна, скелетоны, карточки товаров, рисунки-заглушки
(function () {
  'use strict';

  const { esc, html, raw, t } = HM;
  const ui = (HM.ui = {});

  // ---------- Toast-уведомления: success | error | warning | info ----------
  const TOAST_ICONS = {
    success: 'fa-circle-check',
    error: 'fa-circle-xmark',
    warning: 'fa-triangle-exclamation',
    info: 'fa-circle-info',
  };
  ui.toast = (message, type = 'info', timeout = 4000) => {
    const root = document.getElementById('toast-root');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = html`<i class="fa-solid ${TOAST_ICONS[type] || TOAST_ICONS.info} toast-icon mt-0.5"></i>
      <div class="flex-1">${message}</div>
      <button class="text-muted hover:text-ink" aria-label="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button>`;
    const close = () => {
      el.classList.add('hide');
      setTimeout(() => el.remove(), 200);
    };
    el.querySelector('button').addEventListener('click', close);
    root.appendChild(el);
    // Не больше пяти уведомлений одновременно
    while (root.children.length > 5) root.firstElementChild.remove();
    if (timeout) setTimeout(close, timeout);
  };
  ui.success = (m) => ui.toast(m, 'success');
  ui.error = (m) => ui.toast(m, 'error', 6000);
  ui.warning = (m) => ui.toast(m, 'warning', 6000);
  ui.info = (m) => ui.toast(m, 'info');
  // Показ ошибки запроса
  ui.apiError = (err) => {
    if (err && err.name === 'AbortError') return;
    ui.error((err && err.message) || t('Что-то пошло не так'));
  };

  // ---------- Модальные окна (без alert/confirm браузера) ----------
  const SIZES = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };
  ui.modal = ({ title = '', body = '', size = 'md', onClose } = {}) => {
    const root = document.getElementById('modal-root');
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = html`<div class="modal ${SIZES[size] || SIZES.md}" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="flex items-center justify-between gap-4 px-5 pt-4 pb-2">
        <h2 class="text-lg font-extrabold">${title}</h2>
        <button class="icon-btn" data-close aria-label="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="px-5 pb-5" data-body>${raw(body)}</div>
    </div>`;
    const previousFocus = document.activeElement;
    let closed = false;
    const close = (result) => {
      if (closed) return;
      closed = true;
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      if (!root.children.length) document.body.classList.remove('modal-open');
      if (previousFocus && previousFocus.focus) previousFocus.focus();
      if (onClose) onClose(result);
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && root.lastElementChild === backdrop) close();
    };
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelector('[data-close]').addEventListener('click', () => close());
    document.addEventListener('keydown', onKey);
    root.appendChild(backdrop);
    document.body.classList.add('modal-open');
    const focusable = backdrop.querySelector('[data-body] input, [data-body] select, [data-body] textarea, [data-body] button');
    (focusable || backdrop.querySelector('[data-close]')).focus();
    return { root: backdrop.querySelector('[data-body]'), close, el: backdrop };
  };

  // Окно подтверждения: await HM.ui.confirm({...}) → true / false
  ui.confirm = ({ title = t('Подтвердите действие'), text = '', okText = t('Подтвердить'), cancelText = t('Отмена'), danger = false } = {}) =>
    new Promise((resolve) => {
      let result = false;
      const m = ui.modal({
        title,
        size: 'sm',
        body: html`<p class="text-muted mb-5 leading-relaxed">${text}</p>
          <div class="flex gap-2 justify-end">
            <button class="btn btn-secondary" data-cancel>${cancelText}</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${okText}</button>
          </div>`,
        onClose: () => resolve(result),
      });
      m.root.querySelector('[data-cancel]').addEventListener('click', () => m.close());
      const ok = m.root.querySelector('[data-ok]');
      ok.addEventListener('click', () => {
        result = true;
        m.close();
      });
      ok.focus();
    });

  // Окно с полем ввода: await HM.ui.prompt({...}) → строка или null
  ui.prompt = ({ title, label = '', placeholder = '', okText = t('Сохранить'), multiline = false, required = true, maxLength = 500, value = '' } = {}) =>
    new Promise((resolve) => {
      let result = null;
      const field = multiline
        ? html`<textarea class="textarea" maxlength="${maxLength}" placeholder="${placeholder}">${value}</textarea>`
        : html`<input class="input" maxlength="${maxLength}" placeholder="${placeholder}" value="${value}">`;
      const m = ui.modal({
        title,
        size: 'md',
        body: html`<form class="space-y-4">
            ${label ? raw(html`<label class="label">${label}</label>`) : ''}${raw(field)}
            <div class="flex gap-2 justify-end">
              <button type="button" class="btn btn-secondary" data-cancel>${t('Отмена')}</button>
              <button class="btn btn-primary">${okText}</button>
            </div></form>`,
        onClose: () => resolve(result),
      });
      const input = m.root.querySelector('input, textarea');
      input.focus();
      m.root.querySelector('[data-cancel]').addEventListener('click', () => m.close());
      m.root.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const v = input.value.trim();
        if (required && !v) {
          input.classList.add('invalid');
          return;
        }
        result = v;
        m.close();
      });
    });

  // Кнопка в состоянии загрузки на время запроса
  ui.withLoading = async (button, fn) => {
    if (!button) return fn();
    button.classList.add('loading');
    button.disabled = true;
    try {
      return await fn();
    } finally {
      button.classList.remove('loading');
      button.disabled = false;
    }
  };

  // ---------- Скелетоны ----------
  ui.skeletonCards = (n = 8) =>
    Array.from({ length: n })
      .map(
        () => `<div class="product-card"><div class="product-media skeleton" style="border-radius:0"></div>
        <div class="p-3 space-y-2"><div class="skeleton h-3 w-1/2"></div><div class="skeleton h-4 w-full"></div>
        <div class="skeleton h-4 w-2/3"></div><div class="skeleton h-6 w-1/3"></div></div></div>`
      )
      .join('');
  ui.skeletonLines = (n = 4) =>
    `<div class="space-y-3">${Array.from({ length: n }).map((_, i) => `<div class="skeleton h-4" style="width:${90 - i * 12}%"></div>`).join('')}</div>`;
  ui.skeletonBlock = (h = 200) => `<div class="skeleton w-full" style="height:${h}px"></div>`;

  ui.empty = (icon, title, text = '', action = '') =>
    html`<div class="empty-state"><i class="fa-solid ${icon}"></i>
      <div class="text-lg font-bold text-ink mb-1">${title}</div>
      <p class="mb-4">${text}</p>${raw(action)}</div>`;

  ui.errorState = (err, retryLabel = t('Повторить')) =>
    html`<div class="empty-state"><i class="fa-solid fa-plug-circle-exclamation"></i>
      <div class="text-lg font-bold text-ink mb-1">${t('Не удалось загрузить данные')}</div>
      <p class="mb-4">${(err && err.message) || ''}</p>
      <button class="btn btn-secondary" data-retry>${retryLabel}</button></div>`;

  // ---------- Значки ----------
  ui.editionChip = (edition) =>
    edition ? html`<span class="chip chip-${edition}" title="${t('Версия джерси')}">${HM.label.edition(edition)}</span>` : '';

  ui.stars = (value, count) => {
    const full = Math.round(Number(value) || 0);
    return html`<span class="stars" aria-label="${t('Рейтинг')} ${value}">${'★'.repeat(full)}<span class="opacity-30">${'★'.repeat(5 - full)}</span></span>${
      count !== undefined ? raw(html` <span class="text-muted text-xs">(${count})</span>`) : ''
    }`;
  };

  ui.price = (price, oldPrice, big = false) =>
    oldPrice && oldPrice > price
      ? html`<span class="font-extrabold ${big ? 'text-3xl' : 'text-lg'} text-price-sale">${HM.fmtPrice(price)}</span>
         <span class="price-old ml-1">${HM.fmtPrice(oldPrice)}</span>`
      : html`<span class="font-extrabold ${big ? 'text-3xl' : 'text-lg'}">${HM.fmtPrice(price)}</span>`;

  // ---------- Рисунки-заглушки товаров (собственные, без логотипов) ----------
  // Яркость цвета — чтобы номер на джерси был контрастным
  function luminance(hex) {
    const h = (hex || '#000000').replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  ui.contrastText = (hex) => (luminance(hex) > 0.55 ? '#0b0f17' : '#ffffff');

  const SAFE_HEX = /^#[0-9a-fA-F]{6}$/;
  function colors(p) {
    const c = (p.team && p.team.colors) || {};
    let primary = SAFE_HEX.test(c.primary || '') ? c.primary : '#f97316';
    let secondary = SAFE_HEX.test(c.secondary || '') ? c.secondary : '#1e2633';
    // Комплекты Away и Alternate — светлые/контрастные варианты
    if (p.kit === 'away') [primary, secondary] = ['#f3f4f6', primary];
    if (p.kit === 'classic') [primary, secondary] = [secondary, primary];
    return { primary, secondary, ink: ui.contrastText(primary) };
  }

  function jerseySvg(p, c) {
    const allStar = p.isAllStar;
    const fill = allStar ? 'url(#asg)' : c.primary;
    const number = p.player ? String(p.player.number) : (p.team && p.team.abbr) || 'HM';
    const label = p.team ? (p.team.abbr || '').toUpperCase() : allStar ? 'ALL-STAR' : '';
    const ink = allStar ? '#ffffff' : c.ink;
    return `<svg viewBox="0 0 200 200" role="img" aria-hidden="true">
      <defs><linearGradient id="asg" x1="0" x2="1"><stop offset="0" stop-color="#dc2626"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs>
      <path d="M62 18h20q18 26 36 0h20l4 22q6 24 30 30v112H28V70q24-6 30-30z" fill="${fill}" stroke="${c.secondary}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M82 18q18 30 36 0" fill="none" stroke="${c.secondary}" stroke-width="7"/>
      ${p.kit === 'city' ? `<path d="M28 150h144" stroke="${c.secondary}" stroke-width="6" stroke-dasharray="10 6"/>` : ''}
      <text x="100" y="78" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="18" fill="${ink}" letter-spacing="2">${esc(label)}</text>
      <text x="100" y="140" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="${number.length > 2 ? 34 : 56}" fill="${ink}" stroke="${c.secondary}" stroke-width="2">${esc(number)}</text>
    </svg>`;
  }

  function shortsSvg(p, c) {
    return `<svg viewBox="0 0 200 200" role="img" aria-hidden="true">
      <path d="M38 34h124l14 132h-62l-14-62-14 62H24z" fill="${c.primary}" stroke="${c.secondary}" stroke-width="5" stroke-linejoin="round"/>
      <rect x="38" y="34" width="124" height="16" fill="${c.secondary}"/>
      <path d="M30 110l-4 50M170 110l4 50" stroke="${c.secondary}" stroke-width="8"/>
      <text x="68" y="150" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="14" font-weight="900" fill="${c.ink}">${esc((p.team && p.team.abbr) || '')}</text>
    </svg>`;
  }

  function teeSvg(p, c, { hood = false, zip = false } = {}) {
    const number = p.player ? String(p.player.number) : '';
    const word = p.subcategory === 'shooting' ? 'WARM UP' : p.subcategory === 'training' ? 'PRACTICE' : (p.team && p.team.abbr) || 'HOOP';
    return `<svg viewBox="0 0 200 200" role="img" aria-hidden="true">
      ${hood ? `<path d="M68 30q32-34 64 0l-6 22H74z" fill="${c.secondary}" stroke="${c.primary}" stroke-width="3"/>` : ''}
      <path d="M70 26q30 22 60 0l42 22-14 36-18-8v108H60V76l-18 8-14-36z" fill="${c.primary}" stroke="${c.secondary}" stroke-width="5" stroke-linejoin="round"/>
      ${zip ? `<path d="M100 40v144" stroke="${c.secondary}" stroke-width="4"/>` : ''}
      ${hood ? `<path d="M76 140h48v28H76z" fill="none" stroke="${c.secondary}" stroke-width="3"/>` : ''}
      <text x="100" y="${number ? 98 : 112}" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="${word.length > 6 ? 15 : 20}" font-weight="900" fill="${c.ink}">${esc(word)}</text>
      ${number ? `<text x="100" y="150" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="44" font-weight="900" fill="${c.ink}">${esc(number)}</text>` : ''}
    </svg>`;
  }

  function sneakerSvg(p, c) {
    const upper = p.team ? c.primary : '#e5e7eb';
    const accent = p.team ? c.secondary : '#f97316';
    return `<svg viewBox="0 0 200 200" role="img" aria-hidden="true">
      <path d="M18 128q-2-20 18-26l44-14q12-30 40-28l26 6q8 28 30 38 14 6 12 24z" fill="${upper}" stroke="${accent}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M14 128h176v10q0 12-14 12H30q-16 0-16-12z" fill="#f8fafc" stroke="#94a3b8" stroke-width="3"/>
      <path d="M60 112q50-6 104-2" stroke="${accent}" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M92 80l10 16M104 74l10 16M116 70l10 16" stroke="${p.team ? c.ink : '#0b0f17'}" stroke-width="3" stroke-linecap="round"/>
    </svg>`;
  }

  function capSvg(p, c) {
    return `<svg viewBox="0 0 200 200" role="img" aria-hidden="true">
      <path d="M40 120q0-70 60-70t60 70z" fill="${c.primary}" stroke="${c.secondary}" stroke-width="5"/>
      <path d="M30 120h140q8 0 6 10l-4 10H28l-4-10q-2-10 6-10z" fill="${c.secondary}"/>
      <circle cx="100" cy="50" r="6" fill="${c.secondary}"/>
      <text x="100" y="104" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-size="22" font-weight="900" fill="${c.ink}">${esc((p.team && p.team.abbr) || 'HM')}</text>
    </svg>`;
  }

  function socksSvg(p, c) {
    return `<svg viewBox="0 0 200 200" role="img" aria-hidden="true">
      <path d="M70 20h50v100q0 14 12 22l22 14q14 10 4 24-8 10-22 4l-52-28q-14-8-14-26z" fill="#f8fafc" stroke="#94a3b8" stroke-width="4"/>
      <rect x="70" y="20" width="50" height="14" fill="${c.primary}"/><rect x="70" y="42" width="50" height="8" fill="${c.secondary}"/>
    </svg>`;
  }

  // SVG-рисунок товара по категории в цветах команды
  ui.productArt = (p) => {
    const c = colors(p);
    switch (p.category) {
      case 'jersey':
      case 'allstar':
        return jerseySvg(p, c);
      case 'shorts':
        return shortsSvg(p, c);
      case 'tshirt':
        return teeSvg(p, c);
      case 'sneakers':
        return sneakerSvg(p, c);
      case 'apparel':
        if (p.subcategory === 'cap') return capSvg(p, c);
        if (p.subcategory === 'socks') return socksSvg(p, c);
        return teeSvg(p, c, { hood: p.subcategory === 'hoodie', zip: p.subcategory === 'jacket' });
      default:
        return teeSvg(p, c);
    }
  };

  // Фото товара или рисунок-заглушка
  ui.productImage = (p, index = 0) => {
    const src = p.images && p.images[index];
    if (src && /^\/uploads\/[a-z]+\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(src)) {
      return html`<img src="${src}" alt="${p.title}" loading="lazy">`;
    }
    return ui.productArt(p);
  };

  // ---------- Карточка товара ----------
  ui.productCard = (p) => {
    const fav = HM.state.favorites.has(String(p.id));
    const sizes = p.sizes || [];
    const shown = sizes.slice(0, 6);
    const who = [p.team ? `${p.team.city} ${p.team.name}` : '', p.player ? `${p.player.name} #${p.player.number}` : '']
      .filter(Boolean)
      .join(' · ');
    return html`<article class="product-card" data-product="${p.id}">
      <a href="#/product/${p.id}" class="product-media" aria-label="${p.title}">${raw(ui.productImage(p))}</a>
      <button class="fav-btn ${fav ? 'active' : ''}" data-fav="${p.id}" aria-label="${t('В избранное')}" aria-pressed="${fav}">
        <i class="fa-${fav ? 'solid' : 'regular'} fa-heart"></i></button>
      <div class="absolute top-2 left-2 flex flex-col gap-1 items-start">
        ${p.discountPercent ? raw(html`<span class="chip chip-sale bg-bg/80">−${p.discountPercent}%</span>`) : ''}
        ${p.isAllStar ? raw('<span class="chip chip-allstar">All-Star</span>') : ''}
        ${p.dropOnly ? raw(html`<span class="chip chip-drop bg-bg/80">${t('Релиз')}</span>`) : ''}
      </div>
      <div class="p-3 flex flex-col gap-1.5 flex-1">
        <div class="text-xs text-muted truncate">${who || p.brand}</div>
        <a href="#/product/${p.id}" class="font-semibold leading-snug line-clamp-2 hover:text-accent">${p.title}</a>
        <div class="flex flex-wrap gap-1 items-center">
          ${raw(ui.editionChip(p.edition))}
          ${p.ratingCount ? raw(ui.stars(p.ratingAverage, p.ratingCount)) : ''}
        </div>
        <div class="mt-auto pt-1">${raw(ui.price(p.price, p.oldPrice))}</div>
        <div class="flex flex-wrap gap-1">
          ${sizes.length
            ? raw(shown.map((s) => html`<span class="size-mini">${HM.label.size(s, p.category)}</span>`).join('') +
                (sizes.length > shown.length ? html`<span class="size-mini">+${sizes.length - shown.length}</span>` : ''))
            : raw(html`<span class="text-xs text-err">${t('Нет в наличии')}</span>`)}
        </div>
      </div>
    </article>`;
  };

  ui.productGrid = (items) =>
    `<div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">${items.map(ui.productCard).join('')}</div>`;

  // ---------- Пагинация ----------
  ui.pagination = (page, pages) => {
    if (pages <= 1) return '';
    const nums = new Set([1, pages, page - 1, page, page + 1, page - 2, page + 2].filter((n) => n >= 1 && n <= pages));
    const sorted = [...nums].sort((a, b) => a - b);
    let out = '';
    let prev = 0;
    for (const n of sorted) {
      if (n - prev > 1) out += '<span class="px-2 text-muted">…</span>';
      out += html`<button class="btn btn-sm ${n === page ? 'btn-primary' : 'btn-secondary'}" data-page="${n}" ${n === page ? 'aria-current="page"' : ''}>${n}</button>`;
      prev = n;
    }
    return html`<nav class="flex flex-wrap items-center justify-center gap-1 mt-8" aria-label="${t('Страницы')}">
      <button class="btn btn-sm btn-secondary" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="${t('Назад')}"><i class="fa-solid fa-chevron-left"></i></button>
      ${raw(out)}
      <button class="btn btn-sm btn-secondary" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="${t('Вперёд')}"><i class="fa-solid fa-chevron-right"></i></button>
    </nav>`;
  };

  // ---------- Обратный отсчёт ----------
  ui.countdownText = (target) => {
    const diff = new Date(target).getTime() - Date.now();
    if (diff <= 0) return null;
    const s = Math.floor(diff / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return (d ? `${d} ${t('д')} ` : '') + `${pad(h)}:${pad(m)}:${pad(sec)}`;
  };
  // Все элементы [data-countdown] обновляются одним таймером
  setInterval(() => {
    HM.qsa('[data-countdown]').forEach((el) => {
      const text = ui.countdownText(el.dataset.countdown);
      el.textContent = text || el.dataset.done || t('Уже началось');
      if (!text && el.dataset.reload && !el.dataset.reloaded) {
        el.dataset.reloaded = '1';
        HM.emit('countdown:done', el.dataset.reload);
      }
    });
  }, 1000);

  // Тема (светлая / тёмная / системная)
  ui.applyTheme = (mode) => {
    const resolved = mode === 'system' ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : mode;
    document.documentElement.dataset.theme = resolved;
  };
})();
