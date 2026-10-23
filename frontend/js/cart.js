// cart.js — корзина: значок в шапке, добавление, страница корзины, «Собери комплект»
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const cart = (HM.cart = {});

  // Значок количества в шапке и в нижней панели
  function setCount(n) {
    HM.state.cartCount = n;
    ['cart-count', 'cart-count-m'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = n > 99 ? '99+' : String(n);
      el.classList.toggle('hidden', !n);
    });
  }

  cart.refreshCount = async () => {
    if (!HM.isLoggedIn()) return setCount(0);
    try {
      const { count } = await HM.api('/cart/count');
      setCount(count);
    } catch {
      /* значок не критичен */
    }
  };

  // Добавление в корзину (вызывается с карточки товара)
  cart.add = async ({ variantId, quantity = 1, personalization = null }) => {
    const res = await HM.api('/cart/items', { method: 'POST', body: { variantId, quantity, personalization } });
    setCount(res.count);
    HM.ui.toast(raw(html`${t('Товар добавлен в корзину')} · <a href="#/cart" class="text-accent font-bold">${t('Перейти')}</a>`), 'success');
  };

  function lineHtml(item) {
    const pers = item.personalization;
    return html`<div class="panel p-3 sm:p-4 flex gap-3 sm:gap-4 ${item.issue ? 'border-err' : ''}" data-item="${item.itemId}" ${item.issue ? raw('style="border-color:var(--hm-err)"') : ''}>
      <a href="#/product/${item.productId}" class="w-20 h-20 sm:w-28 sm:h-28 rounded-xl bg-panel2 overflow-hidden shrink-0 flex items-center justify-center [&>svg]:w-[85%] [&>svg]:h-[85%]">
        ${raw(HM.ui.productImage({ ...item, id: item.productId }))}</a>
      <div class="flex-1 min-w-0 flex flex-col gap-1">
        <div class="flex justify-between gap-2">
          <a href="#/product/${item.productId}" class="font-semibold leading-snug hover:text-accent line-clamp-2">${item.title}</a>
          <button class="icon-btn shrink-0 -mt-1 -mr-1" data-remove aria-label="${t('Удалить')}"><i class="fa-regular fa-trash-can"></i></button>
        </div>
        <div class="text-sm text-muted flex flex-wrap gap-x-3">
          <span>${t('Размер')}: <b class="text-ink">${HM.label.size(item.size, item.category)}</b></span>
          ${item.edition ? raw(HM.ui.editionChip(item.edition)) : ''}
        </div>
        ${pers ? raw(html`<div class="text-sm"><i class="fa-solid fa-signature text-accent"></i> ${t('Нанесение')}: <b>${pers.name}</b> · <b>#${pers.number}</b>
          <span class="text-muted">(+${HM.fmtPrice(HM.state.meta.rules.PERSONALIZATION_PRICE)}, ${t('без возврата')})</span></div>`) : ''}
        ${item.kitUnits ? raw(html`<div class="text-sm text-ok"><i class="fa-solid fa-layer-group"></i> ${t('Комплект: −{p}% на {n} шт.', { p: HM.state.meta.rules.KIT_DISCOUNT_PERCENT, n: item.kitUnits })} (−${HM.fmtPrice(item.kitDiscount)})</div>`) : ''}
        ${item.issue ? raw(html`<div class="text-sm text-err"><i class="fa-solid fa-triangle-exclamation"></i> ${t(item.issue)}</div>`) : ''}
        <div class="flex items-center justify-between gap-2 mt-auto pt-1 flex-wrap">
          <div class="flex items-center panel-2 !rounded-lg">
            <button class="icon-btn !w-8 !h-8" data-qty="-1" ${item.quantity <= 1 ? 'disabled' : ''} aria-label="${t('Меньше')}"><i class="fa-solid fa-minus text-xs"></i></button>
            <span class="w-7 text-center font-bold">${item.quantity}</span>
            <button class="icon-btn !w-8 !h-8" data-qty="1" ${item.quantity >= 10 ? 'disabled' : ''} aria-label="${t('Больше')}"><i class="fa-solid fa-plus text-xs"></i></button>
          </div>
          <div class="text-right">
            <div class="font-extrabold text-lg">${HM.fmtPrice(item.lineTotal - item.kitDiscount)}</div>
            ${item.quantity > 1 ? raw(html`<div class="text-xs text-muted">${HM.fmtPrice(item.unitPrice)} × ${item.quantity}</div>`) : ''}
          </div>
        </div>
      </div>
    </div>`;
  }

  // Блок итогов (используется и на оформлении заказа)
  cart.summaryHtml = (s, { promoCode = '' } = {}) => {
    const rules = HM.state.meta.rules;
    const row = (label, value, cls = '') => html`<div class="flex justify-between gap-3 ${cls}"><span>${label}</span><span class="font-semibold whitespace-nowrap">${value}</span></div>`;
    const progress = Math.min(100, Math.round((s.goods / rules.FREE_DELIVERY_FROM) * 100));
    return html`<div class="space-y-2 text-sm">
      ${raw(row(t('Товары'), HM.fmtPrice(s.subtotal)))}
      ${s.kitDiscount ? raw(row(t('Скидка «Собери комплект»'), '−' + HM.fmtPrice(s.kitDiscount), 'text-ok')) : ''}
      ${s.promoDiscount ? raw(row(t('Промокод') + (promoCode ? ` ${promoCode}` : ''), '−' + HM.fmtPrice(s.promoDiscount), 'text-ok')) : ''}
      ${s.bonusUsed ? raw(row(t('Списано баллов'), '−' + HM.fmtPrice(s.bonusUsed), 'text-ok')) : ''}
      ${raw(row(t('Доставка'), s.deliveryCost ? HM.fmtPrice(s.deliveryCost) : t('бесплатно')))}
      ${s.deliveryCost ? raw(html`<div class="panel-2 p-2 text-xs">
        <div class="mb-1">${t('До бесплатной доставки')}: <b>${HM.fmtPrice(s.freeDeliveryLeft)}</b></div>
        <div class="h-1.5 rounded bg-line overflow-hidden"><div class="h-full bg-accent" style="width:${progress}%"></div></div></div>`) : ''}
      <div class="border-t border-line pt-3 flex justify-between items-end">
        <span class="font-bold">${t('Итого')}</span><span class="text-2xl font-black">${HM.fmtPrice(s.total)}</span></div>
      ${s.bonusEarned ? raw(html`<div class="text-xs text-muted text-right"><i class="fa-solid fa-star text-gold"></i> ${t('Начислим {n} баллов', { n: HM.fmtNumber(s.bonusEarned) })}</div>`) : ''}
    </div>`;
  };

  async function renderCart(app, params, query, id) {
    app.innerHTML = `<h1 class="h-display text-3xl mb-6">${HM.esc(t('Корзина'))}</h1><div class="grid lg:grid-cols-[1fr_340px] gap-6"><div class="space-y-3">${HM.ui.skeletonBlock(130).repeat(3)}</div>${HM.ui.skeletonBlock(260)}</div>`;
    const data = await HM.api('/cart');
    if (!HM.router.isActive(id)) return;
    setCount(data.items.reduce((s, i) => s + i.quantity, 0));

    if (!data.items.length) {
      app.innerHTML = html`<h1 class="h-display text-3xl mb-6">${t('Корзина')}</h1>${raw(HM.ui.empty('fa-bag-shopping', t('Корзина пуста'), t('Загляните в каталог — там джерси всех 30 команд.'), `<a href="#/catalog" class="btn btn-primary">${HM.esc(t('В каталог'))}</a>`))}`;
      return;
    }

    app.innerHTML = html`<div class="flex items-end justify-between gap-3 mb-6 flex-wrap">
        <h1 class="h-display text-3xl">${t('Корзина')}</h1>
        <button class="link text-sm" data-clear><i class="fa-regular fa-trash-can"></i> ${t('Очистить корзину')}</button>
      </div>
      <div class="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div class="space-y-3">
          ${raw(data.items.map(lineHtml).join(''))}
          ${data.kitSuggestions.length ? raw(html`<section class="panel p-4 mt-6" style="border-color:var(--hm-ok)">
            <h2 class="font-extrabold flex items-center gap-2 mb-1"><i class="fa-solid fa-layer-group text-ok"></i>${t('Собери комплект')}
              <span class="chip chip-ok">−${HM.state.meta.rules.KIT_DISCOUNT_PERCENT}%</span></h2>
            <p class="text-sm text-muted mb-3">${t('К джерси в корзине подходят шорты той же команды и комплекта — со скидкой.')}</p>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">${raw(data.kitSuggestions.map(HM.ui.productCard).join(''))}</div>
          </section>`) : ''}
        </div>
        <aside class="panel p-5 lg:sticky lg:top-20 space-y-4">
          <h2 class="font-extrabold text-lg">${t('Ваш заказ')}</h2>
          ${raw(cart.summaryHtml(data.summary))}
          ${data.hasIssues ? raw(html`<div class="text-sm text-err"><i class="fa-solid fa-triangle-exclamation"></i> ${t('Исправьте отмеченные позиции, чтобы оформить заказ.')}</div>`) : ''}
          <a href="#/checkout" class="btn btn-primary btn-block text-base ${data.hasIssues ? 'pointer-events-none opacity-50' : ''}" ${data.hasIssues ? 'aria-disabled="true"' : ''}>${t('Перейти к оформлению')}</a>
          <p class="text-xs text-muted">${t('Промокод и списание баллов — на следующем шаге.')}</p>
        </aside>
      </div>`;

    app.addEventListener('click', async (e) => {
      const line = e.target.closest('[data-item]');
      const qtyBtn = e.target.closest('[data-qty]');
      const removeBtn = e.target.closest('[data-remove]');
      const clearBtn = e.target.closest('[data-clear]');
      try {
        if (line && qtyBtn) {
          const item = data.items.find((i) => String(i.itemId) === line.dataset.item);
          qtyBtn.disabled = true;
          await HM.api('/cart/items/' + item.itemId, { method: 'PATCH', body: { quantity: item.quantity + Number(qtyBtn.dataset.qty) } });
          return refresh();
        }
        if (line && removeBtn) {
          await HM.api('/cart/items/' + line.dataset.item, { method: 'DELETE' });
          HM.ui.info(t('Товар удалён из корзины'));
          return refresh();
        }
        if (clearBtn) {
          const ok = await HM.ui.confirm({ title: t('Очистить корзину?'), text: t('Все товары будут удалены из корзины.'), okText: t('Очистить'), danger: true });
          if (!ok) return;
          await HM.api('/cart', { method: 'DELETE' });
          return refresh();
        }
      } catch (err) {
        HM.ui.apiError(err);
        refresh();
      }
    });

    function refresh() {
      HM.router.keepScroll = true;
      HM.router.resolve();
    }
  }

  HM.on('auth:changed', cart.refreshCount);
  HM.router.add('/cart', renderCart, { auth: true });
})();
