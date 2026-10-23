// orders.js — «Мои заказы»: шкала статусов, отмена до отправки, возврат после получения, отзыв
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const orders = (HM.orders = {});

  const FLOW = ['created', 'paid', 'assembling', 'shipped', 'delivered'];
  const STATUS_CHIP = {
    created: 'chip-muted',
    paid: 'chip-info',
    assembling: 'chip-info',
    shipped: 'chip-accent',
    delivered: 'chip-ok',
    cancelled: 'chip-err',
    returned: 'chip-muted',
  };

  orders.statusChip = (status) => html`<span class="chip ${STATUS_CHIP[status] || 'chip-muted'}">${HM.label.status(status)}</span>`;

  // Шкала статуса: этапы с датами
  function timelineHtml(o) {
    const reached = new Map(o.statusHistory.map((h) => [h.status, h.at]));
    const broken = o.status === 'cancelled' || o.status === 'returned';
    const doneIndex = broken ? FLOW.filter((s) => reached.has(s)).length - 1 : FLOW.indexOf(o.status);
    return html`<div class="steps mb-2">${FLOW.map((s, i) =>
      raw(`<div class="step ${i <= doneIndex ? (broken ? 'cancel' : 'done') : ''}"></div>`))}</div>
      <div class="grid grid-cols-5 gap-1 text-[11px] text-muted">${FLOW.map((s, i) =>
        raw(html`<div class="${i === doneIndex && !broken ? 'text-ink font-bold' : ''}">${HM.label.status(s)}${reached.has(s) ? raw(html`<br><span class="opacity-70">${new Date(reached.get(s)).toLocaleDateString(HM.i18n.lang === 'en' ? 'en-US' : 'ru-RU')}</span>`) : ''}</div>`))}</div>
      ${broken ? raw(html`<div class="text-sm mt-2 ${o.status === 'cancelled' ? 'text-err' : 'text-muted'}"><i class="fa-solid fa-circle-info"></i> ${HM.label.status(o.status)} ${HM.fmtDate(reached.get(o.status), true)}</div>`) : ''}`;
  }

  function orderHtml(o, highlight) {
    const canCancel = ['created', 'paid', 'assembling'].includes(o.status);
    const canReturn = o.status === 'delivered' && o.type === 'shop';
    const canReview = o.status === 'delivered' && o.type === 'shop';
    return html`<article class="panel p-4 sm:p-5 ${highlight ? 'ring-2 ring-accent' : ''}" data-order="${o.id}">
      <header class="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <div class="font-extrabold text-lg">${t('Заказ')} ${o.number} ${o.type === 'resale' ? raw(html`<span class="chip chip-info ml-1">${t('Перепродажа')}</span>`) : ''}</div>
          <div class="text-sm text-muted">${HM.fmtDate(o.createdAt, true)}</div>
        </div>
        ${raw(orders.statusChip(o.status))}
      </header>
      ${raw(timelineHtml(o))}
      <div class="divide-y divide-line mt-4">${o.items.map((i) =>
        raw(html`<div class="flex items-center gap-3 py-2">
          <div class="w-14 h-14 rounded-lg bg-panel2 overflow-hidden shrink-0 flex items-center justify-center [&>svg]:w-12 [&>svg]:h-12">${raw(HM.ui.productImage({ images: i.image ? [i.image] : [], category: i.category, title: i.title, team: HM.state.teams.find((tm) => String(tm.id) === String(i.teamId)) }))}</div>
          <div class="flex-1 min-w-0">
            ${i.productId ? raw(html`<a href="#/product/${i.productId}" class="font-semibold hover:text-accent line-clamp-2">${i.title}</a>`) : raw(html`<span class="font-semibold">${i.title}</span>`)}
            <div class="text-xs text-muted">${t('Размер')} ${HM.label.size(i.size, i.category)} · ${i.quantity} ${t('шт.')} × ${HM.fmtPrice(i.price)}
              ${i.personalization ? raw(html` · <span class="text-accent">${i.personalization.name} #${i.personalization.number}</span>`) : ''}</div>
          </div>
          ${canReview && i.productId ? raw(html`<button class="btn btn-secondary btn-sm" data-review="${i.productId}" data-title="${i.title}"><i class="fa-regular fa-star"></i><span class="hidden sm:inline">${t('Оставить отзыв')}</span></button>`) : ''}
        </div>`))}</div>
      <footer class="flex flex-wrap items-end justify-between gap-3 mt-3 pt-3 border-t border-line">
        <div class="text-sm text-muted space-y-0.5">
          <div><i class="fa-solid fa-location-dot"></i> ${o.address.city}, ${o.address.street}, ${o.address.zip}</div>
          ${o.discount ? raw(html`<div>${t('Скидки')}: −${HM.fmtPrice(o.discount)}${o.promoCode ? ' (' + o.promoCode + ')' : ''}</div>`) : ''}
          ${o.bonusUsed ? raw(html`<div>${t('Списано баллов')}: ${HM.fmtNumber(o.bonusUsed)}</div>`) : ''}
          <div>${t('Доставка')}: ${o.deliveryCost ? HM.fmtPrice(o.deliveryCost) : t('бесплатно')}${o.bonusEarned ? raw(html` · <i class="fa-solid fa-star text-gold"></i> +${HM.fmtNumber(o.bonusEarned)}`) : ''}</div>
        </div>
        <div class="text-right">
          <div class="text-xs text-muted">${t('Оплачено')}</div>
          <div class="text-xl font-black">${HM.fmtPrice(o.total)}</div>
          <div class="flex gap-2 mt-2 justify-end">
            ${canCancel ? raw(html`<button class="btn btn-secondary btn-sm" data-cancel>${t('Отменить')}</button>`) : ''}
            ${canReturn ? (o.hasPersonalization
              ? raw(html`<span class="text-xs text-muted max-w-[200px]">${t('Заказ с персонализацией вернуть нельзя')}</span>`)
              : raw(html`<button class="btn btn-secondary btn-sm" data-return>${t('Оформить возврат')}</button>`)) : ''}
          </div>
        </div>
      </footer>
    </article>`;
  }

  async function renderOrders(app, params, query, id) {
    const page = Number(query.page) || 1;
    app.innerHTML = `<h1 class="h-display text-3xl mb-6">${HM.esc(t('Мои заказы'))}</h1><div class="space-y-4">${HM.ui.skeletonBlock(220).repeat(2)}</div>`;
    const data = await HM.api('/orders' + HM.toQuery({ page }));
    if (!HM.router.isActive(id)) return;
    if (!data.items.length) {
      app.innerHTML = html`<h1 class="h-display text-3xl mb-6">${t('Мои заказы')}</h1>${raw(HM.ui.empty('fa-box-open', t('Заказов пока нет'), t('Самое время выбрать джерси любимой команды.'), `<a href="#/catalog" class="btn btn-primary">${HM.esc(t('В каталог'))}</a>`))}`;
      return;
    }
    app.innerHTML = html`<h1 class="h-display text-3xl mb-6">${t('Мои заказы')}</h1>
      <div class="space-y-4">${raw(data.items.map((o) => orderHtml(o, String(o.id) === query.created)).join(''))}</div>
      ${raw(HM.ui.pagination(data.page, data.pages))}`;

    app.addEventListener('click', async (e) => {
      const pageBtn = e.target.closest('[data-page]');
      if (pageBtn && !pageBtn.disabled) return HM.router.go('/orders', { page: pageBtn.dataset.page });
      const card = e.target.closest('[data-order]');
      if (!card) return;
      const order = data.items.find((o) => String(o.id) === card.dataset.order);
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.hasAttribute('data-cancel')) {
        const ok = await HM.ui.confirm({
          title: t('Отменить заказ {n}?', { n: order.number }),
          text: t('Деньги ({sum}) и списанные баллы вернутся на баланс, начисленные за заказ баллы будут отменены.', { sum: HM.fmtPrice(order.total) }),
          okText: t('Отменить заказ'),
          cancelText: t('Не отменять'),
          danger: true,
        });
        if (ok) await act(btn, `/orders/${order.id}/cancel`, t('Заказ отменён, деньги вернулись на баланс'));
      } else if (btn.hasAttribute('data-return')) {
        const ok = await HM.ui.confirm({
          title: t('Вернуть заказ {n}?', { n: order.number }),
          text: t('Возврат оформляется на весь заказ. Деньги ({sum}) вернутся на баланс.', { sum: HM.fmtPrice(order.total) }),
          okText: t('Оформить возврат'),
        });
        if (ok) await act(btn, `/orders/${order.id}/return`, t('Возврат оформлен, деньги вернулись на баланс'));
      } else if (btn.hasAttribute('data-review')) {
        if (HM.reviews && HM.reviews.openForm) HM.reviews.openForm(btn.dataset.review, btn.dataset.title);
      }
    });

    async function act(btn, path, message) {
      await HM.ui.withLoading(btn, async () => {
        try {
          await HM.api(path, { method: 'POST' });
          HM.ui.success(message);
          await HM.auth.refresh();
          HM.router.keepScroll = true;
          HM.router.resolve();
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    }
  }

  HM.router.add('/orders', renderOrders, { auth: true });
})();
