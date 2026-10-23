// auth.js — окна входа и регистрации с капчей, меню пользователя
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const auth = (HM.auth = {});

  // Загрузка капчи в форму (SVG показывается как картинка — без выполнения разметки)
  async function loadCaptcha(form) {
    const img = form.querySelector('[data-captcha-img]');
    const input = form.querySelector('[name=captchaAnswer]');
    img.classList.add('skeleton');
    input.value = '';
    try {
      const data = await HM.api('/auth/captcha');
      form.dataset.captchaId = data.id;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.svg);
    } catch (err) {
      HM.ui.apiError(err);
    } finally {
      img.classList.remove('skeleton');
    }
  }

  function formHtml(mode) {
    const isLogin = mode === 'login';
    return html`<form class="space-y-4" novalidate>
      <div class="flex gap-1 p-1 panel-2 mb-2" role="tablist">
        <button type="button" class="tab-btn flex-1 ${isLogin ? 'active' : ''}" data-mode="login">${t('Вход')}</button>
        <button type="button" class="tab-btn flex-1 ${!isLogin ? 'active' : ''}" data-mode="register">${t('Регистрация')}</button>
      </div>
      ${!isLogin ? raw(html`<div><label class="label" for="auth-name">${t('Имя')} <span class="font-normal">(${t('необязательно')})</span></label>
        <input id="auth-name" name="name" class="input" maxlength="60" autocomplete="name"></div>`) : ''}
      <div><label class="label" for="auth-email">Email</label>
        <input id="auth-email" name="email" type="email" class="input" required maxlength="254" autocomplete="email"></div>
      <div><label class="label" for="auth-pass">${t('Пароль')}</label>
        <div class="relative">
          <input id="auth-pass" name="password" type="password" class="input pr-10" required minlength="${isLogin ? 1 : 8}" maxlength="72" autocomplete="${isLogin ? 'current-password' : 'new-password'}">
          <button type="button" class="absolute right-2 top-1/2 -translate-y-1/2 text-muted" data-toggle-pass aria-label="${t('Показать пароль')}"><i class="fa-regular fa-eye"></i></button>
        </div>
        ${!isLogin ? raw(html`<p class="text-xs text-muted mt-1">${t('Не меньше 8 символов, буквы и цифры')}</p>`) : ''}</div>
      <div><label class="label" for="auth-captcha">${t('Код с картинки')}</label>
        <div class="flex gap-2 items-center">
          <img data-captcha-img alt="${t('Капча')}" class="h-[50px] w-[150px] rounded-lg border border-line bg-panel2">
          <button type="button" class="icon-btn" data-captcha-refresh aria-label="${t('Обновить капчу')}"><i class="fa-solid fa-rotate"></i></button>
          <input id="auth-captcha" name="captchaAnswer" class="input" required maxlength="10" autocomplete="off" spellcheck="false">
        </div></div>
      <div class="field-error hidden" data-error></div>
      <button class="btn btn-primary btn-block">${isLogin ? t('Войти') : t('Создать аккаунт')}</button>
      ${!isLogin ? raw(html`<p class="text-xs text-muted text-center">${t('Деньги на сайте виртуальные. Пополнить баланс можно в личном кабинете.')}</p>`) : ''}
    </form>`;
  }

  // Открыть окно входа или регистрации
  auth.open = (mode = 'login') => {
    const m = HM.ui.modal({ title: mode === 'login' ? t('Вход в аккаунт') : t('Регистрация'), size: 'sm', body: formHtml(mode) });
    const form = m.root.querySelector('form');
    loadCaptcha(form);

    m.root.querySelectorAll('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.mode === mode) return;
        m.close();
        auth.open(b.dataset.mode);
      })
    );
    form.querySelector('[data-captcha-refresh]').addEventListener('click', () => loadCaptcha(form));
    form.querySelector('[data-toggle-pass]').addEventListener('click', (e) => {
      const input = form.querySelector('[name=password]');
      input.type = input.type === 'password' ? 'text' : 'password';
      e.currentTarget.innerHTML = `<i class="fa-regular fa-eye${input.type === 'text' ? '-slash' : ''}"></i>`;
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorBox = form.querySelector('[data-error]');
      errorBox.classList.add('hidden');
      const data = Object.fromEntries(new FormData(form));
      // Проверка на клиенте — для удобства; сервер всё равно проверяет заново
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email || '')) return showError(t('Введите корректный email'));
      if (mode === 'register' && (!/[A-Za-zА-Яа-яЁё]/.test(data.password) || !/\d/.test(data.password) || data.password.length < 8)) {
        return showError(t('Пароль: не меньше 8 символов, буквы и цифры'));
      }
      if (!data.captchaAnswer) return showError(t('Введите код с картинки'));
      const button = form.querySelector('button.btn-primary');
      await HM.ui.withLoading(button, async () => {
        try {
          const res = await HM.api('/auth/' + mode, { method: 'POST', body: { ...data, captchaId: form.dataset.captchaId } });
          m.close();
          HM.state.user = res.user;
          HM.emit('auth:changed', res.user);
          HM.ui.success(mode === 'login' ? t('С возвращением!') : t('Аккаунт создан. Добро пожаловать!'));
        } catch (err) {
          showError(err.message);
          loadCaptcha(form);
        }
      });

      function showError(msg) {
        errorBox.textContent = msg;
        errorBox.classList.remove('hidden');
      }
    });
  };

  auth.logout = async () => {
    try {
      await HM.api('/auth/logout', { method: 'POST' });
    } catch {
      /* даже при ошибке сети сбрасываем состояние на клиенте */
    }
    HM.state.user = null;
    HM.emit('auth:changed', null);
    HM.ui.info(t('Вы вышли из аккаунта'));
    HM.router.go('/');
  };

  // Проверка входа перед действием: гостю открываем окно входа
  auth.require = () => {
    if (HM.isLoggedIn()) return true;
    HM.ui.info(t('Войдите, чтобы продолжить'));
    auth.open('login');
    return false;
  };

  // Кнопка «Войти» или меню пользователя в шапке
  auth.renderUserSlot = () => {
    const slot = document.getElementById('user-slot');
    const user = HM.state.user;
    if (!user) {
      slot.innerHTML = html`<button class="btn btn-primary btn-sm" data-login><i class="fa-solid fa-right-to-bracket"></i><span class="hidden sm:inline">${t('Войти')}</span></button>`;
      slot.querySelector('[data-login]').addEventListener('click', () => auth.open('login'));
      return;
    }
    const initial = (user.name || user.email).trim()[0].toUpperCase();
    slot.innerHTML = html`<div class="relative">
      <button class="w-10 h-10 rounded-full bg-accent text-accent-ink font-black" data-user-menu aria-label="${t('Меню пользователя')}">${initial}</button>
      <div class="dropdown hidden right-0 w-64" data-user-dropdown>
        <div class="px-3 py-2 border-b border-line mb-1">
          <div class="font-bold truncate">${user.name || user.email}</div>
          <div class="text-xs text-muted truncate">${user.email}</div>
          <div class="text-sm mt-1"><i class="fa-solid fa-wallet text-accent"></i> ${HM.fmtPrice(user.balance)}
            <span class="text-muted ml-2"><i class="fa-solid fa-star text-gold"></i> ${HM.fmtNumber(user.bonusPoints)}</span></div>
        </div>
        <a href="#/profile" class="dropdown-item"><i class="fa-regular fa-user w-4"></i>${t('Личный кабинет')}</a>
        <a href="#/orders" class="dropdown-item"><i class="fa-solid fa-box w-4"></i>${t('Мои заказы')}</a>
        <a href="#/favorites" class="dropdown-item"><i class="fa-regular fa-heart w-4"></i>${t('Избранное')}</a>
        <a href="#/profile?tab=resale" class="dropdown-item"><i class="fa-solid fa-arrows-rotate w-4"></i>${t('Мои объявления')}</a>
        ${user.role === 'admin' ? raw(html`<a href="#/admin" class="dropdown-item"><i class="fa-solid fa-gauge w-4"></i>${t('Панель администратора')}</a>`) : ''}
        <button class="dropdown-item text-err" data-logout><i class="fa-solid fa-right-from-bracket w-4"></i>${t('Выйти')}</button>
      </div></div>`;
    const dd = slot.querySelector('[data-user-dropdown]');
    slot.querySelector('[data-user-menu]').addEventListener('click', (e) => {
      const wasHidden = dd.classList.contains('hidden');
      HM.emit('menus:close');
      dd.classList.toggle('hidden', !wasHidden);
    });
    dd.addEventListener('click', (e) => {
      if (e.target.closest('a')) dd.classList.add('hidden');
    });
    slot.querySelector('[data-logout]').addEventListener('click', auth.logout);
  };

  // Обновить данные пользователя с сервера (баланс, баллы)
  auth.refresh = async () => {
    try {
      const { user } = await HM.api('/auth/me');
      HM.state.user = user;
      HM.emit('user:updated', user);
    } catch {
      /* оставляем как есть */
    }
  };
})();
