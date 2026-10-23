// drops.js — релизы: анонсы с обратным отсчётом, запись на розыгрыш, результаты, мои заявки
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const drops = (HM.drops = {});
  let wins = new Map(); // productId → variantId выигранного размера

  const PHASES = () => ({
    upcoming: { label: t('Скоро'), chip: 'chip-info', target: 'startsAt', until: t('До начала приёма заявок') },
    open: { label: t('Приём заявок'), chip: 'chip-drop', target: 'endsAt', until: t('До конца приёма заявок') },
    closed: { label: t('Ждём розыгрыша'), chip: 'chip-accent', target: 'drawAt', until: t('До розыгрыша') },
    drawn: { label: t('Разыграно'), chip: 'chip-muted', target: null, until: '' },
  });

  drops.isWinnerFor = (productId) => wins.has(String(productId));
  drops.winVariantFor = (productId) => wins.get(String(productId)) || null;

  async function loadWins() {
    wins = new Map();
    if (!HM.isLoggedIn()) return;
    try {
      const { items } = await HM.api('/drops/mine');
      for (const d of items) if (d.myResult === 'won' && d.product) wins.set(String(d.product.id), d.myWinVariantId);
    } catch {
      /* не критично */
    }
  }
  HM.on('auth:changed', loadWins);

  function resultHtml(d) {
    if (!d.myEntry) return '';
    const map = {
      won: html`<div class="panel-2 p-3 text-sm" style="border-color:var(--hm-gold)"><i class="fa-solid fa-trophy text-gold"></i>
        <b>${t('Вы выиграли!')}</b> ${t('Размер')} ${d.myEntry.size}. ${t('Купить по обычной цене до')} ${HM.fmtDate(d.buyUntil, true)}.
        <a href="#/product/${d.product.id}" class="btn btn-primary btn-sm mt-2 w-full">${t('Купить')}</a></div>`,
      purchased: html`<div class="panel-2 p-3 text-sm text-ok"><i class="fa-solid fa-circle-check"></i> ${t('Вы выиграли и купили этот релиз')}</div>`,
      expired: html`<div class="panel-2 p-3 text-sm text-muted"><i class="fa-regular fa-clock"></i> ${t('Вы выиграли, но время на покупку истекло')}</div>`,
      refunded: html`<div class="panel-2 p-3 text-sm text-muted">${t('Заказ по розыгрышу был отменён')}</div>`,
      lost: html`<div class="panel-2 p-3 text-sm text-muted"><i class="fa-regular fa-face-meh"></i> ${t('В этот раз не повезло')}</div>`,
    };
    if (d.myResult) return map[d.myResult] || '';
    return html`<div class="panel-2 p-3 text-sm text-ok"><i class="fa-solid fa-ticket"></i> ${t('Вы участвуете, размер')} <b>${d.myEntry.size}</b></div>`;
  }

  // Карточка релиза (страница релизов и главная)
  drops.cardHtml = (d, { full = false } = {}) => {
    const ph = PHASES()[d.phase];
    const p = d.product;
    const target = ph.target ? d[ph.target] : null;
    return html`<article class="panel overflow-hidden grid sm:grid-cols-[200px_1fr]" data-drop="${d.id}">
      <a href="#/product/${p ? p.id : ''}" class="product-media !aspect-square sm:!aspect-auto">${raw(p ? HM.ui.productImage(p) : '')}</a>
      <div class="p-4 flex flex-col gap-2">
        <div class="flex flex-wrap gap-2 items-center"><span class="chip ${ph.chip}">${ph.label}</span>
          <span class="chip chip-drop">${t('Релиз')}</span>
          <span class="text-xs text-muted">${d.winnersCount} ${HM.plural(d.winnersCount, [t('победитель'), t('победителя'), t('победителей')])} · ${d.entriesCount} ${HM.plural(d.entriesCount, [t('заявка'), t('заявки'), t('заявок')])}</span></div>
        <h3 class="font-extrabold text-lg leading-snug">${d.title || (p && p.title)}</h3>
        ${p ? raw(html`<div class="text-sm text-muted">${p.title} · <b class="text-ink">${HM.fmtPrice(p.price)}</b></div>`) : ''}
        ${target ? raw(html`<div><div class="text-xs text-muted">${ph.until}</div>
          <div class="countdown text-2xl text-gold" data-countdown="${target}" data-reload="drops">${HM.ui.countdownText(target) || ''}</div></div>`) : raw(html`<div class="text-xs text-muted">${t('Розыгрыш проведён')} ${HM.fmtDate(d.drawAt, true)}</div>`)}
        ${full && d.description ? raw(html`<p class="text-sm text-muted">${d.description}</p>`) : ''}
        <div class="mt-auto pt-2" data-drop-action>${raw(full ? actionHtml(d) : html`<a href="#/drops" class="btn btn-secondary btn-sm">${d.phase === 'open' ? t('Участвовать') : t('Подробнее')}</a>`)}</div>
      </div>
    </article>`;
  };

  function actionHtml(d) {
    if (d.myEntry || d.phase === 'drawn') return resultHtml(d) || html`<div class="text-sm text-muted">${t('Вы не участвовали')}</div>`;
    if (d.phase === 'upcoming') return html`<div class="text-sm text-muted"><i class="fa-regular fa-bell"></i> ${t('Приём заявок начнётся')} ${HM.fmtDate(d.startsAt, true)}</div>`;
    if (d.phase === 'closed') return html`<div class="text-sm text-muted">${t('Приём заявок завершён')}</div>`;
    const saved = HM.state.user && HM.state.user.savedSizes ? HM.state.user.savedSizes.shoesUS || HM.state.user.savedSizes.apparel : '';
    return html`<div class="space-y-2">
      <div class="text-xs text-muted">${t('Выберите размер заранее — победитель покупает именно его')}</div>
      <div class="flex flex-wrap gap-1.5" data-drop-sizes>${d.sizes.map((s) =>
        raw(html`<button type="button" class="size-btn !h-9 !min-w-[44px] text-sm ${s.size === saved ? 'selected' : ''}" data-variant="${s.variantId}">${HM.label.size(s.size, d.product && d.product.category)}</button>`))}</div>
      <button class="btn btn-primary w-full" data-enter><i class="fa-solid fa-ticket"></i> ${t('Участвовать в розыгрыше')}</button>
      <p class="text-xs text-muted">${t('Розыгрыш даёт право купить по обычной цене в течение 24 часов, а не бесплатный товар. Одна заявка на человека.')}</p>
    </div>`;
  }

  async function renderDrops(app, params, query, id) {
    app.innerHTML = `${HM.ui.skeletonBlock(160)}<div class="grid md:grid-cols-2 gap-4 mt-6">${HM.ui.skeletonBlock(260).repeat(2)}</div>`;
    const { items } = await HM.api('/drops');
    if (!HM.router.isActive(id)) return;
    const active = items.filter((d) => d.phase !== 'drawn');
    const past = items.filter((d) => d.phase === 'drawn');
    app.innerHTML = html`<section class="hero court-bg p-6 sm:p-8 mb-6">
        <div class="relative max-w-2xl">
          <span class="chip chip-drop"><i class="fa-solid fa-bolt"></i> ${t('Лимитированные релизы')}</span>
          <h1 class="h-display text-3xl sm:text-4xl mt-3">${t('Релизы и розыгрыши')}</h1>
          <p class="text-muted mt-2">${t('Запишитесь на розыгрыш в период приёма заявок. В назначенное время сервер случайно выбирает победителей; у них есть 24 часа, чтобы купить товар по обычной цене.')}</p>
        </div>
      </section>
      ${active.length ? raw(html`<div class="grid lg:grid-cols-2 gap-4">${raw(active.map((d) => drops.cardHtml(d, { full: true })).join(''))}</div>`)
        : raw(HM.ui.empty('fa-bolt', t('Сейчас релизов нет'), t('Следите за командами — мы сообщим о начале приёма заявок.')))}
      ${past.length ? raw(html`<h2 class="section-title mt-10 mb-4">${t('Недавние розыгрыши')}</h2>
        <div class="grid lg:grid-cols-2 gap-4">${raw(past.map((d) => drops.cardHtml(d, { full: true })).join(''))}</div>`) : ''}`;

    app.addEventListener('click', async (e) => {
      const sizeBtn = e.target.closest('[data-drop-sizes] [data-variant]');
      if (sizeBtn) {
        HM.qsa('[data-variant]', sizeBtn.parentElement).forEach((b) => b.classList.toggle('selected', b === sizeBtn));
        return;
      }
      const enter = e.target.closest('[data-enter]');
      if (!enter) return;
      if (!HM.auth.require()) return;
      const card = enter.closest('[data-drop]');
      const chosen = card.querySelector('[data-drop-sizes] .selected');
      if (!chosen) return HM.ui.warning(t('Сначала выберите размер'));
      const ok = await HM.ui.confirm({
        title: t('Участвовать в розыгрыше?'),
        text: t('Размер {s}. Изменить заявку после отправки нельзя.', { s: chosen.textContent.trim() }),
        okText: t('Участвовать'),
      });
      if (!ok) return;
      await HM.ui.withLoading(enter, async () => {
        try {
          await HM.api(`/drops/${card.dataset.drop}/enter`, { method: 'POST', body: { variantId: chosen.dataset.variant } });
          HM.ui.success(t('Заявка принята. Удачи!'));
          HM.router.keepScroll = true;
          HM.router.resolve();
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    });
  }

  // Когда отсчёт дошёл до нуля — обновляем экран, чтобы показать новый этап
  HM.on('countdown:done', (kind) => {
    if (kind !== 'drops') return;
    const path = HM.router.current.path;
    if (path === '/drops' || path === '/') {
      setTimeout(() => {
        loadWins();
        HM.router.keepScroll = true;
        HM.router.resolve();
      }, 2500);
    }
  });

  // Вкладка кабинета «Мои релизы»
  HM.profile.addTab({
    key: 'drops',
    order: 50,
    icon: 'fa-ticket',
    label: () => t('Мои релизы'),
    async render(box) {
      box.innerHTML = HM.ui.skeletonLines(4);
      const { items } = await HM.api('/drops/mine');
      box.innerHTML = items.length
        ? html`<div class="space-y-3">${raw(items.map((d) => html`<div class="panel-2 p-3 grid sm:grid-cols-[1fr_260px] gap-3 items-center">
            <div><div class="font-semibold">${d.title || (d.product && d.product.title)}</div>
              <div class="text-xs text-muted">${t('Розыгрыш')}: ${HM.fmtDate(d.drawAt, true)} · ${t('размер')} ${d.myEntry.size}</div></div>
            <div>${raw(resultHtml(d))}</div></div>`).join(''))}</div>`
        : HM.ui.empty('fa-ticket', t('Заявок пока нет'), '', `<a href="#/drops" class="btn btn-primary">${HM.esc(t('К релизам'))}</a>`);
    },
  });

  HM.router.add('/drops', renderDrops);
})();
