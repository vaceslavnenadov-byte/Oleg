// profile.js — личный кабинет: данные и размеры, подписки, баланс и баллы, история операций, пароль.
// Другие модули добавляют свои вкладки через HM.profile.addTab (объявления, заявки на релизы).
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const profile = (HM.profile = { tabs: [] });

  profile.addTab = (tab) => {
    profile.tabs.push(tab);
    profile.tabs.sort((a, b) => a.order - b.order);
  };

  const TX_LABELS = {
    topup: 'Пополнение',
    purchase: 'Оплата заказа',
    refund: 'Возврат денег',
    bonus_earn: 'Начисление баллов',
    bonus_spend: 'Списание баллов',
    bonus_return: 'Возврат баллов',
    bonus_revoke: 'Отмена баллов',
    resale_payout: 'Выплата за продажу',
  };

  // ---------- Вкладка «Профиль»: имя и запомненные размеры ----------
  profile.addTab({
    key: 'info',
    order: 10,
    icon: 'fa-user',
    label: () => t('Профиль'),
    async render(box) {
      const u = HM.state.user;
      const meta = HM.state.meta;
      const apparel = [...meta.sizes.apparel, ...meta.sizes.authentic];
      box.innerHTML = html`<form class="space-y-5 max-w-xl" data-info>
        <div><label class="label">Email</label><input class="input opacity-70" value="${u.email}" disabled></div>
        <div><label class="label" for="pf-name">${t('Имя')}</label><input id="pf-name" name="name" class="input" maxlength="60" value="${u.name || ''}"></div>
        <div class="panel-2 p-4 space-y-3">
          <div class="font-bold"><i class="fa-solid fa-ruler text-accent"></i> ${t('Мои размеры')}</div>
          <p class="text-sm text-muted">${t('Запомненный размер выбирается автоматически на карточке товара, если он есть в наличии.')}</p>
          <div class="grid sm:grid-cols-2 gap-3">
            <div><label class="label" for="pf-apparel">${t('Одежда')}</label>
              <select id="pf-apparel" name="apparel" class="select"><option value="">${t('Не выбран')}</option>${apparel.map((s) =>
                raw(html`<option ${u.savedSizes.apparel === s ? 'selected' : ''}>${s}</option>`))}</select></div>
            <div><label class="label" for="pf-shoes">${t('Кроссовки (US)')}</label>
              <select id="pf-shoes" name="shoesUS" class="select"><option value="">${t('Не выбран')}</option>${meta.sizes.shoesUS.map((s) =>
                raw(html`<option value="${s}" ${u.savedSizes.shoesUS === s ? 'selected' : ''}>US ${s}</option>`))}</select></div>
          </div>
        </div>
        <button class="btn btn-primary">${t('Сохранить')}</button>
      </form>`;
      box.querySelector('[data-info]').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await HM.ui.withLoading(e.submitter, async () => {
          try {
            const res = await HM.api('/profile', { method: 'PATCH', body: { name: fd.get('name'), savedSizes: { apparel: fd.get('apparel'), shoesUS: fd.get('shoesUS') } } });
            HM.state.user = res.user;
            HM.emit('user:updated', res.user);
            HM.ui.success(t('Данные сохранены'));
          } catch (err) {
            HM.ui.apiError(err);
          }
        });
      });
    },
  });

  // ---------- Вкладка «Баланс и баллы» ----------
  profile.addTab({
    key: 'balance',
    order: 30,
    icon: 'fa-wallet',
    label: () => t('Баланс и баллы'),
    async render(box) {
      const u = HM.state.user;
      const rules = HM.state.meta.rules;
      box.innerHTML = html`<div class="grid sm:grid-cols-2 gap-4 mb-6">
          <div class="panel-2 p-5">
            <div class="text-sm text-muted"><i class="fa-solid fa-wallet text-accent"></i> ${t('Баланс')}</div>
            <div class="text-3xl font-black mt-1" data-balance>${HM.fmtPrice(u.balance)}</div>
            <form class="flex gap-2 mt-4" data-topup>
              <input class="input" name="amount" type="number" min="1" max="${rules.TOPUP_MAX}" step="1" placeholder="${t('Сумма, ₽')}" required inputmode="numeric">
              <button class="btn btn-primary">${t('Пополнить')}</button>
            </form>
            <div class="flex flex-wrap gap-1 mt-2">${[1000, 5000, 10000, 50000].map((n) =>
              raw(html`<button type="button" class="chip chip-muted hover:text-accent" data-quick="${n}">+${HM.fmtNumber(n)}</button>`))}</div>
            <p class="text-xs text-muted mt-2">${t('Деньги виртуальные. За один раз — до {max}.', { max: HM.fmtPrice(rules.TOPUP_MAX) })}</p>
          </div>
          <div class="panel-2 p-5">
            <div class="text-sm text-muted"><i class="fa-solid fa-star text-gold"></i> ${t('Бонусные баллы')}</div>
            <div class="text-3xl font-black mt-1">${HM.fmtNumber(u.bonusPoints)}</div>
            <ul class="text-sm text-muted mt-3 space-y-1 list-disc pl-5">
              <li>${t('{p}% от оплаченной суммы заказа возвращается баллами', { p: rules.BONUS_EARN_PERCENT })}</li>
              <li>${t('1 балл = 1 ₽ при оплате, до {p}% суммы товаров', { p: rules.BONUS_MAX_PERCENT })}</li>
              <li>${t('При отмене заказа начисленные баллы списываются')}</li>
            </ul>
          </div>
        </div>
        <div class="flex items-center justify-between gap-3 mb-3 flex-wrap">
          <h3 class="font-extrabold text-lg">${t('История операций')}</h3>
          <div class="flex gap-1" data-currency>
            <button class="tab-btn active" data-cur="">${t('Все')}</button>
            <button class="tab-btn" data-cur="rub">${t('Деньги')}</button>
            <button class="tab-btn" data-cur="points">${t('Баллы')}</button>
          </div>
        </div>
        <div data-history>${raw(HM.ui.skeletonLines(5))}</div>`;

      let currency = '';
      async function loadHistory(page = 1) {
        const hist = box.querySelector('[data-history]');
        try {
          const data = await HM.api('/profile/transactions' + HM.toQuery({ page, currency }));
          if (!data.items.length) {
            hist.innerHTML = HM.ui.empty('fa-receipt', t('Операций пока нет'));
            return;
          }
          hist.innerHTML = html`<div class="table-wrap"><table class="table"><thead><tr>
              <th>${t('Дата')}</th><th>${t('Операция')}</th><th class="text-right">${t('Сумма')}</th><th class="text-right hidden sm:table-cell">${t('Остаток')}</th></tr></thead>
            <tbody>${data.items.map((tx) => {
              const points = tx.currency === 'points';
              const fmt = (n) => (points ? HM.fmtNumber(n) + ' ' + t('б.') : HM.fmtPrice(n));
              return raw(html`<tr>
                <td class="whitespace-nowrap text-muted">${HM.fmtDate(tx.createdAt, true)}</td>
                <td><div class="font-semibold">${t(TX_LABELS[tx.type] || tx.type)}</div><div class="text-xs text-muted">${tx.description}</div></td>
                <td class="text-right font-bold whitespace-nowrap ${tx.amount > 0 ? 'text-ok' : ''}">${tx.amount > 0 ? '+' : ''}${fmt(tx.amount)}</td>
                <td class="text-right text-muted whitespace-nowrap hidden sm:table-cell">${tx.balanceAfter === null ? '—' : fmt(tx.balanceAfter)}</td></tr>`);
            })}</tbody></table></div>${raw(HM.ui.pagination(data.page, data.pages))}`;
        } catch (err) {
          hist.innerHTML = HM.ui.errorState(err);
        }
      }
      box.querySelector('[data-currency]').addEventListener('click', (e) => {
        const b = e.target.closest('[data-cur]');
        if (!b) return;
        currency = b.dataset.cur;
        HM.qsa('[data-cur]', box).forEach((x) => x.classList.toggle('active', x === b));
        loadHistory();
      });
      box.querySelector('[data-history]').addEventListener('click', (e) => {
        const p = e.target.closest('[data-page]');
        if (p && !p.disabled) loadHistory(Number(p.dataset.page));
      });
      const form = box.querySelector('[data-topup]');
      box.querySelectorAll('[data-quick]').forEach((b) =>
        b.addEventListener('click', () => {
          form.amount.value = b.dataset.quick;
        })
      );
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const amount = Number(form.amount.value);
        if (!Number.isInteger(amount) || amount < 1 || amount > rules.TOPUP_MAX) {
          HM.ui.warning(t('Введите целую сумму от 1 до {max}', { max: HM.fmtPrice(rules.TOPUP_MAX) }));
          return;
        }
        await HM.ui.withLoading(e.submitter, async () => {
          try {
            const res = await HM.api('/profile/topup', { method: 'POST', body: { amount } });
            HM.state.user = res.user;
            HM.emit('user:updated', res.user);
            box.querySelector('[data-balance]').textContent = HM.fmtPrice(res.user.balance);
            form.reset();
            HM.ui.success(t('Баланс пополнен на {sum}', { sum: HM.fmtPrice(amount) }));
            loadHistory();
          } catch (err) {
            HM.ui.apiError(err);
          }
        });
      });
      loadHistory();
    },
  });

  // ---------- Вкладка «Подписки»: команды, игроки, ожидаемые размеры ----------
  profile.addTab({
    key: 'follows',
    order: 20,
    icon: 'fa-star',
    label: () => t('Подписки'),
    async render(box) {
      box.innerHTML = HM.ui.skeletonLines(6);
      const [follows, alerts] = await Promise.all([HM.api('/follows'), HM.api('/stock-alerts')]);
      const chipTeam = (tm) => html`<div class="panel-2 p-3 flex items-center gap-3">
        <span class="team-dot !w-5 !h-5" style="background:${HM.safeColor(tm.colors.primary)};border-color:${HM.safeColor(tm.colors.secondary)}"></span>
        <a href="#/team/${tm.slug}" class="font-semibold flex-1 hover:text-accent">${tm.city} ${tm.name}</a>
        <button class="icon-btn" data-unfollow="team" data-id="${tm.id}" aria-label="${t('Отписаться')}"><i class="fa-solid fa-xmark"></i></button></div>`;
      const chipPlayer = (p) => html`<div class="panel-2 p-3 flex items-center gap-3">
        <span class="w-8 text-center font-black text-accent">${p.number}</span>
        <a href="#/player/${p.slug}" class="font-semibold flex-1 hover:text-accent">${p.name}</a>
        <button class="icon-btn" data-unfollow="player" data-id="${p.id}" aria-label="${t('Отписаться')}"><i class="fa-solid fa-xmark"></i></button></div>`;
      box.innerHTML = html`<p class="text-sm text-muted mb-4">${t('Товары команд и игроков, за которыми вы следите, появляются на главной в разделе «Для вас».')}</p>
        <h3 class="font-bold mb-2">${t('Команды')}</h3>
        <div class="grid sm:grid-cols-2 gap-2 mb-6">${follows.teams.length ? raw(follows.teams.map(chipTeam).join('')) : raw(html`<div class="text-sm text-muted">${t('Пока ни одной. Нажмите «Следить» на странице команды.')}</div>`)}</div>
        <h3 class="font-bold mb-2">${t('Игроки')}</h3>
        <div class="grid sm:grid-cols-2 gap-2 mb-6">${follows.players.length ? raw(follows.players.map(chipPlayer).join('')) : raw(html`<div class="text-sm text-muted">${t('Пока ни одного. Нажмите «Следить» на странице игрока.')}</div>`)}</div>
        <h3 class="font-bold mb-2">${t('Жду поступления')}</h3>
        <div class="space-y-2">${alerts.items.length ? raw(alerts.items.map((a) => html`<div class="panel-2 p-3 flex items-center gap-3">
            <i class="fa-regular fa-bell text-accent"></i>
            <a href="#/product/${a.productId}" class="flex-1 min-w-0 truncate hover:text-accent">${a.title}</a>
            <span class="chip chip-muted">${HM.label.size(a.size, a.category)}</span>
            <button class="icon-btn" data-alert-del="${a.id}" aria-label="${t('Удалить')}"><i class="fa-solid fa-xmark"></i></button></div>`).join(''))
          : raw(html`<div class="text-sm text-muted">${t('Нет подписок на размеры. Выберите закончившийся размер на карточке товара и нажмите «Сообщить о поступлении».')}</div>`)}</div>`;
      box.addEventListener('click', async (e) => {
        const un = e.target.closest('[data-unfollow]');
        const del = e.target.closest('[data-alert-del]');
        try {
          if (un) {
            await setFollow(un.dataset.unfollow, un.dataset.id, false);
            un.closest('.panel-2').remove();
          } else if (del) {
            await HM.api('/stock-alerts/' + del.dataset.alertDel, { method: 'DELETE' });
            del.closest('.panel-2').remove();
          }
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    },
  });

  // ---------- Подписка на команду / игрока ----------
  async function setFollow(type, id, follow) {
    const res = await HM.api('/follows', { method: 'PUT', body: { type, id, follow } });
    HM.state.user = res.user;
    return res.user;
  }

  // Кнопка «Следить» на страницах команды и игрока
  profile.toggleFollow = async (btn) => {
    const type = btn.dataset.followTeam ? 'team' : 'player';
    const id = btn.dataset.followTeam || btn.dataset.followPlayer;
    const list = type === 'team' ? HM.state.user.favoriteTeams : HM.state.user.favoritePlayers;
    const following = list.map(String).includes(String(id));
    await HM.ui.withLoading(btn, async () => {
      try {
        await setFollow(type, id, !following);
        const now = !following;
        btn.classList.toggle('btn-primary', !now);
        btn.classList.toggle('btn-secondary', now);
        btn.innerHTML = html`<i class="fa-${now ? 'solid' : 'regular'} fa-star"></i> ${now ? t('Вы следите') : type === 'team' ? t('Следить за командой') : t('Следить за игроком')}`;
        HM.ui.success(now ? t('Подписка оформлена: товары появятся в разделе «Для вас»') : t('Подписка отменена'));
      } catch (err) {
        HM.ui.apiError(err);
      }
    });
  };

  // ---------- Избранные товары ----------
  async function loadFavoriteIds() {
    HM.state.favorites = new Set();
    if (!HM.isLoggedIn()) return;
    try {
      const { ids } = await HM.api('/favorites/ids');
      HM.state.favorites = new Set(ids.map(String));
      // Обновляем сердечки на уже отрисованных карточках
      HM.qsa('[data-fav]').forEach(paintFav);
    } catch {
      /* не критично */
    }
  }

  function paintFav(btn) {
    const on = HM.state.favorites.has(btn.dataset.fav);
    btn.classList.toggle('active', on);
    if (!btn.classList.contains('fav-btn')) btn.classList.toggle('text-err', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.innerHTML = `<i class="fa-${on ? 'solid' : 'regular'} fa-heart"></i>`;
  }

  // Один обработчик на весь документ: сердечко на любой карточке
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-fav]');
    if (!btn) return;
    e.preventDefault();
    if (!HM.auth.require()) return;
    const id = btn.dataset.fav;
    const on = HM.state.favorites.has(id);
    try {
      await HM.api('/favorites/' + id, { method: on ? 'DELETE' : 'POST' });
      if (on) HM.state.favorites.delete(id);
      else HM.state.favorites.add(id);
      HM.qsa(`[data-fav="${CSS.escape(id)}"]`).forEach(paintFav);
      HM.ui.toast(on ? t('Удалено из избранного') : t('Добавлено в избранное'), on ? 'info' : 'success', 2500);
      // На странице избранного убираем карточку сразу
      if (on && HM.router.current.path === '/favorites') {
        const card = btn.closest('[data-product]');
        if (card) card.remove();
      }
    } catch (err) {
      HM.ui.apiError(err);
    }
  });

  HM.on('auth:changed', loadFavoriteIds);

  async function renderFavorites(app, params, query, id) {
    app.innerHTML = `<h1 class="h-display text-3xl mb-6">${HM.esc(t('Избранное'))}</h1><div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">${HM.ui.skeletonCards(4)}</div>`;
    const data = await HM.api('/favorites');
    if (!HM.router.isActive(id)) return;
    app.innerHTML = html`<h1 class="h-display text-3xl mb-6">${t('Избранное')}</h1>${raw(
      data.items.length
        ? HM.ui.productGrid(data.items)
        : HM.ui.empty('fa-heart', t('В избранном пока пусто'), t('Нажмите на сердечко на карточке товара, чтобы сохранить его здесь.'), `<a href="#/catalog" class="btn btn-primary">${HM.esc(t('В каталог'))}</a>`)
    )}`;
  }
  HM.router.add('/favorites', renderFavorites, { auth: true });

  // ---------- Вкладка «Безопасность»: смена пароля ----------
  profile.addTab({
    key: 'security',
    order: 90,
    icon: 'fa-lock',
    label: () => t('Пароль'),
    async render(box) {
      box.innerHTML = html`<form class="space-y-4 max-w-md" data-password novalidate>
        <div><label class="label" for="pw-old">${t('Текущий пароль')}</label><input id="pw-old" name="oldPassword" type="password" class="input" autocomplete="current-password" required></div>
        <div><label class="label" for="pw-new">${t('Новый пароль')}</label><input id="pw-new" name="newPassword" type="password" class="input" autocomplete="new-password" minlength="8" maxlength="72" required>
          <p class="text-xs text-muted mt-1">${t('Не меньше 8 символов, буквы и цифры')}</p></div>
        <div><label class="label" for="pw-rep">${t('Повторите новый пароль')}</label><input id="pw-rep" name="repeat" type="password" class="input" autocomplete="new-password" required></div>
        <p class="text-sm text-muted"><i class="fa-solid fa-circle-info text-info"></i> ${t('После смены пароля все остальные сессии (на других устройствах) будут завершены.')}</p>
        <button class="btn btn-primary">${t('Сменить пароль')}</button>
      </form>`;
      const form = box.querySelector('[data-password]');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(form));
        if (fd.newPassword !== fd.repeat) return HM.ui.warning(t('Пароли не совпадают'));
        if (fd.newPassword.length < 8 || !/\d/.test(fd.newPassword) || !/[A-Za-zА-Яа-яЁё]/.test(fd.newPassword)) {
          return HM.ui.warning(t('Пароль: не меньше 8 символов, буквы и цифры'));
        }
        await HM.ui.withLoading(e.submitter, async () => {
          try {
            await HM.api('/auth/password', { method: 'PUT', body: { oldPassword: fd.oldPassword, newPassword: fd.newPassword } });
            form.reset();
            HM.ui.success(t('Пароль изменён. Остальные сессии завершены'));
          } catch (err) {
            HM.ui.apiError(err);
          }
        });
      });
    },
  });

  const headLine = (u) => html`${u.email} · ${HM.fmtPrice(u.balance)} · <i class="fa-solid fa-star text-gold"></i> ${HM.fmtNumber(u.bonusPoints)}`;

  // ---------- Экран личного кабинета ----------
  async function renderProfile(app, params, query, id) {
    await HM.auth.refresh();
    if (!HM.router.isActive(id)) return;
    const u = HM.state.user;
    const active = profile.tabs.find((tb) => tb.key === query.tab) || profile.tabs[0];
    app.innerHTML = html`<div class="flex items-center gap-4 mb-6">
        <div class="w-14 h-14 rounded-full bg-accent text-accent-ink font-black text-2xl flex items-center justify-center">${(u.name || u.email)[0].toUpperCase()}</div>
        <div class="min-w-0"><h1 class="h-display text-2xl sm:text-3xl truncate">${u.name || t('Личный кабинет')}</h1>
          <div class="text-sm text-muted truncate" data-head-line>${raw(headLine(u))}</div></div>
      </div>
      <div class="grid md:grid-cols-[220px_1fr] gap-6 items-start">
        <nav class="panel p-2 flex md:flex-col gap-1 overflow-x-auto" aria-label="${t('Разделы кабинета')}">${profile.tabs.map((tb) =>
          raw(html`<a href="#/profile?tab=${tb.key}" class="tab-btn text-left flex items-center gap-2 ${tb === active ? 'active' : ''}"><i class="fa-solid ${tb.icon} w-4"></i>${tb.label()}</a>`))}
          <button class="tab-btn text-left text-err flex items-center gap-2" data-logout><i class="fa-solid fa-right-from-bracket w-4"></i>${t('Выйти')}</button>
        </nav>
        <section class="panel p-4 sm:p-6 min-w-0"><h2 class="font-extrabold text-xl mb-5">${active.label()}</h2><div data-tab-body></div></section>
      </div>`;
    app.querySelector('[data-logout]').addEventListener('click', HM.auth.logout);
    // Баланс в шапке кабинета обновляется после пополнения и других операций
    const head = app.querySelector('[data-head-line]');
    HM.on('user:updated', (user) => {
      if (user && document.body.contains(head)) head.innerHTML = headLine(user);
    });
    await active.render(app.querySelector('[data-tab-body]'), query, id);
  }

  HM.router.add('/profile', renderProfile, { auth: true });
})();
