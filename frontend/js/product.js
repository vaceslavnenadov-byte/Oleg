// product.js — карточка товара: галерея, версия, размер, персонализация с предпросмотром, характеристики
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const product = (HM.product = {});

  // Правила персонализации — те же, что проверяет сервер
  const NAME_RE = /^[A-Za-z]+(?:[ -][A-Za-z]+)*$/;
  product.validatePersonalization = (name, number) => {
    const errors = {};
    const max = HM.state.meta.rules.PERSONALIZATION_NAME_MAX;
    if (!name) errors.name = t('Введите имя');
    else if (name.length > max) errors.name = t('Не больше {n} символов', { n: max });
    else if (!NAME_RE.test(name)) errors.name = t('Только латинские буквы, пробел и дефис');
    if (number === '') errors.number = t('Введите номер');
    else if (!/^\d{1,2}$/.test(number)) errors.number = t('Целое число от 0 до 99');
    return errors;
  };

  // Предпросмотр надписи на спине джерси
  product.backPreviewSvg = (p, name, number) => {
    const c = (p.team && p.team.colors) || {};
    const primary = HM.safeColor(c.primary || '#f97316');
    const secondary = HM.safeColor(c.secondary || '#1e2633');
    const ink = HM.ui.contrastText(primary);
    const n = HM.esc((name || 'NAME').toUpperCase());
    const num = HM.esc(number === '' || number === undefined ? '00' : number);
    const fontSize = n.length > 9 ? 13 : n.length > 6 ? 16 : 19;
    return `<svg viewBox="0 0 200 200" role="img" aria-label="${HM.esc(t('Предпросмотр надписи'))}">
      <path d="M62 18h20q18 10 36 0h20l4 22q6 24 30 30v112H28V70q24-6 30-30z" fill="${primary}" stroke="${secondary}" stroke-width="5" stroke-linejoin="round"/>
      <path d="M82 18q18 10 36 0" fill="none" stroke="${secondary}" stroke-width="7"/>
      <text x="100" y="62" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="${fontSize}" fill="${ink}" letter-spacing="1.5">${n}</text>
      <text x="100" y="138" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="64" fill="${ink}" stroke="${secondary}" stroke-width="2.5">${num}</text>
    </svg>`;
  };

  function galleryHtml(p) {
    const images = (p.images || []).filter((src) => /^\/uploads\/products\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(src));
    const main = html`<div class="product-media rounded-2xl border border-line" data-main-media>${raw(HM.ui.productImage(p, 0))}</div>`;
    if (images.length < 2) return main;
    return main + html`<div class="flex gap-2 mt-3 overflow-x-auto">${images.map((src, i) =>
      raw(html`<button class="w-16 h-16 rounded-lg overflow-hidden border ${i === 0 ? 'border-accent' : 'border-line'} shrink-0" data-thumb="${i}">
        <img src="${src}" alt="" class="w-full h-full object-cover"></button>`))}</div>`;
  }

  // Сравнение трёх версий джерси
  function editionsCompareHtml(current) {
    const eds = HM.state.meta.editions;
    return html`<div class="grid gap-2">${Object.entries(eds).map(([key, e]) =>
      raw(html`<div class="panel-2 p-3 ${key === current ? 'ring-2 ring-accent' : ''}">
        <div class="flex items-center gap-2 mb-1">${raw(HM.ui.editionChip(key))}${key === current ? raw(html`<span class="text-xs text-accent font-bold">${t('этот товар')}</span>`) : ''}</div>
        <div class="text-sm text-muted">${t(e.hint)}</div></div>`))}</div>`;
  }

  function specsHtml(p) {
    const rows = [
      [t('Категория'), HM.label.category(p.category) + (p.subcategory ? ' · ' + HM.label.sub(p.category, p.subcategory) : '')],
      [t('Бренд'), p.brand],
      p.team ? [t('Команда'), `${p.team.city} ${p.team.name}`] : null,
      p.player ? [t('Игрок'), `${p.player.name} #${p.player.number} (${p.player.position})`] : null,
      p.edition ? [t('Версия'), HM.label.edition(p.edition)] : null,
      p.kit ? [t('Комплект'), HM.label.kit(p.kit)] : null,
      [t('Сезон'), p.season],
      [t('Для кого'), HM.label.gender(p.gender)],
      p.material ? [t('Материал'), p.material] : null,
    ].filter(Boolean);
    return html`<dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">${rows.map(([k, v]) =>
      raw(html`<dt class="text-muted">${k}</dt><dd class="font-medium">${v}</dd>`))}</dl>`;
  }

  async function renderProduct(app, { id }, query, routeId) {
    app.innerHTML = `<div class="grid md:grid-cols-2 gap-8">${HM.ui.skeletonBlock(480)}<div>${HM.ui.skeletonLines(8)}</div></div>`;
    const { product: p } = await HM.api('/products/' + encodeURIComponent(id));
    if (!HM.router.isActive(routeId)) return;
    const rules = HM.state.meta.rules;

    // Состояние экрана
    const state = {
      // Для релиза выбран выигранный размер, для остальных — запомненный размер пользователя
      variantId: p.dropOnly && HM.drops ? HM.drops.winVariantFor(p.id) : HM.sizes.preferred(p),
      quantity: 1,
      personalize: false,
      name: '',
      number: p.player ? String(p.player.number) : '',
    };
    const canPersonalize = p.personalizable && !p.dropOnly;
    const isFav = HM.state.favorites.has(String(p.id));

    app.innerHTML = html`
      <nav class="text-sm text-muted mb-4 flex flex-wrap gap-1 items-center" aria-label="${t('Навигация')}">
        <a href="#/" class="link">${t('Главная')}</a><i class="fa-solid fa-chevron-right text-[10px]"></i>
        <a href="#/catalog?category=${p.category}" class="link">${HM.label.category(p.category)}</a>
        ${p.team ? raw(html`<i class="fa-solid fa-chevron-right text-[10px]"></i><a href="#/team/${p.team.slug}" class="link">${p.team.name}</a>`) : ''}
      </nav>
      <div class="grid md:grid-cols-2 gap-8 items-start">
        <div class="md:sticky md:top-20 min-w-0">${raw(galleryHtml(p))}</div>
        <div class="space-y-5 min-w-0">
          <div>
            <div class="flex flex-wrap gap-x-3 gap-y-1 text-sm mb-1">
              ${p.team ? raw(html`<a href="#/team/${p.team.slug}" class="link font-semibold"><span class="team-dot mr-1 align-middle" style="background:${HM.safeColor(p.team.colors.primary)};border-color:${HM.safeColor(p.team.colors.secondary)}"></span>${p.team.city} ${p.team.name}</a>`) : ''}
              ${p.player ? raw(html`<a href="#/player/${p.player.slug}" class="link font-semibold">${p.player.name} #${p.player.number}</a>`) : ''}
            </div>
            <h1 class="text-2xl sm:text-3xl font-extrabold leading-tight">${p.title}</h1>
            <div class="flex flex-wrap items-center gap-2 mt-2">
              ${raw(HM.ui.editionChip(p.edition))}
              ${p.kit ? raw(html`<span class="chip chip-muted">${HM.label.kit(p.kit)}</span>`) : ''}
              ${p.isAllStar ? raw('<span class="chip chip-allstar">All-Star</span>') : ''}
              <span class="chip chip-muted">${p.season}</span>
              ${p.ratingCount ? raw(html`<a href="#reviews" class="text-sm" data-scroll-reviews>${raw(HM.ui.stars(p.ratingAverage, p.ratingCount))}</a>`) : ''}
            </div>
          </div>

          <div class="flex items-end gap-3 flex-wrap">
            <div data-price>${raw(HM.ui.price(p.price, p.oldPrice, true))}</div>
            ${p.discountPercent ? raw(html`<span class="chip chip-sale mb-1.5">−${p.discountPercent}%</span>`) : ''}
          </div>

          ${p.editionInfo ? raw(html`<details class="panel p-4">
            <summary class="cursor-pointer font-semibold flex items-center gap-2"><i class="fa-solid fa-circle-info text-info"></i>${t('Версия')} ${p.editionInfo.label}: ${t('в чём разница?')}</summary>
            <div class="mt-3">${raw(editionsCompareHtml(p.edition))}</div></details>`) : ''}

          <div>
            <div class="flex items-center justify-between mb-2">
              <span class="font-bold">${t('Размер')} <span class="text-muted font-normal" data-size-label></span></span>
              <button class="link text-sm" data-size-chart><i class="fa-solid fa-ruler"></i> ${t('Таблица размеров')}</button>
            </div>
            ${raw(HM.sizes.selectorHtml(p.variants, p.category, state.variantId))}
            <div class="mt-3" data-fit-hint>${raw(HM.sizes.fitHintHtml(p.sizeFit))}</div>
            <div class="mt-3 hidden" data-out-box>
              <div class="panel-2 p-3 flex flex-wrap items-center gap-3 text-sm">
                <i class="fa-regular fa-bell text-accent"></i><span class="flex-1">${t('Этого размера сейчас нет.')}</span>
                <button class="btn btn-secondary btn-sm" data-stock-alert>${t('Сообщить о поступлении')}</button>
              </div>
            </div>
          </div>

          ${canPersonalize ? raw(html`<div class="panel p-4 space-y-3">
            <label class="checkbox font-semibold"><input type="checkbox" data-personalize>
              <span>${t('Нанести имя и номер')} <span class="text-accent">+${HM.fmtPrice(rules.PERSONALIZATION_PRICE)}</span></span></label>
            <div class="hidden grid sm:grid-cols-[1fr_160px] gap-4 items-start" data-personal-box>
              <div class="space-y-3">
                <div><label class="label" for="pers-name">${t('Имя (латиница, до {n} символов)', { n: rules.PERSONALIZATION_NAME_MAX })}</label>
                  <input id="pers-name" class="input uppercase" maxlength="${rules.PERSONALIZATION_NAME_MAX}" autocomplete="off" spellcheck="false" placeholder="JORDAN" data-pers-name>
                  <div class="field-error hidden" data-err-name></div></div>
                <div><label class="label" for="pers-number">${t('Номер (0–99)')}</label>
                  <input id="pers-number" class="input" inputmode="numeric" maxlength="2" value="${state.number}" data-pers-number>
                  <div class="field-error hidden" data-err-number></div></div>
                <p class="text-xs text-warning flex gap-2" style="color:var(--hm-warn)"><i class="fa-solid fa-triangle-exclamation mt-0.5"></i>${t('Товар с персонализацией нельзя вернуть.')}</p>
              </div>
              <div class="panel-2 p-2" data-preview>${raw(product.backPreviewSvg(p, '', state.number))}</div>
            </div>
          </div>`) : ''}

          ${p.dropOnly ? raw(html`<div class="panel p-4 border-gold flex gap-3 items-start" style="border-color:var(--hm-gold)">
              <i class="fa-solid fa-ticket text-gold text-xl mt-1"></i>
              <div class="flex-1"><div class="font-bold">${t('Лимитированный релиз')}</div>
              <p class="text-sm text-muted">${t('Купить этот товар может только победитель розыгрыша — по обычной цене, в течение 24 часов после розыгрыша.')}</p>
              <a href="#/drops" class="btn btn-secondary btn-sm mt-2">${t('К розыгрышам')}</a></div></div>`) : ''}

          <div class="flex gap-2 items-stretch">
            <div class="flex items-center panel-2 !rounded-xl">
              <button class="icon-btn" data-qty="-1" aria-label="${t('Меньше')}"><i class="fa-solid fa-minus"></i></button>
              <span class="w-8 text-center font-bold" data-qty-value>1</span>
              <button class="icon-btn" data-qty="1" aria-label="${t('Больше')}"><i class="fa-solid fa-plus"></i></button>
            </div>
            <button class="btn btn-primary flex-1 text-base" data-add-cart><i class="fa-solid fa-bag-shopping"></i> <span data-add-label>${t('В корзину')}</span></button>
            <button class="btn btn-secondary ${isFav ? 'text-err' : ''}" data-fav="${p.id}" aria-label="${t('В избранное')}" aria-pressed="${isFav}">
              <i class="fa-${isFav ? 'solid' : 'regular'} fa-heart"></i></button>
          </div>
          <div class="text-sm text-muted flex flex-wrap gap-x-5 gap-y-1">
            <span><i class="fa-solid fa-truck-fast text-accent"></i> ${t('Бесплатная доставка от {sum}', { sum: HM.fmtPrice(rules.FREE_DELIVERY_FROM) })}</span>
            <span><i class="fa-solid fa-star text-gold"></i> ${t('+{p}% баллами', { p: rules.BONUS_EARN_PERCENT })}</span>
          </div>

          <div data-kit-set></div>

          <section class="panel p-4">
            <h2 class="font-extrabold mb-3">${t('Характеристики')}</h2>
            ${raw(specsHtml(p))}
            ${p.description ? raw(html`<p class="text-sm text-muted mt-4 leading-relaxed">${p.description}</p>`) : ''}
          </section>
        </div>
      </div>
      <section id="reviews" class="mt-12" data-reviews></section>
      <section class="mt-12" data-related></section>`;

    // ---------- Галерея ----------
    app.addEventListener('click', (e) => {
      const thumb = e.target.closest('[data-thumb]');
      if (!thumb) return;
      app.querySelector('[data-main-media]').innerHTML = HM.ui.productImage(p, Number(thumb.dataset.thumb));
      HM.qsa('[data-thumb]', app).forEach((b) => b.classList.toggle('border-accent', b === thumb));
      HM.qsa('[data-thumb]', app).forEach((b) => b.classList.toggle('border-line', b !== thumb));
    });

    // ---------- Размер ----------
    const addBtn = app.querySelector('[data-add-cart]');
    const outBox = app.querySelector('[data-out-box]');
    function selectedVariant() {
      return p.variants.find((v) => String(v.id) === String(state.variantId)) || null;
    }
    function refreshBuyState() {
      const v = selectedVariant();
      app.querySelector('[data-size-label]').textContent = v ? HM.label.size(v.size, p.category) : '';
      outBox.classList.toggle('hidden', !v || v.stock > 0);
      const unavailable = !p.variants.some((x) => x.stock > 0);
      addBtn.disabled = p.dropOnly && !product.isWinner(p) ? true : (v && v.stock <= 0) || unavailable;
      app.querySelector('[data-add-label]').textContent = unavailable ? t('Нет в наличии') : p.dropOnly && !product.isWinner(p) ? t('Только для победителей') : t('В корзину');
      // Цена с персонализацией
      const extra = state.personalize ? rules.PERSONALIZATION_PRICE : 0;
      app.querySelector('[data-price]').innerHTML = HM.ui.price(p.price + extra, p.oldPrice ? p.oldPrice + extra : null, true);
    }
    app.querySelector('[data-size-selector]').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-variant]');
      if (!btn) return;
      state.variantId = btn.dataset.variant;
      HM.qsa('[data-variant]', app).forEach((b) => {
        b.classList.toggle('selected', b === btn);
        b.setAttribute('aria-checked', String(b === btn));
      });
      refreshBuyState();
    });
    app.querySelector('[data-size-chart]').addEventListener('click', () => HM.sizes.openChart(p));
    app.querySelector('[data-stock-alert]').addEventListener('click', async (e) => {
      if (!HM.auth.require()) return;
      const v = selectedVariant();
      if (!v) return;
      await HM.ui.withLoading(e.currentTarget, async () => {
        try {
          await HM.api('/stock-alerts', { method: 'POST', body: { variantId: v.id } });
          HM.ui.success(t('Сообщим, когда размер {s} появится', { s: HM.label.size(v.size, p.category) }));
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    });

    // ---------- Количество ----------
    app.querySelectorAll('[data-qty]').forEach((b) =>
      b.addEventListener('click', () => {
        const v = selectedVariant();
        const max = Math.min(10, v ? Math.max(1, v.stock) : 10);
        state.quantity = Math.max(1, Math.min(max, state.quantity + Number(b.dataset.qty)));
        if (p.dropOnly) state.quantity = 1;
        app.querySelector('[data-qty-value]').textContent = state.quantity;
      })
    );

    // ---------- Персонализация ----------
    if (canPersonalize) {
      const box = app.querySelector('[data-personal-box]');
      const nameInput = app.querySelector('[data-pers-name]');
      const numInput = app.querySelector('[data-pers-number]');
      const preview = app.querySelector('[data-preview]');
      app.querySelector('[data-personalize]').addEventListener('change', (e) => {
        state.personalize = e.target.checked;
        box.classList.toggle('hidden', !state.personalize);
        if (state.personalize) nameInput.focus();
        refreshBuyState();
      });
      const update = () => {
        // Латиница в верхнем регистре; лишние символы отбрасываются сразу
        nameInput.value = nameInput.value.replace(/[^A-Za-z -]/g, '').toUpperCase();
        numInput.value = numInput.value.replace(/\D/g, '').slice(0, 2);
        state.name = nameInput.value.trim();
        state.number = numInput.value;
        preview.innerHTML = product.backPreviewSvg(p, state.name, state.number);
      };
      nameInput.addEventListener('input', update);
      numInput.addEventListener('input', update);
    }

    // ---------- В корзину ----------
    addBtn.addEventListener('click', async () => {
      if (!HM.auth.require()) return;
      const v = selectedVariant();
      if (!v) {
        HM.ui.warning(t('Выберите размер'));
        app.querySelector('[data-size-selector]').scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      let personalization = null;
      if (state.personalize) {
        const errors = product.validatePersonalization(state.name, state.number);
        app.querySelector('[data-err-name]').textContent = errors.name || '';
        app.querySelector('[data-err-name]').classList.toggle('hidden', !errors.name);
        app.querySelector('[data-err-number]').textContent = errors.number || '';
        app.querySelector('[data-err-number]').classList.toggle('hidden', !errors.number);
        if (errors.name || errors.number) return;
        // Предупреждение: персонализированный товар не возвращается
        const ok = await HM.ui.confirm({
          title: t('Товар с персонализацией'),
          text: t('Джерси с именем «{name}» и номером {number} изготавливается под вас, поэтому вернуть его будет нельзя. Добавить в корзину?', { name: state.name, number: state.number }),
          okText: t('Добавить'),
        });
        if (!ok) return;
        personalization = { name: state.name, number: Number(state.number) };
      }
      await HM.ui.withLoading(addBtn, async () => {
        try {
          await HM.cart.add({ variantId: v.id, quantity: state.quantity, personalization });
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    });

    refreshBuyState();

    // ---------- «Собери комплект» ----------
    if (p.kitSet && p.kitSet.length) {
      const pct = rules.KIT_DISCOUNT_PERCENT;
      app.querySelector('[data-kit-set]').innerHTML = html`<section class="panel p-4" style="border-color:var(--hm-ok)">
        <h2 class="font-extrabold flex items-center gap-2"><i class="fa-solid fa-layer-group text-ok"></i>${t('Собери комплект')}
          <span class="chip chip-ok">−${pct}%</span></h2>
        <p class="text-sm text-muted mt-1 mb-3">${t('Шорты той же команды и комплекта со скидкой {p}% при покупке вместе с этим джерси.', { p: pct })}</p>
        <div class="space-y-2">${p.kitSet.map((s) =>
          raw(html`<a href="#/product/${s.id}" class="flex items-center gap-3 panel-2 p-2 hover:border-accent">
            <div class="w-16 h-16 rounded-lg overflow-hidden bg-panel shrink-0 flex items-center justify-center [&>svg]:w-14 [&>svg]:h-14">${raw(HM.ui.productImage(s))}</div>
            <div class="flex-1 min-w-0"><div class="font-semibold truncate">${s.title}</div>
            <div class="text-sm"><span class="font-bold text-ok">${HM.fmtPrice(Math.round((s.price * (100 - pct)) / 100))}</span>
              <span class="price-old">${HM.fmtPrice(s.price)}</span> <span class="text-muted">${t('в комплекте')}</span></div></div>
            <i class="fa-solid fa-chevron-right text-muted"></i></a>`))}</div></section>`;
    }

    // ---------- Отзывы и похожие ----------
    if (HM.reviews && HM.reviews.mount) HM.reviews.mount(app.querySelector('[data-reviews]'), p);
    if (p.related.length) {
      app.querySelector('[data-related]').innerHTML = html`<h2 class="section-title mb-4">${t('Похожие товары')}</h2>
        <div class="scroll-x">${raw(p.related.map((r) => `<div class="w-[46%] sm:w-[31%] lg:w-[23.5%]">${HM.ui.productCard(r)}</div>`).join(''))}</div>`;
    }
    const scrollLink = app.querySelector('[data-scroll-reviews]');
    if (scrollLink) {
      scrollLink.addEventListener('click', (e) => {
        e.preventDefault();
        app.querySelector('#reviews').scrollIntoView({ behavior: 'smooth' });
      });
    }
  }

  // Может ли пользователь купить товар релиза (выиграл розыгрыш) — заполняется в drops.js
  product.isWinner = (p) => !!(HM.drops && HM.drops.isWinnerFor && HM.drops.isWinnerFor(p.id));

  HM.router.add('/product/:id', renderProduct);
})();
