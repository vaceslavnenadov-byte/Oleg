// checkout.js — оформление заказа: адрес, промокод, баллы, оплата с баланса
(function () {
  'use strict';

  const { html, raw, t } = HM;

  async function renderCheckout(app, params, query, id) {
    app.innerHTML = `<div class="grid lg:grid-cols-[1fr_360px] gap-6">${HM.ui.skeletonBlock(420)}${HM.ui.skeletonBlock(320)}</div>`;
    const state = { promoCode: '', bonus: 0 };
    let data = await HM.api('/orders/preview', { method: 'POST', body: {} });
    if (!HM.router.isActive(id)) return;
    if (!data.items.length) {
      HM.router.go('/cart');
      return;
    }
    if (data.hasIssues) {
      HM.ui.warning(t('В корзине есть недоступные позиции'));
      HM.router.go('/cart');
      return;
    }
    const a = data.lastAddress || {};
    const user = HM.state.user;

    app.innerHTML = html`<h1 class="h-display text-3xl mb-6">${t('Оформление заказа')}</h1>
      <div class="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
        <div class="space-y-5">
          <section class="panel p-5">
            <h2 class="font-extrabold text-lg mb-4"><span class="text-accent">1.</span> ${t('Адрес доставки')}</h2>
            <form class="grid sm:grid-cols-2 gap-4" data-address novalidate>
              <div><label class="label" for="ad-recipient">${t('Получатель')}</label>
                <input id="ad-recipient" name="recipient" class="input" maxlength="80" autocomplete="name" value="${a.recipient || user.name || ''}" required></div>
              <div><label class="label" for="ad-phone">${t('Телефон')}</label>
                <input id="ad-phone" name="phone" class="input" maxlength="20" autocomplete="tel" placeholder="+7 900 000-00-00" value="${a.phone || ''}" required></div>
              <div><label class="label" for="ad-city">${t('Город')}</label>
                <input id="ad-city" name="city" class="input" maxlength="60" autocomplete="address-level2" value="${a.city || ''}" required></div>
              <div><label class="label" for="ad-zip">${t('Индекс')}</label>
                <input id="ad-zip" name="zip" class="input" maxlength="6" inputmode="numeric" autocomplete="postal-code" value="${a.zip || ''}" required></div>
              <div class="sm:col-span-2"><label class="label" for="ad-street">${t('Улица, дом, квартира')}</label>
                <input id="ad-street" name="street" class="input" maxlength="120" autocomplete="street-address" value="${a.street || ''}" required></div>
            </form>
          </section>

          <section class="panel p-5 space-y-4">
            <h2 class="font-extrabold text-lg"><span class="text-accent">2.</span> ${t('Скидки')}</h2>
            <form class="flex gap-2" data-promo-form>
              <input class="input uppercase" name="promo" maxlength="30" placeholder="${t('Промокод')}" autocomplete="off" spellcheck="false">
              <button class="btn btn-secondary">${t('Применить')}</button>
            </form>
            <div data-promo-state></div>
            <div data-bonus-box></div>
          </section>

          <section class="panel p-5">
            <h2 class="font-extrabold text-lg mb-3"><span class="text-accent">3.</span> ${t('Состав заказа')}</h2>
            <div class="divide-y divide-line" data-items></div>
          </section>
        </div>

        <aside class="panel p-5 lg:sticky lg:top-20 space-y-4">
          <h2 class="font-extrabold text-lg">${t('Итого')}</h2>
          <div data-summary></div>
          <div class="panel-2 p-3 text-sm flex items-center justify-between" data-balance></div>
          <button class="btn btn-primary btn-block text-base" data-pay></button>
          <p class="text-xs text-muted">${t('Деньги виртуальные. Оплата списывается с баланса аккаунта целиком — заказ проходит полностью или не проходит совсем.')}</p>
        </aside>
      </div>`;

    const promoInput = app.querySelector('[name=promo]');

    function render() {
      const s = data.summary;
      app.querySelector('[data-summary]').innerHTML = HM.cart.summaryHtml(s, { promoCode: data.promo ? data.promo.code : '' });
      const enough = data.balance >= s.total;
      app.querySelector('[data-balance]').innerHTML = html`<span><i class="fa-solid fa-wallet text-accent"></i> ${t('Баланс')}: <b>${HM.fmtPrice(data.balance)}</b></span>
        ${enough ? '' : raw(html`<a href="#/profile?tab=balance" class="text-accent font-bold">${t('Пополнить')}</a>`)}`;
      const pay = app.querySelector('[data-pay]');
      pay.innerHTML = html`<i class="fa-solid fa-lock"></i> ${t('Оплатить')} ${HM.fmtPrice(s.total)}`;
      pay.disabled = !enough;
      app.querySelector('[data-items]').innerHTML = data.items
        .map((i) => html`<div class="flex justify-between gap-3 py-2 text-sm">
          <div class="min-w-0"><div class="font-semibold truncate">${i.title}</div>
            <div class="text-muted">${t('Размер')} ${HM.label.size(i.size, i.category)} · ${i.quantity} ${t('шт.')}${i.personalization ? raw(html` · <span class="text-accent">${i.personalization.name} #${i.personalization.number}</span>`) : ''}</div></div>
          <div class="font-semibold whitespace-nowrap">${HM.fmtPrice(i.lineTotal - i.kitDiscount)}</div></div>`)
        .join('');
      // Баллы
      const box = app.querySelector('[data-bonus-box]');
      if (!data.bonusAvailable) {
        box.innerHTML = html`<p class="text-sm text-muted"><i class="fa-solid fa-star text-gold"></i> ${t('Бонусных баллов пока нет. За этот заказ начислим {n}.', { n: HM.fmtNumber(s.bonusEarned) })}</p>`;
      } else {
        box.innerHTML = html`<div class="flex items-center justify-between text-sm mb-2">
            <span><i class="fa-solid fa-star text-gold"></i> ${t('Списать баллы')} <span class="text-muted">(${t('доступно')} ${HM.fmtNumber(data.bonusAvailable)}, ${t('максимум')} ${HM.fmtNumber(s.bonusMax)})</span></span>
            <b data-bonus-value>${HM.fmtNumber(state.bonus)}</b></div>
          <input type="range" class="w-full accent-[var(--hm-accent)]" min="0" max="${s.bonusMax}" step="1" value="${Math.min(state.bonus, s.bonusMax)}" data-bonus ${s.bonusMax ? '' : 'disabled'}>
          <p class="text-xs text-muted mt-1">${t('1 балл = 1 ₽, не больше {p}% суммы товаров', { p: HM.state.meta.rules.BONUS_MAX_PERCENT })}</p>`;
        const range = box.querySelector('[data-bonus]');
        range.addEventListener('input', () => {
          box.querySelector('[data-bonus-value]').textContent = HM.fmtNumber(range.value);
        });
        range.addEventListener('change', () => {
          state.bonus = Number(range.value);
          recalc();
        });
      }
    }

    async function recalc() {
      try {
        data = await HM.api('/orders/preview', { method: 'POST', body: { promoCode: state.promoCode || undefined, bonus: state.bonus } });
        if (!HM.router.isActive(id)) return;
        render();
        return true;
      } catch (err) {
        HM.ui.apiError(err);
        return false;
      }
    }

    function promoState() {
      const box = app.querySelector('[data-promo-state]');
      if (!data.promo) {
        box.innerHTML = '';
        return;
      }
      const p = data.promo;
      const what = p.type === 'percent' ? `−${p.amount}%` : `−${HM.fmtPrice(p.amount)}`;
      const team = p.teamId ? HM.state.teams.find((tm) => String(tm.id) === String(p.teamId)) : null;
      box.innerHTML = html`<div class="chip chip-ok !normal-case !text-sm !py-1">${p.code}: ${what}${team ? ' ' + t('на товары') + ' ' + team.name : ''}
        <button class="ml-1" data-promo-remove aria-label="${t('Убрать промокод')}"><i class="fa-solid fa-xmark"></i></button></div>`;
      box.querySelector('[data-promo-remove]').addEventListener('click', async () => {
        state.promoCode = '';
        promoInput.value = '';
        await recalc();
        promoState();
      });
    }

    app.querySelector('[data-promo-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = promoInput.value.trim().toUpperCase();
      if (!code) return;
      const prev = state.promoCode;
      state.promoCode = code;
      await HM.ui.withLoading(e.submitter, async () => {
        if (await recalc()) {
          HM.ui.success(t('Промокод применён'));
        } else {
          state.promoCode = prev;
        }
        promoState();
      });
    });

    app.querySelector('[data-pay]').addEventListener('click', async (e) => {
      const form = app.querySelector('[data-address]');
      const address = Object.fromEntries(new FormData(form));
      Object.keys(address).forEach((k) => (address[k] = address[k].trim()));
      // Подсветка незаполненных полей (окончательная проверка — на сервере)
      const checks = {
        recipient: address.recipient.length >= 2,
        phone: /^\+?[\d\s()-]{10,20}$/.test(address.phone),
        city: address.city.length >= 2,
        zip: /^\d{6}$/.test(address.zip),
        street: address.street.length >= 5,
      };
      let ok = true;
      for (const [k, valid] of Object.entries(checks)) {
        form.querySelector(`[name=${k}]`).classList.toggle('invalid', !valid);
        if (!valid) ok = false;
      }
      if (!ok) {
        HM.ui.warning(t('Проверьте адрес доставки: индекс — 6 цифр, телефон — не меньше 10 цифр'));
        form.scrollIntoView({ behavior: 'smooth' });
        return;
      }
      const confirmed = await HM.ui.confirm({
        title: t('Подтвердите оплату'),
        text: t('С баланса будет списано {sum}. Продолжить?', { sum: HM.fmtPrice(data.summary.total) }),
        okText: t('Оплатить'),
      });
      if (!confirmed) return;
      await HM.ui.withLoading(e.currentTarget, async () => {
        try {
          const res = await HM.api('/orders', { method: 'POST', body: { address, promoCode: state.promoCode || undefined, bonus: state.bonus } });
          HM.ui.success(t('Заказ {n} оформлен и оплачен!', { n: res.order.number }));
          await HM.auth.refresh();
          HM.cart.refreshCount();
          HM.router.go('/orders', { created: res.order.id });
        } catch (err) {
          HM.ui.apiError(err);
          recalc();
        }
      });
    });

    render();
  }

  HM.router.add('/checkout', renderCheckout, { auth: true });
})();
