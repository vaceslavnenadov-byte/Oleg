// main.js — запуск приложения: настройки, шапка (меню, поиск), загрузка справочников, маршрутизатор.
// Подключается последним, когда все модули уже зарегистрировали свои экраны.
(function () {
  'use strict';

  const { html, raw, t } = HM;

  // ---------- Тема и язык ----------
  function initTheme() {
    const mode = HM.storage.get('theme', 'dark');
    HM.ui.applyTheme(mode);
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
      if (HM.storage.get('theme', 'dark') === 'system') HM.ui.applyTheme('system');
    });
  }

  // Перевод статичных элементов разметки (атрибуты data-i18n)
  HM.applyI18n = (root = document) => {
    HM.qsa('[data-i18n]', root).forEach((el) => {
      if (!el.dataset.i18nSrc) el.dataset.i18nSrc = el.textContent.trim();
      el.textContent = t(el.dataset.i18nSrc);
    });
    HM.qsa('[data-i18n-placeholder]', root).forEach((el) => {
      if (!el.dataset.i18nSrc) el.dataset.i18nSrc = el.getAttribute('placeholder');
      el.setAttribute('placeholder', t(el.dataset.i18nSrc));
    });
    HM.qsa('[data-i18n-title]', root).forEach((el) => {
      if (!el.dataset.i18nTitle) el.dataset.i18nTitle = el.getAttribute('title');
      el.setAttribute('title', t(el.dataset.i18nTitle));
      el.setAttribute('aria-label', t(el.dataset.i18nTitle));
    });
    document.documentElement.lang = HM.i18n.lang;
  };

  function renderSettingsMenu() {
    const menu = document.getElementById('settings-menu');
    const theme = HM.storage.get('theme', 'dark');
    const lang = HM.i18n.lang;
    const opt = (group, value, icon, label, active) =>
      html`<button class="dropdown-item ${active ? 'active' : ''}" data-${group}="${value}"><i class="fa-solid ${icon} w-4"></i>${label}${active ? raw('<i class="fa-solid fa-check ml-auto"></i>') : ''}</button>`;
    menu.innerHTML = html`<div class="suggest-group">${t('Тема')}</div>
      ${raw(opt('theme', 'dark', 'fa-moon', t('Тёмная'), theme === 'dark'))}
      ${raw(opt('theme', 'light', 'fa-sun', t('Светлая'), theme === 'light'))}
      ${raw(opt('theme', 'system', 'fa-desktop', t('Как в системе'), theme === 'system'))}
      <div class="suggest-group border-t border-line mt-1">${t('Язык')}</div>
      ${raw(opt('lang', 'ru', 'fa-language', 'Русский', lang === 'ru'))}
      ${raw(opt('lang', 'en', 'fa-language', 'English', lang === 'en'))}`;
  }

  function initSettings() {
    const btn = document.getElementById('settings-btn');
    const menu = document.getElementById('settings-menu');
    btn.addEventListener('click', () => {
      const wasHidden = menu.classList.contains('hidden');
      HM.emit('menus:close');
      if (wasHidden) {
        renderSettingsMenu();
        menu.classList.remove('hidden');
      }
    });
    menu.addEventListener('click', (e) => {
      const themeBtn = e.target.closest('[data-theme]');
      const langBtn = e.target.closest('[data-lang]');
      if (themeBtn) {
        HM.storage.set('theme', themeBtn.dataset.theme);
        HM.ui.applyTheme(themeBtn.dataset.theme);
      }
      if (langBtn && langBtn.dataset.lang !== HM.i18n.lang) {
        HM.i18n.lang = langBtn.dataset.lang;
        HM.storage.set('lang', HM.i18n.lang);
        HM.applyI18n();
        renderHeaderMenus();
        HM.auth.renderUserSlot();
        HM.emit('lang:changed', HM.i18n.lang);
        HM.router.keepScroll = true;
        HM.router.resolve();
      }
      renderSettingsMenu();
    });
  }

  // ---------- Меню «Каталог» и «Команды» ----------
  function renderHeaderMenus() {
    const meta = HM.state.meta;
    const catMenu = document.getElementById('menu-catalog');
    catMenu.innerHTML = html`<div class="grid grid-cols-2 gap-4">
      <div class="space-y-3">
        ${Object.entries(meta.categories).map(([key, c]) =>
          raw(html`<div><a href="#/catalog?category=${key}" class="font-bold hover:text-accent">${t(c.label)}</a>
            <div class="flex flex-col mt-1">${Object.entries(c.sub).map(([sk, sl]) =>
              raw(html`<a href="#/catalog?category=${key}&subcategory=${sk}" class="link text-sm py-0.5">${t(sl)}</a>`))}</div></div>`))}
      </div>
      <div class="space-y-2 border-l border-line pl-4">
        <div class="suggest-group px-0">${t('Подборки')}</div>
        <a href="#/catalog?edition=authentic" class="dropdown-item"><span class="chip chip-authentic">Authentic</span>${t('Игровые версии')}</a>
        <a href="#/catalog?allStar=true" class="dropdown-item"><span class="chip chip-allstar">All-Star</span>${t('Матч всех звёзд')}</a>
        <a href="#/catalog?kit=classic" class="dropdown-item"><i class="fa-solid fa-clock-rotate-left w-4"></i>${t('Ретро-форма Classic')}</a>
        <a href="#/catalog?kit=city" class="dropdown-item"><i class="fa-solid fa-city w-4"></i>City Edition</a>
        <a href="#/catalog?sale=true" class="dropdown-item"><i class="fa-solid fa-percent w-4 text-gold"></i>${t('Со скидкой')}</a>
        <a href="#/catalog?personalizable=true" class="dropdown-item"><i class="fa-solid fa-signature w-4"></i>${t('Своё имя и номер')}</a>
        <a href="#/catalog?sort=new" class="dropdown-item"><i class="fa-solid fa-bolt w-4"></i>${t('Новинки')}</a>
        <a href="#/catalog" class="btn btn-primary btn-sm w-full mt-2">${t('Весь каталог')}</a>
      </div></div>`;

    const teamsMenu = document.getElementById('menu-teams');
    const confNames = { East: t('Восточная конференция'), West: t('Западная конференция') };
    teamsMenu.innerHTML = html`<div class="grid md:grid-cols-2 gap-6">${meta.conferences.map((conf) =>
      raw(html`<div><div class="font-extrabold uppercase text-sm mb-2">${confNames[conf]}</div>
        <div class="grid grid-cols-3 gap-3">${meta.divisions[conf].map((div) =>
          raw(html`<div><div class="suggest-group px-0">${div}</div>${HM.state.teams
            .filter((tm) => tm.division === div)
            .map((tm) => raw(teamLink(tm)))}</div>`))}</div></div>`))}</div>`;
  }

  function teamLink(tm) {
    return html`<a href="#/team/${tm.slug}" class="flex items-center gap-2 py-1 text-sm link">
      <span class="team-dot" style="background:${safeColor(tm.colors.primary)};border-color:${safeColor(tm.colors.secondary)}"></span>
      <span class="truncate">${tm.city} ${tm.name}</span></a>`;
  }

  // Цвет из базы подставляется в style только если это #RRGGBB
  function safeColor(c) {
    return /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : '#888888';
  }
  HM.safeColor = safeColor;

  function initMenus() {
    HM.qsa('[data-menu-toggle]').forEach((btn) => {
      const menu = document.getElementById('menu-' + btn.dataset.menuToggle);
      btn.addEventListener('click', () => {
        const wasHidden = menu.classList.contains('hidden');
        HM.emit('menus:close');
        menu.classList.toggle('hidden', !wasHidden);
        btn.setAttribute('aria-expanded', String(wasHidden));
      });
      menu.addEventListener('click', (e) => {
        if (e.target.closest('a')) HM.emit('menus:close');
      });
    });
    // Клик вне меню закрывает все выпадающие списки
    document.addEventListener('click', (e) => {
      HM.qsa('.dropdown:not(.hidden), .mega-menu:not(.hidden), .suggest:not(.hidden)').forEach((dd) => {
        if (!dd.parentElement.contains(e.target)) dd.classList.add('hidden');
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') HM.emit('menus:close');
    });
    HM.on('menus:close', () => {
      HM.qsa('.dropdown, .mega-menu, .suggest').forEach((dd) => dd.classList.add('hidden'));
      HM.qsa('[data-menu-toggle]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    });
  }

  // ---------- Поиск с подсказками (дебаунс 300 мс) ----------
  function initSearch() {
    const box = document.getElementById('search-box');
    const form = document.getElementById('search-form');
    const input = document.getElementById('search-input');
    const suggest = document.getElementById('search-suggest');
    const mobile = document.getElementById('mobile-search');
    let controller = null;
    let activeIndex = -1;

    // На телефоне строка поиска переносится под шапку
    document.getElementById('search-open').addEventListener('click', () => {
      if (mobile.classList.contains('hidden')) {
        mobile.appendChild(box);
        box.classList.remove('hidden', 'md:block');
        mobile.classList.remove('hidden');
        input.focus();
      } else {
        mobile.classList.add('hidden');
      }
    });

    const run = HM.debounce(async () => {
      const q = input.value.trim();
      if (controller) controller.abort();
      if (q.length < 2) {
        suggest.classList.add('hidden');
        return;
      }
      controller = new AbortController();
      try {
        const data = await HM.api('/search/suggest' + HM.toQuery({ q }), { signal: controller.signal });
        renderSuggest(q, data);
      } catch (err) {
        if (err.name !== 'AbortError') suggest.classList.add('hidden');
      }
    }, 300);

    function renderSuggest(q, data) {
      activeIndex = -1;
      const total = data.products.length + data.teams.length + data.players.length;
      if (!total) {
        suggest.innerHTML = html`<div class="px-3 py-3 text-sm text-muted">${t('Ничего не найдено')}</div>`;
      } else {
        suggest.innerHTML =
          (data.teams.length ? html`<div class="suggest-group">${t('Команды')}</div>${data.teams.map((tm) =>
            raw(html`<a href="#/team/${tm.slug}" class="dropdown-item" data-suggest><span class="team-dot" style="background:${safeColor(tm.colors.primary)};border-color:${safeColor(tm.colors.secondary)}"></span>${tm.city} ${tm.name}</a>`))}` : '') +
          (data.players.length ? html`<div class="suggest-group">${t('Игроки')}</div>${data.players.map((p) =>
            raw(html`<a href="#/player/${p.slug}" class="dropdown-item" data-suggest><span class="w-7 text-center font-black text-accent">${p.number}</span>${p.name}<span class="ml-auto text-xs text-muted">${p.position}</span></a>`))}` : '') +
          (data.products.length ? html`<div class="suggest-group">${t('Товары')}</div>${data.products.map((p) =>
            raw(html`<a href="#/product/${p.id}" class="dropdown-item" data-suggest><i class="fa-solid fa-shirt text-muted w-4"></i><span class="truncate">${p.title}</span><span class="ml-auto font-bold whitespace-nowrap">${HM.fmtPrice(p.price)}</span></a>`))}` : '');
      }
      suggest.innerHTML += html`<a href="#/catalog?q=${encodeURIComponent(q)}" class="dropdown-item text-accent font-bold border-t border-line mt-1" data-suggest>
        <i class="fa-solid fa-magnifying-glass w-4"></i>${t('Все результаты по запросу')} «${q}»</a>`;
      suggest.classList.remove('hidden');
    }

    input.addEventListener('input', run);
    input.addEventListener('focus', () => {
      if (input.value.trim().length >= 2 && suggest.innerHTML) suggest.classList.remove('hidden');
    });
    // Стрелки вверх/вниз по подсказкам
    input.addEventListener('keydown', (e) => {
      const items = HM.qsa('[data-suggest]', suggest);
      if (!items.length || suggest.classList.contains('hidden')) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        activeIndex = (activeIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach((it, i) => it.classList.toggle('active', i === activeIndex));
      } else if (e.key === 'Enter' && activeIndex >= 0) {
        e.preventDefault();
        items[activeIndex].click();
      }
    });
    suggest.addEventListener('click', (e) => {
      if (e.target.closest('a')) {
        suggest.classList.add('hidden');
        mobile.classList.add('hidden');
        input.blur();
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input.value.trim();
      suggest.classList.add('hidden');
      mobile.classList.add('hidden');
      HM.router.go('/catalog', q ? { q } : {});
    });
    // Поле поиска отражает запрос каталога
    HM.on('route:change', (r) => {
      if (r.path !== '/catalog') return;
      input.value = r.query.q || '';
    });
  }

  // Заглушки для экранов, которые ещё не реализованы
  const ALL_ROUTES = ['/', '/catalog', '/team/:slug', '/player/:slug', '/product/:id', '/resale', '/resale/:id', '/drops', '/cart', '/checkout', '/orders', '/favorites', '/profile', '/admin'];
  function registerPlaceholders() {
    for (const p of ALL_ROUTES) {
      if (!HM.router.has(p)) {
        HM.router.add(p, (app) => {
          app.innerHTML = HM.ui.empty('fa-person-digging', t('Раздел в разработке'), p);
        });
      }
    }
  }

  // ---------- Запуск ----------
  async function start() {
    initTheme();
    HM.applyI18n();
    initMenus();
    initSettings();
    initSearch();
    registerPlaceholders();

    const app = document.getElementById('app');
    app.innerHTML = HM.ui.skeletonCards(8).replace(/^/, '<div class="grid grid-cols-2 md:grid-cols-4 gap-4">') + '</div>';
    try {
      const [, me] = await Promise.all([HM.loadMeta(), HM.api('/auth/me')]);
      HM.state.user = me.user;
    } catch (err) {
      app.innerHTML = HM.ui.errorState(err);
      app.querySelector('[data-retry]').addEventListener('click', () => location.reload());
      return;
    }
    renderHeaderMenus();
    // Модули подгружают данные пользователя (корзина, избранное, уведомления)
    HM.emit('auth:changed', HM.state.user);
    started = true;
    HM.router.start();
  }

  // Смена пользователя: перерисовать шапку и текущий экран
  let started = false;
  HM.on('auth:changed', () => {
    HM.auth.renderUserSlot();
    if (started) {
      HM.router.keepScroll = true;
      HM.router.resolve();
    }
  });
  HM.on('user:updated', () => HM.auth.renderUserSlot());

  start();
})();
