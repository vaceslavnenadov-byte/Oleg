// resale.js — перепродажа: витрина, объявление с историей цен, подача объявления, покупка, мои объявления
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const resale = (HM.resale = {});
  const SAFE_IMG = /^\/uploads\/resale\/[a-f0-9]{32}\.(jpg|png|webp)$/;

  const CONDITION_CHIP = { new_tags: 'chip-ok', new_no_tags: 'chip-ok', like_new: 'chip-info', used: 'chip-muted', game_worn: 'chip-drop' };
  const conditionChip = (c) => html`<span class="chip ${CONDITION_CHIP[c] || 'chip-muted'}">${HM.label.condition(c)}</span>`;
  const verifiedChip = () => html`<span class="chip chip-ok"><i class="fa-solid fa-shield-halved"></i> ${t('Подлинность подтверждена')}</span>`;

  function image(l, i = 0) {
    const src = l.images && l.images[i];
    return src && SAFE_IMG.test(src) ? html`<img src="${src}" alt="${l.title}" loading="lazy">` : HM.ui.productArt(l);
  }

  // Карточка объявления (витрина и главная)
  resale.cardHtml = (l) => html`<article class="product-card">
      <a href="#/resale/${l.id}" class="product-media" aria-label="${l.title}">${raw(image(l))}</a>
      <div class="absolute top-2 left-2 flex flex-col gap-1 items-start">
        ${l.verified ? raw(html`<span class="chip chip-ok bg-bg/80" title="${t('Подлинность подтверждена')}"><i class="fa-solid fa-shield-halved"></i> ${t('Проверено')}</span>`) : ''}
        ${l.condition === 'game_worn' ? raw(html`<span class="chip chip-drop bg-bg/80">Game-worn</span>`) : ''}
      </div>
      <div class="p-3 flex flex-col gap-1.5 flex-1">
        <div class="text-xs text-muted truncate">${l.team ? `${l.team.city} ${l.team.name}` : HM.label.category(l.category)}${l.player ? ` · ${l.player.name}` : ''}</div>
        <a href="#/resale/${l.id}" class="font-semibold leading-snug line-clamp-2 hover:text-accent">${l.title}</a>
        <div class="flex flex-wrap gap-1">${raw(conditionChip(l.condition))}<span class="size-mini">${HM.label.size(l.size, l.category)}</span></div>
        <div class="mt-auto pt-1 font-extrabold text-lg">${HM.fmtPrice(l.price)}</div>
        <div class="text-xs text-muted">${t('Продавец')}: ${l.seller}</div>
      </div>
    </article>`;

  // ======================================================================
  // Витрина
  // ======================================================================
  async function renderShowcase(app, params, query, id) {
    const meta = HM.state.meta;
    const state = { ...query };
    app.innerHTML = html`<section class="hero court-bg p-6 sm:p-8 mb-6">
        <div class="relative flex flex-wrap items-center gap-6 justify-between">
          <div class="max-w-xl">
            <span class="chip chip-ok"><i class="fa-solid fa-shield-halved"></i> ${t('Проверка подлинности')}</span>
            <h1 class="h-display text-3xl sm:text-4xl mt-3">${t('Перепродажа')}</h1>
            <p class="text-muted mt-2">${t('Редкие и коллекционные вещи от пользователей. Каждое объявление перед публикацией проверяет администратор: бирки, швы, номера, этикетки.')}</p>
          </div>
          <div class="flex flex-col gap-2">
            <button class="btn btn-primary" data-sell><i class="fa-solid fa-tag"></i> ${t('Продать вещь')}</button>
            <span class="text-xs text-muted text-center">${t('Комиссия площадки {p}%', { p: meta.rules.RESALE_FEE_PERCENT })}</span>
          </div>
        </div>
      </section>
      <form class="panel p-3 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2 mb-5" data-filters>
        <input class="input col-span-2 lg:col-span-1" name="q" placeholder="${t('Поиск')}" maxlength="80" value="${state.q || ''}">
        <select class="select" name="category"><option value="">${t('Все категории')}</option>${Object.entries(meta.categories).map(([k, c]) =>
          raw(html`<option value="${k}" ${state.category === k ? 'selected' : ''}>${t(c.label)}</option>`))}</select>
        <select class="select" name="team"><option value="">${t('Все команды')}</option>${HM.state.teams.map((tm) =>
          raw(html`<option value="${tm.slug}" ${state.team === tm.slug ? 'selected' : ''}>${tm.city} ${tm.name}</option>`))}</select>
        <select class="select" name="condition"><option value="">${t('Любое состояние')}</option>${Object.keys(meta.conditions).map((k) =>
          raw(html`<option value="${k}" ${state.condition === k ? 'selected' : ''}>${HM.label.condition(k)}</option>`))}</select>
        <select class="select" name="size"><option value="">${t('Любой размер')}</option>${[...meta.sizes.apparel, ...meta.sizes.authentic, meta.sizes.oneSize, ...meta.sizes.shoesUS].map((s) =>
          raw(html`<option value="${s}" ${state.size === s ? 'selected' : ''}>${HM.label.size(s)}</option>`))}</select>
        <div class="flex gap-1"><input class="input" name="priceMin" type="number" min="0" placeholder="${t('от')}" value="${state.priceMin || ''}"><input class="input" name="priceMax" type="number" min="0" placeholder="${t('до')}" value="${state.priceMax || ''}"></div>
        <select class="select" name="sort">
          <option value="new">${t('Сначала новые')}</option>
          <option value="price_asc" ${state.sort === 'price_asc' ? 'selected' : ''}>${t('Сначала дешевле')}</option>
          <option value="price_desc" ${state.sort === 'price_desc' ? 'selected' : ''}>${t('Сначала дороже')}</option>
        </select>
      </form>
      <div data-results></div>`;

    const form = app.querySelector('[data-filters]');
    const results = app.querySelector('[data-results]');

    async function load() {
      results.innerHTML = `<div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">${HM.ui.skeletonCards(8)}</div>`;
      try {
        const data = await HM.api('/resale' + HM.toQuery(state));
        if (!HM.router.isActive(id)) return;
        results.innerHTML = data.items.length
          ? html`<div class="text-sm text-muted mb-3">${t('Найдено')}: ${data.total}</div>
              <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">${raw(data.items.map(resale.cardHtml).join(''))}</div>
              ${raw(HM.ui.pagination(data.page, data.pages))}`
          : HM.ui.empty('fa-arrows-rotate', t('Объявлений не найдено'), t('Измените фильтры или выставьте свою вещь первым.'));
      } catch (err) {
        results.innerHTML = HM.ui.errorState(err);
      }
    }
    const apply = () => {
      for (const k of Object.keys(state)) delete state[k];
      for (const [k, val] of new FormData(form)) if (String(val).trim() && !(k === 'sort' && val === 'new')) state[k] = String(val).trim();
      HM.router.replaceQuery(state);
      load();
    };
    form.addEventListener('change', apply);
    form.addEventListener('input', HM.debounce((e) => {
      if (['q', 'priceMin', 'priceMax'].includes(e.target.name)) apply();
    }, 500));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      apply();
    });
    results.addEventListener('click', (e) => {
      const p = e.target.closest('[data-page]');
      if (p && !p.disabled) {
        state.page = p.dataset.page;
        HM.router.replaceQuery(state);
        load();
      }
    });
    app.querySelector('[data-sell]').addEventListener('click', () => {
      if (HM.auth.require()) resale.openSellForm();
    });
    load();
  }

  // ======================================================================
  // Объявление
  // ======================================================================
  async function renderListing(app, { id: listingId }, query, id) {
    app.innerHTML = `<div class="grid md:grid-cols-2 gap-8">${HM.ui.skeletonBlock(480)}<div>${HM.ui.skeletonLines(8)}</div></div>`;
    const { listing: l } = await HM.api('/resale/' + encodeURIComponent(listingId));
    if (!HM.router.isActive(id)) return;
    const meta = HM.state.meta;
    const statusNote = {
      moderation: [t('На проверке подлинности'), 'chip-info'],
      sold: [t('Продано'), 'chip-muted'],
      cancelled: [l.authStatus === 'rejected' ? t('Отклонено') : t('Снято с продажи'), 'chip-err'],
    }[l.status];
    const total = l.price + l.deliveryCost;
    app.innerHTML = html`<nav class="text-sm text-muted mb-4"><a href="#/resale" class="link"><i class="fa-solid fa-arrow-left"></i> ${t('Перепродажа')}</a></nav>
      <div class="grid md:grid-cols-2 gap-8 items-start">
        <div>
          <div class="product-media rounded-2xl border border-line" data-main>${raw(image(l))}</div>
          <div class="flex gap-2 mt-3 overflow-x-auto">${l.images.filter((src) => SAFE_IMG.test(src)).map((src, i) =>
            raw(html`<button class="w-16 h-16 rounded-lg overflow-hidden border ${i === 0 ? 'border-accent' : 'border-line'} shrink-0" data-thumb="${i}"><img src="${src}" alt="" class="w-full h-full object-cover"></button>`))}</div>
        </div>
        <div class="space-y-4">
          <div class="flex flex-wrap gap-2">${l.verified ? raw(verifiedChip()) : ''}${statusNote ? raw(html`<span class="chip ${statusNote[1]}">${statusNote[0]}</span>`) : ''}</div>
          <h1 class="text-2xl sm:text-3xl font-extrabold leading-tight">${l.title}</h1>
          <div class="flex flex-wrap gap-x-3 gap-y-1 text-sm">
            ${l.team ? raw(html`<a href="#/team/${l.team.slug}" class="link font-semibold">${l.team.city} ${l.team.name}</a>`) : ''}
            ${l.player ? raw(html`<a href="#/player/${l.player.slug}" class="link font-semibold">${l.player.name} #${l.player.number}</a>`) : ''}
            ${l.productId ? raw(html`<a href="#/product/${l.productId}" class="link"><i class="fa-solid fa-store"></i> ${t('Модель в магазине')}</a>`) : ''}
          </div>
          <div class="flex flex-wrap gap-2">${raw(conditionChip(l.condition))}<span class="chip chip-muted">${t('Размер')} ${HM.label.size(l.size, l.category)}</span><span class="chip chip-muted">${HM.label.category(l.category)}</span></div>
          <div class="text-3xl font-black">${HM.fmtPrice(l.price)}</div>
          <div class="text-sm text-muted">${t('Доставка')}: ${l.deliveryCost ? HM.fmtPrice(l.deliveryCost) : t('бесплатно')} · ${t('Продавец')}: ${l.seller}</div>
          ${l.condition === 'game_worn' && l.gameWornProof ? raw(html`<div class="panel-2 p-3 text-sm"><div class="font-bold mb-1"><i class="fa-solid fa-medal text-gold"></i> ${t('Подтверждение игрового происхождения')}</div><p class="whitespace-pre-line">${l.gameWornProof}</p></div>`) : ''}
          ${l.description ? raw(html`<p class="text-sm leading-relaxed whitespace-pre-line">${l.description}</p>`) : ''}
          ${l.isMine && l.authStatus ? raw(html`<div class="panel-2 p-3 text-sm space-y-1">
            <div>${t('Комиссия')} ${meta.rules.RESALE_FEE_PERCENT}%: <b>${HM.fmtPrice(l.fee)}</b> · ${t('Вы получите')}: <b class="text-ok">${HM.fmtPrice(l.payout)}</b></div>
            ${l.authComment ? raw(html`<div class="text-err">${t('Комментарий проверки')}: ${l.authComment}</div>`) : ''}</div>`) : ''}
          ${l.status === 'active' && !l.isMine ? raw(html`<button class="btn btn-primary btn-block text-base" data-buy><i class="fa-solid fa-lock"></i> ${t('Купить за')} ${HM.fmtPrice(total)}</button>
            <p class="text-xs text-muted">${t('Деньги продавцу поступят только после того, как вы получите товар. Вещи с перепродажи возврату не подлежат; отменить заказ можно до отправки.')}</p>`) : ''}
          ${l.isMine && ['moderation', 'active'].includes(l.status) ? raw(html`<button class="btn btn-secondary" data-cancel-listing>${t('Снять с продажи')}</button>`) : ''}
          <section class="panel p-4">
            <h2 class="font-extrabold mb-1">${t('История цен по модели')}</h2>
            <p class="text-xs text-muted mb-3">${l.priceHistory.retail ? t('Цена в магазине') + ': ' + HM.fmtPrice(l.priceHistory.retail) + ' · ' : ''}${t('Продаж на перепродаже')}: ${l.priceHistory.points.length}</p>
            <div class="h-48"><canvas data-chart></canvas></div>
          </section>
        </div>
      </div>`;

    app.addEventListener('click', (e) => {
      const th = e.target.closest('[data-thumb]');
      if (!th) return;
      app.querySelector('[data-main]').innerHTML = image(l, Number(th.dataset.thumb));
      HM.qsa('[data-thumb]', app).forEach((b) => {
        b.classList.toggle('border-accent', b === th);
        b.classList.toggle('border-line', b !== th);
      });
    });
    drawHistory(app.querySelector('[data-chart]'), l);

    const buyBtn = app.querySelector('[data-buy]');
    if (buyBtn) buyBtn.addEventListener('click', () => HM.auth.require() && openBuy(l));
    const cancelBtn = app.querySelector('[data-cancel-listing]');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', async () => {
        if (!(await HM.ui.confirm({ title: t('Снять объявление?'), text: t('Объявление исчезнет с витрины.'), okText: t('Снять'), danger: true }))) return;
        try {
          await HM.api(`/resale/${l.id}/cancel`, { method: 'POST' });
          HM.ui.success(t('Объявление снято'));
          HM.router.resolve();
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    }
  }

  // График истории цен (Chart.js)
  function drawHistory(canvas, l) {
    const points = l.priceHistory.points;
    if (!window.Chart || (!points.length && !l.priceHistory.retail)) {
      canvas.parentElement.innerHTML = html`<div class="h-full flex items-center justify-center text-sm text-muted">${t('Продаж этой модели пока не было')}</div>`;
      return;
    }
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue('--hm-accent').trim();
    const muted = css.getPropertyValue('--hm-muted').trim();
    const line = css.getPropertyValue('--hm-line').trim();
    const labels = points.map((p) => new Date(p.at).toLocaleDateString(HM.i18n.lang === 'en' ? 'en-US' : 'ru-RU'));
    const datasets = [{ label: t('Цена продажи'), data: points.map((p) => p.price), borderColor: accent, backgroundColor: accent, tension: 0.3, pointRadius: 4 }];
    if (l.priceHistory.retail) {
      datasets.push({ label: t('Цена в магазине'), data: labels.map(() => l.priceHistory.retail), borderColor: muted, borderDash: [6, 4], pointRadius: 0 });
    }
    // eslint-disable-next-line no-new
    new window.Chart(canvas, {
      type: 'line',
      data: { labels: labels.length ? labels : [t('сейчас')], datasets: labels.length ? datasets : datasets.slice(1).map((d) => ({ ...d, data: [l.priceHistory.retail] })) },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: muted, boxWidth: 12 } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${HM.fmtPrice(c.parsed.y)}` } } },
        scales: {
          x: { ticks: { color: muted }, grid: { color: line } },
          y: { ticks: { color: muted, callback: (v) => HM.fmtNumber(v) }, grid: { color: line } },
        },
      },
    });
  }

  // Окно покупки: адрес и подтверждение
  function openBuy(l) {
    const a = HM.state.user.lastAddress || {};
    const total = l.price + l.deliveryCost;
    const m = HM.ui.modal({
      title: t('Покупка на перепродаже'),
      size: 'md',
      body: html`<form class="space-y-3" data-buy-form novalidate>
        <div class="panel-2 p-3 text-sm flex justify-between"><span class="truncate mr-2">${l.title}</span><b>${HM.fmtPrice(l.price)}</b></div>
        <div class="grid sm:grid-cols-2 gap-3">
          <input class="input" name="recipient" placeholder="${t('Получатель')}" maxlength="80" value="${a.recipient || HM.state.user.name || ''}">
          <input class="input" name="phone" placeholder="${t('Телефон')}" maxlength="20" value="${a.phone || ''}">
          <input class="input" name="city" placeholder="${t('Город')}" maxlength="60" value="${a.city || ''}">
          <input class="input" name="zip" placeholder="${t('Индекс')}" maxlength="6" inputmode="numeric" value="${a.zip || ''}">
          <input class="input sm:col-span-2" name="street" placeholder="${t('Улица, дом, квартира')}" maxlength="120" value="${a.street || ''}">
        </div>
        <div class="text-sm space-y-1">
          <div class="flex justify-between"><span>${t('Доставка')}</span><span>${l.deliveryCost ? HM.fmtPrice(l.deliveryCost) : t('бесплатно')}</span></div>
          <div class="flex justify-between font-bold text-lg"><span>${t('Итого')}</span><span>${HM.fmtPrice(total)}</span></div>
          <div class="text-muted">${t('Баланс')}: ${HM.fmtPrice(HM.state.user.balance)}</div>
        </div>
        <button class="btn btn-primary btn-block">${t('Оплатить с баланса')}</button>
      </form>`,
    });
    const form = m.root.querySelector('[data-buy-form]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const address = Object.fromEntries([...new FormData(form)].map(([k, val]) => [k, String(val).trim()]));
      await HM.ui.withLoading(e.submitter, async () => {
        try {
          const res = await HM.api(`/resale/${l.id}/buy`, { method: 'POST', body: { address } });
          m.close();
          HM.ui.success(t('Заказ {n} оплачен. Продавец получит деньги после того, как вы получите товар', { n: res.order.number }));
          await HM.auth.refresh();
          HM.router.go('/orders', { created: res.order.id });
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    });
  }

  // ======================================================================
  // Подача объявления
  // ======================================================================
  resale.openSellForm = () => {
    const meta = HM.state.meta;
    const rules = meta.rules;
    const sizes = [...meta.sizes.apparel, ...meta.sizes.authentic, meta.sizes.oneSize, ...meta.sizes.shoesUS];
    const m = HM.ui.modal({
      title: t('Продать вещь'),
      size: 'lg',
      body: html`<form class="space-y-4" data-sell-form novalidate>
        <div class="panel-2 p-3 text-sm">
          <div class="font-bold mb-1"><i class="fa-solid fa-camera text-accent"></i> ${t('Что сфотографировать для проверки подлинности ({min}–{max} фото)', { min: rules.RESALE_MIN_IMAGES, max: rules.RESALE_MAX_IMAGES })}</div>
          <ul class="list-disc pl-5 text-muted grid sm:grid-cols-2 gap-x-4">
            <li>${t('вещь целиком спереди и сзади')}</li><li>${t('бирки и ярлыки')}</li>
            <li>${t('швы и нашивки крупным планом')}</li><li>${t('номер и имя на спине')}</li>
            <li>${t('этикетку с составом внутри')}</li><li>${t('для game-worn — сертификат')}</li>
          </ul>
        </div>
        <div><label class="label">${t('Фото')}</label>
          <input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple class="text-sm">
          <div class="flex gap-2 mt-2 flex-wrap" data-previews></div></div>
        <div><label class="label" for="sl-product">${t('Модель из каталога (необязательно)')}</label>
          <div class="relative"><input id="sl-product" class="input" placeholder="${t('Начните вводить название…')}" autocomplete="off" data-product-search>
            <div class="suggest hidden" data-product-suggest></div></div>
          <input type="hidden" name="productId"><div class="text-xs text-muted mt-1" data-product-note>${t('Если вещь есть в каталоге — категория, команда и игрок подставятся сами, а покупатели увидят историю цен.')}</div></div>
        <div><label class="label" for="sl-title">${t('Название')}</label><input id="sl-title" name="title" class="input" maxlength="140" required></div>
        <div class="grid sm:grid-cols-3 gap-3" data-manual>
          <div><label class="label">${t('Категория')}</label><select name="category" class="select">${Object.entries(meta.categories).map(([k, c]) => raw(html`<option value="${k}">${t(c.label)}</option>`))}</select></div>
          <div><label class="label">${t('Команда')}</label><select name="teamId" class="select"><option value="">—</option>${HM.state.teams.map((tm) => raw(html`<option value="${tm.id}">${tm.city} ${tm.name}</option>`))}</select></div>
          <div><label class="label">${t('Игрок')}</label><select name="playerId" class="select"><option value="">—</option></select></div>
        </div>
        <div class="grid sm:grid-cols-3 gap-3">
          <div><label class="label">${t('Размер')}</label><select name="size" class="select">${sizes.map((s) => raw(html`<option value="${s}">${HM.label.size(s)}</option>`))}</select></div>
          <div><label class="label">${t('Состояние')}</label><select name="condition" class="select">${Object.keys(meta.conditions).map((k) => raw(html`<option value="${k}">${HM.label.condition(k)}</option>`))}</select></div>
          <div><label class="label">${t('Цена, ₽')}</label><input name="price" type="number" min="100" max="10000000" step="1" class="input" required inputmode="numeric"></div>
        </div>
        <div class="hidden" data-proof><label class="label">${t('Подтверждение game-worn: матч, дата, сертификат, источник')}</label>
          <textarea name="gameWornProof" class="textarea" maxlength="1000"></textarea></div>
        <div><label class="label">${t('Описание')}</label><textarea name="description" class="textarea" maxlength="2000" placeholder="${t('Дефекты, история вещи, комплектация')}"></textarea></div>
        <div class="panel-2 p-3 text-sm" data-payout>${t('Укажите цену, чтобы увидеть сумму к получению')}</div>
        <button class="btn btn-primary btn-block">${t('Отправить на проверку')}</button>
      </form>`,
    });
    const form = m.root.querySelector('[data-sell-form]');
    const files = form.querySelector('[type=file]');
    files.addEventListener('change', () => {
      const box = form.querySelector('[data-previews]');
      box.innerHTML = '';
      for (const f of Array.from(files.files).slice(0, rules.RESALE_MAX_IMAGES)) {
        const img = document.createElement('img');
        img.className = 'w-16 h-16 object-cover rounded-lg border border-line';
        img.src = URL.createObjectURL(f);
        box.appendChild(img);
      }
    });
    form.condition.addEventListener('change', () => form.querySelector('[data-proof]').classList.toggle('hidden', form.condition.value !== 'game_worn'));
    form.price.addEventListener('input', () => {
      const price = Number(form.price.value);
      const fee = Math.round((price * rules.RESALE_FEE_PERCENT) / 100);
      form.querySelector('[data-payout]').innerHTML = price >= 100
        ? html`${t('Комиссия')} ${rules.RESALE_FEE_PERCENT}%: <b>${HM.fmtPrice(fee)}</b> · ${t('Вы получите после доставки покупателю')}: <b class="text-ok">${HM.fmtPrice(price - fee)}</b>`
        : t('Минимальная цена — 100 ₽');
    });
    form.teamId.addEventListener('change', async () => {
      const team = HM.state.teams.find((tm) => String(tm.id) === form.teamId.value);
      form.playerId.innerHTML = '<option value="">—</option>';
      if (!team) return;
      const { players } = await HM.api('/players' + HM.toQuery({ team: team.slug }));
      form.playerId.innerHTML += players.map((p) => html`<option value="${p.id}">${p.name} #${p.number}</option>`).join('');
    });
    // Поиск модели в каталоге
    const search = form.querySelector('[data-product-search]');
    const suggest = form.querySelector('[data-product-suggest]');
    search.addEventListener('input', HM.debounce(async () => {
      const q = search.value.trim();
      form.productId.value = '';
      form.querySelector('[data-manual]').classList.remove('opacity-50', 'pointer-events-none');
      if (q.length < 2) return suggest.classList.add('hidden');
      try {
        const data = await HM.api('/products' + HM.toQuery({ q, limit: 8 }));
        suggest.innerHTML = data.items.length
          ? data.items.map((p) => html`<button type="button" class="dropdown-item" data-pick="${p.id}" data-title="${p.title}">${p.title}</button>`).join('')
          : html`<div class="px-3 py-2 text-sm text-muted">${t('Ничего не найдено — заполните поля вручную')}</div>`;
        suggest.classList.remove('hidden');
      } catch {
        suggest.classList.add('hidden');
      }
    }, 300));
    suggest.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (!b) return;
      form.productId.value = b.dataset.pick;
      search.value = b.dataset.title;
      if (!form.title.value) form.title.value = b.dataset.title;
      suggest.classList.add('hidden');
      form.querySelector('[data-manual]').classList.add('opacity-50', 'pointer-events-none');
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const count = files.files.length;
      if (count < rules.RESALE_MIN_IMAGES || count > rules.RESALE_MAX_IMAGES) {
        return HM.ui.warning(t('Нужно от {min} до {max} фото', { min: rules.RESALE_MIN_IMAGES, max: rules.RESALE_MAX_IMAGES }));
      }
      if (Array.from(files.files).some((f) => f.size > rules.UPLOAD_MAX_BYTES)) return HM.ui.warning(t('Каждое фото — не больше 10 МБ'));
      if (form.title.value.trim().length < 5) return HM.ui.warning(t('Название — не короче 5 символов'));
      if (!(Number(form.price.value) >= 100)) return HM.ui.warning(t('Минимальная цена — 100 ₽'));
      const fd = new FormData();
      for (const k of ['title', 'size', 'condition', 'price', 'description', 'gameWornProof', 'productId']) {
        const val = form[k].value.trim();
        if (val) fd.append(k, val);
      }
      if (!form.productId.value) {
        fd.append('category', form.category.value);
        if (form.teamId.value) fd.append('teamId', form.teamId.value);
        if (form.playerId.value) fd.append('playerId', form.playerId.value);
      }
      for (const f of files.files) fd.append('images', f);
      await HM.ui.withLoading(e.submitter, async () => {
        try {
          await HM.api('/resale', { method: 'POST', form: fd });
          m.close();
          HM.ui.success(t('Объявление отправлено на проверку подлинности. Мы сообщим о результате'));
          HM.router.go('/profile', { tab: 'resale' });
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    });
  };

  // ======================================================================
  // Вкладка кабинета «Мои объявления»
  // ======================================================================
  const STATUS = () => ({
    moderation: [t('На проверке'), 'chip-info'],
    active: [t('В продаже'), 'chip-ok'],
    sold: [t('Продано'), 'chip-accent'],
    cancelled: [t('Снято'), 'chip-muted'],
  });
  HM.profile.addTab({
    key: 'resale',
    order: 40,
    icon: 'fa-arrows-rotate',
    label: () => t('Мои объявления'),
    async render(box) {
      box.innerHTML = HM.ui.skeletonLines(5);
      const { items } = await HM.api('/resale/mine');
      box.innerHTML = html`<div class="flex justify-end mb-4"><button class="btn btn-primary btn-sm" data-sell><i class="fa-solid fa-tag"></i> ${t('Продать вещь')}</button></div>
        ${items.length ? raw(items.map((l) => {
          const st = l.authStatus === 'rejected' ? [t('Отклонено'), 'chip-err'] : STATUS()[l.status];
          return html`<div class="panel-2 p-3 mb-2 flex gap-3 items-center">
            <a href="#/resale/${l.id}" class="w-16 h-16 rounded-lg overflow-hidden bg-panel shrink-0 flex items-center justify-center [&>svg]:w-12">${raw(image(l))}</a>
            <div class="flex-1 min-w-0">
              <a href="#/resale/${l.id}" class="font-semibold hover:text-accent line-clamp-1">${l.title}</a>
              <div class="text-xs text-muted">${HM.fmtPrice(l.price)} · ${t('к получению')} ${HM.fmtPrice(l.payout)} · ${HM.fmtDate(l.createdAt)}</div>
              ${l.authComment ? raw(html`<div class="text-xs ${l.authStatus === 'rejected' ? 'text-err' : 'text-muted'}">${l.authComment}</div>`) : ''}
            </div>
            <span class="chip ${st[1]}">${st[0]}</span>
          </div>`;
        }).join('')) : raw(HM.ui.empty('fa-tag', t('Объявлений пока нет'), t('Продайте джерси или кроссовки, которые больше не носите.')))}`;
      box.querySelector('[data-sell]').addEventListener('click', resale.openSellForm);
    },
  });

  HM.router.add('/resale', renderShowcase);
  HM.router.add('/resale/:id', renderListing);
})();
