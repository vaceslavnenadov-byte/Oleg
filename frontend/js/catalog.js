// catalog.js — главная страница, каталог с фильтрами, страницы команды и игрока
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const catalog = (HM.catalog = {});

  // ======================================================================
  // Главная
  // ======================================================================
  function sectionHtml(title, items, link, id) {
    if (!items || !items.length) return '';
    return html`<section class="mt-10" ${id ? raw(`id="${id}"`) : ''}>
      <div class="flex items-center justify-between mb-4 gap-3">
        <h2 class="section-title">${title}</h2>
        ${link ? raw(html`<a href="${link}" class="link text-sm font-semibold whitespace-nowrap">${t('Смотреть все')} <i class="fa-solid fa-arrow-right"></i></a>`) : ''}
      </div>
      <div class="scroll-x">${raw(items.map((p) => `<div class="w-[46%] sm:w-[31%] lg:w-[23.5%]">${HM.ui.productCard(p)}</div>`).join(''))}</div>
    </section>`;
  }

  function bannersHtml(banners) {
    if (!banners.length) return '';
    const slides = banners
      .map((b, i) => {
        const color = HM.safeColor(b.color);
        const img = b.image && /^\/uploads\/banners\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(b.image)
          ? html`<img src="${b.image}" alt="" class="absolute inset-0 w-full h-full object-cover opacity-40">` : '';
        return html`<div class="hero court-bg ${i === 0 ? '' : 'hidden'}" data-slide="${i}" style="--team-primary:${color}">
          ${raw(img)}
          <div class="absolute inset-0" style="background:linear-gradient(110deg, ${color}55 0%, transparent 65%)"></div>
          <div class="relative p-6 sm:p-10 max-w-2xl flex flex-col gap-3 justify-center min-h-[260px]">
            <span class="chip chip-accent w-fit"><i class="fa-solid fa-basketball"></i> HoopMarket</span>
            <h1 class="h-display text-3xl sm:text-5xl">${b.title}</h1>
            <p class="text-muted text-base sm:text-lg">${b.subtitle}</p>
            <a href="${b.link}" class="btn btn-primary w-fit mt-2">${b.buttonText} <i class="fa-solid fa-arrow-right"></i></a>
          </div>
        </div>`;
      })
      .join('');
    const dots = banners.length > 1
      ? html`<div class="flex gap-2 justify-center mt-3">${banners.map((_, i) =>
          raw(html`<button class="w-8 h-1.5 rounded-full ${i === 0 ? 'bg-accent' : 'bg-line'}" data-dot="${i}" aria-label="${t('Баннер')} ${i + 1}"></button>`))}</div>`
      : '';
    return `<div data-banners>${slides}${dots}</div>`;
  }

  // Автопрокрутка баннеров
  function initBanners(root, id) {
    const box = root.querySelector('[data-banners]');
    if (!box) return;
    const slides = HM.qsa('[data-slide]', box);
    if (slides.length < 2) return;
    let current = 0;
    const show = (i) => {
      current = (i + slides.length) % slides.length;
      slides.forEach((s, k) => s.classList.toggle('hidden', k !== current));
      HM.qsa('[data-dot]', box).forEach((d, k) => {
        d.classList.toggle('bg-accent', k === current);
        d.classList.toggle('bg-line', k !== current);
      });
    };
    box.addEventListener('click', (e) => {
      const dot = e.target.closest('[data-dot]');
      if (dot) show(Number(dot.dataset.dot));
    });
    const timer = setInterval(() => {
      if (!HM.router.isActive(id) || !document.body.contains(box)) return clearInterval(timer);
      show(current + 1);
    }, 7000);
  }

  function teamsTilesHtml() {
    const teams = HM.state.teams;
    return html`<section class="mt-10">
      <div class="flex items-center justify-between mb-4"><h2 class="section-title">${t('Команды')}</h2></div>
      <div class="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-10 gap-2">${teams.map((tm) =>
        raw(html`<a href="#/team/${tm.slug}" class="rounded-xl p-2 text-center border border-line hover:border-accent transition"
            style="background:linear-gradient(160deg, ${HM.safeColor(tm.colors.primary)}, ${HM.safeColor(tm.colors.primary)}cc 60%, ${HM.safeColor(tm.colors.secondary)})"
            title="${tm.city} ${tm.name}">
          <div class="font-black text-lg tracking-wider" style="color:${HM.ui.contrastText(tm.colors.primary)}">${tm.abbr}</div>
          <div class="text-[10px] truncate" style="color:${HM.ui.contrastText(tm.colors.primary)}">${tm.name}</div>
        </a>`))}</div></section>`;
  }

  function dropsHtml(drops) {
    if (!drops || !drops.length) return '';
    return html`<section class="mt-10">
      <div class="flex items-center justify-between mb-4 gap-3">
        <h2 class="section-title">${t('Ближайшие релизы')}</h2>
        <a href="#/drops" class="link text-sm font-semibold">${t('Все релизы')} <i class="fa-solid fa-arrow-right"></i></a>
      </div>
      <div class="grid md:grid-cols-2 gap-4">${drops.map((d) => raw(HM.drops ? HM.drops.cardHtml(d) : ''))}</div>
    </section>`;
  }

  function resaleHtml(listings) {
    if (!listings || !listings.length || !HM.resale) return '';
    return html`<section class="mt-10">
      <div class="flex items-center justify-between mb-4 gap-3">
        <h2 class="section-title">${t('Популярное на перепродаже')}</h2>
        <a href="#/resale" class="link text-sm font-semibold">${t('Все объявления')} <i class="fa-solid fa-arrow-right"></i></a>
      </div>
      <div class="scroll-x">${raw(listings.map((l) => `<div class="w-[46%] sm:w-[31%] lg:w-[23.5%]">${HM.resale.cardHtml(l)}</div>`).join(''))}</div>
    </section>`;
  }

  async function renderHome(app, params, query, id) {
    app.innerHTML = `${HM.ui.skeletonBlock(260)}<div class="grid grid-cols-2 md:grid-cols-4 gap-4 mt-10">${HM.ui.skeletonCards(4)}</div>`;
    const data = await HM.api('/home');
    if (!HM.router.isActive(id)) return;
    app.innerHTML =
      bannersHtml(data.banners) +
      dropsHtml(data.drops) +
      sectionHtml(t('Для вас'), data.forYou, '#/catalog', 'for-you') +
      sectionHtml(t('Матч всех звёзд'), data.allStar, '#/catalog?allStar=true') +
      sectionHtml(t('Новинки сезона'), data.newSeason, '#/catalog?sort=new') +
      sectionHtml(t('Аутентик-коллекция'), data.authentic, '#/catalog?edition=authentic') +
      teamsTilesHtml() +
      resaleHtml(data.resale) +
      sectionHtml(t('Популярное'), data.popular, '#/catalog');
    initBanners(app, id);
    if (!data.forYou.length && HM.isLoggedIn()) {
      // Подсказка: подписка на команды наполнит раздел «Для вас»
      const hint = document.createElement('div');
      hint.className = 'panel p-4 mt-10 flex flex-wrap items-center gap-3';
      hint.innerHTML = html`<i class="fa-solid fa-star text-gold text-xl"></i>
        <div class="flex-1 min-w-[200px]"><div class="font-bold">${t('Раздел «Для вас»')}</div>
        <div class="text-sm text-muted">${t('Следите за командами и игроками — здесь появятся их товары.')}</div></div>
        <a href="#/team/${HM.state.teams[0] ? HM.state.teams[0].slug : ''}" class="btn btn-secondary btn-sm">${t('Выбрать команду')}</a>`;
      app.insertBefore(hint, app.children[1] || null);
    }
  }

  // ======================================================================
  // Каталог с фильтрами (используется также на страницах команды и игрока)
  // ======================================================================
  const FILTER_KEYS = ['q', 'category', 'subcategory', 'team', 'conference', 'player', 'position', 'edition', 'kit', 'season', 'allStar',
    'size', 'brand', 'gender', 'priceMin', 'priceMax', 'sale', 'personalizable', 'sort', 'page'];

  let facetsCache = null;
  let playersCache = null;
  async function loadFacets() {
    if (!facetsCache) facetsCache = await HM.api('/facets');
    if (!playersCache) playersCache = (await HM.api('/players')).players;
    return { facets: facetsCache, players: playersCache };
  }

  const csv = (v) => (v ? String(v).split(',').filter(Boolean) : []);

  function checkboxGroup(name, options, selected) {
    return options
      .map(([value, label, extra]) =>
        html`<label class="checkbox py-0.5"><input type="checkbox" name="${name}" value="${value}" ${selected.includes(value) ? 'checked' : ''}>
          ${raw(extra || '')}<span>${label}</span></label>`)
      .join('');
  }

  function chipGroup(name, options, selected, single = false) {
    return html`<div class="flex flex-wrap gap-1.5" data-chips="${name}" data-single="${single ? 1 : 0}">${options.map(([value, label]) =>
      raw(html`<button type="button" class="size-btn !min-w-0 !h-8 !px-2.5 text-sm ${selected.includes(value) ? 'selected' : ''}" data-value="${value}">${label}</button>`))}</div>`;
  }

  function filterBlock(title, body, open = true) {
    return html`<details class="border-b border-line py-3" ${open ? 'open' : ''}>
      <summary class="font-bold cursor-pointer select-none flex justify-between items-center">${title}<i class="fa-solid fa-chevron-down text-xs text-muted"></i></summary>
      <div class="mt-2 space-y-1">${raw(body)}</div></details>`;
  }

  function filtersHtml(q, fixed, facets, players) {
    const meta = HM.state.meta;
    const parts = [];
    // Категория
    parts.push(filterBlock(t('Категория'), checkboxGroup('category', Object.entries(meta.categories).map(([k, c]) => [k, t(c.label)]), csv(q.category))));
    const cats = csv(q.category);
    if (cats.length === 1 && Object.keys(meta.categories[cats[0]].sub).length) {
      parts.push(filterBlock(t('Тип'), chipGroup('subcategory', Object.entries(meta.categories[cats[0]].sub).map(([k, l]) => [k, t(l)]), csv(q.subcategory), true)));
    }
    // Команда и конференция
    if (!fixed.team && !fixed.player) {
      const teamOptions = meta.conferences
        .map((conf) => html`<optgroup label="${conf === 'East' ? t('Восток') : t('Запад')}">${HM.state.teams
          .filter((tm) => tm.conference === conf)
          .map((tm) => raw(html`<option value="${tm.slug}" ${q.team === tm.slug ? 'selected' : ''}>${tm.city} ${tm.name}</option>`))}</optgroup>`)
        .join('');
      parts.push(filterBlock(t('Команда'), html`<select class="select" name="team"><option value="">${t('Все команды')}</option>${raw(teamOptions)}</select>
        <div class="mt-2">${raw(chipGroup('conference', [['East', t('Восток')], ['West', t('Запад')]], csv(q.conference), true))}</div>`));
    }
    // Игрок и позиция
    if (!fixed.player) {
      const teamSlug = fixed.team || q.team;
      const team = teamSlug ? HM.state.teams.find((tm) => tm.slug === teamSlug) : null;
      const list = team ? players.filter((p) => String(p.teamId) === String(team.id)) : players;
      parts.push(filterBlock(t('Игрок'), html`<select class="select" name="player"><option value="">${t('Все игроки')}</option>${list.map((p) =>
        raw(html`<option value="${p.slug}" ${q.player === p.slug ? 'selected' : ''}>${p.name} #${p.number}</option>`))}</select>
        <div class="mt-2">${raw(chipGroup('position', meta.positions.map((p) => [p, p]), csv(q.position), true))}</div>`, !!q.player || !!q.position));
    }
    // Версия
    parts.push(filterBlock(t('Версия'), checkboxGroup('edition', Object.entries(meta.editions).map(([k, e]) =>
      [k, e.label, `<span class="w-2.5 h-2.5 rounded-full inline-block" style="background:var(--hm-ed-${k})"></span>`]), csv(q.edition))));
    // Комплект
    parts.push(filterBlock(t('Комплект'), checkboxGroup('kit', Object.entries(meta.kits).map(([k, l]) => [k, t(l)]), csv(q.kit)), !!q.kit));
    // Размер
    const sizes = csv(q.size);
    parts.push(filterBlock(t('Размер в наличии'), html`
      <div class="text-xs text-muted">${t('Одежда')}</div>${raw(chipGroup('size', [...meta.sizes.apparel, meta.sizes.oneSize].map((s) => [s, s]), sizes))}
      <div class="text-xs text-muted mt-2">Authentic</div>${raw(chipGroup('size', meta.sizes.authentic.map((s) => [s, s]), sizes))}
      <div class="text-xs text-muted mt-2">${t('Кроссовки')} US</div>${raw(chipGroup('size', meta.sizes.shoesUS.map((s) => [s, s]), sizes))}`, sizes.length > 0));
    // Цена
    parts.push(filterBlock(t('Цена, ₽'), html`<div class="flex gap-2 items-center">
      <input class="input" type="number" name="priceMin" min="0" step="100" placeholder="${t('от')} ${facets.price.min}" value="${q.priceMin || ''}" inputmode="numeric">
      <span class="text-muted">—</span>
      <input class="input" type="number" name="priceMax" min="0" step="100" placeholder="${t('до')} ${facets.price.max}" value="${q.priceMax || ''}" inputmode="numeric"></div>`));
    // Флажки
    parts.push(filterBlock(t('Особенности'), html`
      <label class="checkbox py-0.5"><input type="checkbox" name="sale" value="true" ${q.sale === 'true' ? 'checked' : ''}><span>${t('Со скидкой')}</span></label>
      <label class="checkbox py-0.5"><input type="checkbox" name="personalizable" value="true" ${q.personalizable === 'true' ? 'checked' : ''}><span>${t('Можно нанести имя и номер')}</span></label>
      <label class="checkbox py-0.5"><input type="checkbox" name="allStar" value="true" ${q.allStar === 'true' ? 'checked' : ''}><span>All-Star</span></label>`));
    // Сезон, бренд, пол
    parts.push(filterBlock(t('Сезон'), html`<select class="select" name="season"><option value="">${t('Любой')}</option>${facets.seasons.map((s) =>
      raw(html`<option value="${s}" ${q.season === s ? 'selected' : ''}>${s}</option>`))}</select>`, !!q.season));
    parts.push(filterBlock(t('Бренд'), checkboxGroup('brand', facets.brands.map((b) => [b, b]), csv(q.brand)), !!q.brand));
    parts.push(filterBlock(t('Для кого'), checkboxGroup('gender', Object.entries(meta.genders).map(([k, l]) => [k, t(l)]), csv(q.gender)), !!q.gender));
    return parts.join('');
  }

  // Читаем состояние фильтров из формы
  function readFilters(form, fixed) {
    const q = {};
    const fd = new FormData(form);
    for (const key of ['category', 'edition', 'kit', 'brand', 'gender']) {
      const all = fd.getAll(key);
      if (all.length) q[key] = all.join(',');
    }
    for (const key of ['team', 'player', 'season', 'priceMin', 'priceMax']) {
      const v = (fd.get(key) || '').toString().trim();
      if (v) q[key] = v;
    }
    for (const key of ['sale', 'personalizable', 'allStar']) if (fd.get(key)) q[key] = 'true';
    HM.qsa('[data-chips]', form).forEach((group) => {
      const vals = HM.qsa('.selected', group).map((b) => b.dataset.value);
      if (vals.length) q[group.dataset.chips] = [...new Set([...(q[group.dataset.chips] ? q[group.dataset.chips].split(',') : []), ...vals])].join(',');
    });
    // Подкатегория имеет смысл только при одной категории
    if (!q.category || q.category.includes(',')) delete q.subcategory;
    for (const k of Object.keys(fixed)) delete q[k];
    return q;
  }

  // Подписи активных фильтров (чипы над выдачей)
  function activeChips(q, fixed) {
    const meta = HM.state.meta;
    const chips = [];
    const add = (key, value, label) => chips.push(html`<button class="chip chip-accent hover:opacity-80" data-remove="${key}" data-value="${value}">${label} <i class="fa-solid fa-xmark"></i></button>`);
    if (q.q) add('q', q.q, `«${q.q}»`);
    csv(q.category).forEach((c) => add('category', c, HM.label.category(c)));
    if (q.subcategory && q.category) add('subcategory', q.subcategory, HM.label.sub(q.category, q.subcategory));
    if (q.team && !fixed.team) {
      const tm = HM.state.teams.find((x) => x.slug === q.team);
      add('team', q.team, tm ? tm.name : q.team);
    }
    if (q.conference) add('conference', q.conference, q.conference === 'East' ? t('Восток') : t('Запад'));
    if (q.player && !fixed.player) {
      const p = (playersCache || []).find((x) => x.slug === q.player);
      add('player', q.player, p ? p.name : q.player);
    }
    if (q.position) add('position', q.position, q.position);
    csv(q.edition).forEach((e) => add('edition', e, meta.editions[e] ? meta.editions[e].label : e));
    csv(q.kit).forEach((k) => add('kit', k, HM.label.kit(k)));
    csv(q.size).forEach((s) => add('size', s, t('Размер') + ' ' + s));
    csv(q.brand).forEach((b) => add('brand', b, b));
    csv(q.gender).forEach((g) => add('gender', g, HM.label.gender(g)));
    if (q.season) add('season', q.season, q.season);
    if (q.priceMin) add('priceMin', q.priceMin, t('от') + ' ' + HM.fmtPrice(q.priceMin));
    if (q.priceMax) add('priceMax', q.priceMax, t('до') + ' ' + HM.fmtPrice(q.priceMax));
    if (q.sale) add('sale', 'true', t('Со скидкой'));
    if (q.personalizable) add('personalizable', 'true', t('Имя и номер'));
    if (q.allStar) add('allStar', 'true', 'All-Star');
    return chips.join('');
  }

  const SORT_LABELS = () => ({
    popular: t('Популярные'),
    new: t('Новинки'),
    price_asc: t('Сначала дешевле'),
    price_desc: t('Сначала дороже'),
    rating: t('По рейтингу'),
    discount: t('По размеру скидки'),
  });

  // Отрисовка каталога в контейнер. fixed — фильтры, заданные страницей (команда/игрок)
  async function mountCatalog(container, query, { fixed = {}, id, basePath = '/catalog', title = t('Каталог') } = {}) {
    const state = {};
    for (const k of FILTER_KEYS) if (query[k]) state[k] = query[k];

    container.innerHTML = html`
      <div class="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div><h1 class="h-display text-2xl sm:text-3xl" data-title>${title}</h1>
          <div class="text-muted text-sm mt-1" data-count>&nbsp;</div></div>
        <div class="flex gap-2 items-center">
          <button class="btn btn-secondary lg:hidden" data-open-filters><i class="fa-solid fa-sliders"></i> ${t('Фильтры')}</button>
          <label class="sr-only" for="sort-select">${t('Сортировка')}</label>
          <select id="sort-select" class="select w-auto" data-sort>${Object.entries(SORT_LABELS()).map(([k, l]) =>
            raw(html`<option value="${k}" ${(state.sort || 'popular') === k ? 'selected' : ''}>${l}</option>`))}</select>
        </div>
      </div>
      <div class="flex flex-wrap gap-2 mb-4" data-chips-active></div>
      <div class="grid lg:grid-cols-[260px_1fr] gap-6 items-start">
        <aside class="hidden lg:block panel px-4 py-1 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-auto" data-filters-panel>
          <div class="flex items-center justify-between pt-3 lg:hidden">
            <div class="font-extrabold">${t('Фильтры')}</div>
            <button class="icon-btn" data-close-filters aria-label="${t('Закрыть')}"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <form data-filters>${raw(HM.ui.skeletonLines(8))}</form>
          <div class="py-3 flex gap-2">
            <button class="btn btn-secondary btn-sm flex-1" data-reset>${t('Сбросить')}</button>
            <button class="btn btn-primary btn-sm flex-1 lg:hidden" data-close-filters>${t('Показать')}</button>
          </div>
        </aside>
        <div><div data-results>${raw(HM.ui.productGrid([]))}</div></div>
      </div>`;

    const form = container.querySelector('[data-filters]');
    const panel = container.querySelector('[data-filters-panel]');
    const results = container.querySelector('[data-results]');
    let requestController = null;

    // Фильтры-панель на телефоне открывается поверх страницы
    const openPanel = (open) => {
      panel.classList.toggle('hidden', !open);
      panel.classList.toggle('fixed', open);
      panel.classList.toggle('inset-0', open);
      panel.classList.toggle('z-50', open);
      panel.classList.toggle('overflow-auto', open);
      panel.classList.toggle('rounded-none', open);
      document.body.classList.toggle('modal-open', open);
    };
    container.querySelector('[data-open-filters]').addEventListener('click', () => openPanel(true));
    HM.qsa('[data-close-filters]', container).forEach((b) => b.addEventListener('click', () => openPanel(false)));
    window.matchMedia('(min-width: 1024px)').addEventListener('change', (e) => {
      if (!document.body.contains(panel)) return;
      if (e.matches) {
        openPanel(false);
        panel.classList.remove('hidden');
      }
    });

    async function load() {
      if (requestController) requestController.abort();
      requestController = new AbortController();
      results.innerHTML = `<div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">${HM.ui.skeletonCards(8)}</div>`;
      container.querySelector('[data-chips-active]').innerHTML = activeChips(state, fixed);
      try {
        const data = await HM.api('/products' + HM.toQuery({ ...state, ...fixed, limit: 24 }), { signal: requestController.signal });
        if (id && !HM.router.isActive(id)) return;
        container.querySelector('[data-count]').textContent = `${t('Найдено')}: ${HM.fmtNumber(data.total)} ${HM.plural(data.total, [t('товар'), t('товара'), t('товаров')])}`;
        if (!data.items.length) {
          results.innerHTML = HM.ui.empty('fa-basketball', t('Ничего не найдено'), t('Попробуйте изменить или сбросить фильтры.'), `<button class="btn btn-secondary" data-reset-empty>${t('Сбросить фильтры')}</button>`);
          const btn = results.querySelector('[data-reset-empty]');
          if (btn) btn.addEventListener('click', reset);
          return;
        }
        results.innerHTML = HM.ui.productGrid(data.items) + HM.ui.pagination(data.page, data.pages);
      } catch (err) {
        if (err.name === 'AbortError') return;
        results.innerHTML = HM.ui.errorState(err);
        const retry = results.querySelector('[data-retry]');
        if (retry) retry.addEventListener('click', load);
      }
    }

    // Изменение фильтров: адрес обновляется без новой записи в истории
    function apply(resetPage = true) {
      const sort = state.sort;
      const q = state.q;
      const page = state.page;
      for (const k of Object.keys(state)) delete state[k];
      Object.assign(state, readFilters(form, fixed));
      if (sort) state.sort = sort;
      if (q) state.q = q;
      if (!resetPage && page) state.page = page;
      HM.router.replaceQuery(state);
      if (basePath === '/catalog') container.querySelector('[data-title]').textContent = titleFor(state);
      load();
    }

    function reset() {
      for (const k of Object.keys(state)) if (k !== 'sort') delete state[k];
      HM.router.replaceQuery(state);
      renderForm();
      load();
    }

    async function renderForm() {
      const { facets, players } = await loadFacets();
      if (id && !HM.router.isActive(id)) return;
      form.innerHTML = filtersHtml(state, fixed, facets, players);
    }

    form.addEventListener('change', (e) => {
      // Смена категории или команды меняет состав зависимых фильтров
      if (e.target.name === 'category' || e.target.name === 'team') {
        apply();
        renderForm();
        return;
      }
      if (e.target.name === 'priceMin' || e.target.name === 'priceMax') return;
      apply();
    });
    form.addEventListener('input', HM.debounce((e) => {
      if (e.target.name === 'priceMin' || e.target.name === 'priceMax') apply();
    }, 600));
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-chips] [data-value]');
      if (!chip) return;
      const group = chip.closest('[data-chips]');
      if (group.dataset.single === '1') {
        HM.qsa('[data-value]', group).forEach((b) => b !== chip && b.classList.remove('selected'));
      }
      chip.classList.toggle('selected');
      // Один и тот же размер не может стоять в двух группах — синхронизируем
      if (group.dataset.chips === 'size') {
        HM.qsa(`[data-chips="size"] [data-value="${CSS.escape(chip.dataset.value)}"]`, form).forEach((b) => b.classList.toggle('selected', chip.classList.contains('selected')));
      }
      apply();
    });
    container.querySelector('[data-reset]').addEventListener('click', reset);
    container.querySelector('[data-sort]').addEventListener('change', (e) => {
      state.sort = e.target.value;
      delete state.page;
      HM.router.replaceQuery(state);
      load();
    });
    container.querySelector('[data-chips-active]').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove]');
      if (!btn) return;
      const key = btn.dataset.remove;
      const rest = csv(state[key]).filter((v) => v !== btn.dataset.value);
      if (rest.length && !['q', 'team', 'player', 'season', 'priceMin', 'priceMax'].includes(key)) state[key] = rest.join(',');
      else delete state[key];
      if (key === 'category') delete state.subcategory;
      if (key === 'q') {
        const input = document.getElementById('search-input');
        if (input) input.value = '';
      }
      delete state.page;
      HM.router.replaceQuery(state);
      if (basePath === '/catalog') container.querySelector('[data-title]').textContent = titleFor(state);
      renderForm();
      load();
    });
    results.addEventListener('click', (e) => {
      const pageBtn = e.target.closest('[data-page]');
      if (!pageBtn || pageBtn.disabled) return;
      state.page = pageBtn.dataset.page;
      HM.router.replaceQuery(state);
      load();
      container.scrollIntoView({ behavior: 'smooth' });
    });

    renderForm();
    await load();
  }

  // Заголовок каталога по выбранной категории или подборке
  function titleFor(q) {
    const cats = csv(q.category);
    if (q.q) return `${t('Поиск')}: «${q.q}»`;
    if (cats.length === 1) return q.subcategory ? HM.label.sub(cats[0], q.subcategory) : HM.label.category(cats[0]);
    if (q.allStar) return t('Матч всех звёзд');
    if (q.edition === 'authentic') return t('Аутентик-коллекция');
    if (q.sale) return t('Скидки');
    return t('Каталог');
  }

  async function renderCatalog(app, params, query, id) {
    await mountCatalog(app, query, { id, title: titleFor(query) });
  }

  // ======================================================================
  // Страница команды
  // ======================================================================
  async function renderTeam(app, { slug }, query, id) {
    app.innerHTML = HM.ui.skeletonBlock(220);
    const data = await HM.api('/teams/' + encodeURIComponent(slug));
    if (!HM.router.isActive(id)) return;
    const tm = data.team;
    const primary = HM.safeColor(tm.colors.primary);
    const secondary = HM.safeColor(tm.colors.secondary);
    const ink = HM.ui.contrastText(primary);
    const following = HM.state.user && HM.state.user.favoriteTeams.map(String).includes(String(tm.id));
    app.innerHTML = html`
      <section class="hero team-hero p-6 sm:p-10 mb-8" style="--team-primary:${primary};--team-secondary:${secondary};color:${ink}">
        <div class="absolute right-4 sm:right-10 top-1/2 -translate-y-1/2 font-black opacity-15 text-[120px] sm:text-[200px] leading-none select-none" aria-hidden="true">${tm.abbr}</div>
        <div class="relative">
          <div class="text-sm font-bold uppercase tracking-widest opacity-80">${tm.conference === 'East' ? t('Восточная конференция') : t('Западная конференция')} · ${tm.division}</div>
          <h1 class="h-display text-4xl sm:text-6xl mt-2">${tm.city}<br>${tm.name}</h1>
          <div class="flex flex-wrap gap-2 mt-5">
            <button class="btn ${following ? 'btn-secondary' : 'btn-primary'}" data-follow-team="${tm.id}">
              <i class="fa-${following ? 'solid' : 'regular'} fa-star"></i> ${following ? t('Вы следите') : t('Следить за командой')}</button>
            <span class="btn btn-ghost pointer-events-none" style="color:${ink}">${data.productCount} ${HM.plural(data.productCount, [t('товар'), t('товара'), t('товаров')])}</span>
          </div>
        </div>
      </section>
      <section class="mb-10">
        <h2 class="section-title mb-4">${t('Состав')}</h2>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">${data.players.map((p) =>
          raw(html`<a href="#/player/${p.slug}" class="panel p-4 flex items-center gap-3 hover:border-accent transition">
            <div class="w-12 h-12 rounded-full flex items-center justify-center font-black text-lg shrink-0" style="background:${primary};color:${ink};border:3px solid ${secondary}">${p.number}</div>
            <div class="min-w-0"><div class="font-bold truncate">${p.name}</div><div class="text-xs text-muted">${p.position}</div></div>
          </a>`))}</div>
      </section>
      <div data-team-catalog></div>`;
    bindFollow(app);
    await mountCatalog(app.querySelector('[data-team-catalog]'), query, {
      fixed: { team: tm.slug },
      id,
      basePath: '/team/' + tm.slug,
      title: t('Товары команды'),
    });
  }

  // ======================================================================
  // Страница игрока
  // ======================================================================
  async function renderPlayer(app, { slug }, query, id) {
    app.innerHTML = HM.ui.skeletonBlock(220);
    const data = await HM.api('/players/' + encodeURIComponent(slug));
    if (!HM.router.isActive(id)) return;
    const p = data.player;
    const tm = data.team;
    const primary = tm ? HM.safeColor(tm.colors.primary) : '#f97316';
    const secondary = tm ? HM.safeColor(tm.colors.secondary) : '#151b26';
    const ink = HM.ui.contrastText(primary);
    const following = HM.state.user && HM.state.user.favoritePlayers.map(String).includes(String(p.id));
    app.innerHTML = html`
      <section class="hero team-hero p-6 sm:p-10 mb-8" style="--team-primary:${primary};--team-secondary:${secondary};color:${ink}">
        <div class="absolute right-4 sm:right-12 top-1/2 -translate-y-1/2 font-black opacity-20 text-[140px] sm:text-[220px] leading-none select-none" aria-hidden="true">${p.number}</div>
        <div class="relative">
          ${tm ? raw(html`<a href="#/team/${tm.slug}" class="text-sm font-bold uppercase tracking-widest opacity-80 hover:opacity-100">${tm.city} ${tm.name}</a>`) : ''}
          <h1 class="h-display text-4xl sm:text-6xl mt-2">${p.name}</h1>
          <div class="flex gap-4 mt-3 text-lg font-bold"><span>#${p.number}</span><span>${p.position}</span></div>
          <div class="flex flex-wrap gap-2 mt-5">
            <button class="btn ${following ? 'btn-secondary' : 'btn-primary'}" data-follow-player="${p.id}">
              <i class="fa-${following ? 'solid' : 'regular'} fa-star"></i> ${following ? t('Вы следите') : t('Следить за игроком')}</button>
          </div>
        </div>
      </section>
      <div data-player-catalog></div>`;
    bindFollow(app);
    await mountCatalog(app.querySelector('[data-player-catalog]'), query, {
      fixed: { player: p.slug },
      id,
      basePath: '/player/' + p.slug,
      title: t('Товары с игроком'),
    });
  }

  // Кнопки «Следить» — сама подписка реализована в profile.js
  function bindFollow(root) {
    HM.qsa('[data-follow-team], [data-follow-player]', root).forEach((btn) =>
      btn.addEventListener('click', () => {
        if (!HM.auth.require()) return;
        if (HM.profile && HM.profile.toggleFollow) HM.profile.toggleFollow(btn);
      })
    );
  }

  catalog.mount = mountCatalog;

  HM.router.add('/', renderHome);
  HM.router.add('/catalog', renderCatalog);
  HM.router.add('/team/:slug', renderTeam);
  HM.router.add('/player/:slug', renderPlayer);
})();
