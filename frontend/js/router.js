// router.js — маршрутизатор экранов по адресам вида #/catalog?team=boston-celtics
(function () {
  'use strict';

  const { t } = HM;
  const routes = [];
  let renderId = 0;

  const router = (HM.router = {
    current: { path: '/', params: {}, query: {} },

    // Регистрация экрана: pattern вида '/product/:id'; opts.auth — нужен вход, opts.admin — только админ
    add(pattern, handler, opts = {}) {
      const keys = [];
      const regex = new RegExp(
        '^' +
          pattern.replace(/\//g, '\\/').replace(/:(\w+)/g, (_, k) => {
            keys.push(k);
            return '([^/]+)';
          }) +
          '\\/?$'
      );
      routes.push({ pattern, regex, keys, handler, opts });
    },

    has(pattern) {
      return routes.some((r) => r.pattern === pattern);
    },

    // Разбор текущего адреса
    parse() {
      const hash = location.hash.replace(/^#/, '') || '/';
      const [path, queryString = ''] = hash.split('?');
      const query = Object.fromEntries(new URLSearchParams(queryString));
      return { path: path || '/', query };
    },

    // Переход на адрес (строка вида '/catalog' и объект query)
    go(path, query) {
      const target = '#' + path + (query ? HM.toQuery(query) : '');
      if (location.hash === target) router.resolve();
      else location.hash = target;
    },

    // Обновить query без новой записи в истории (фильтры каталога)
    replaceQuery(query) {
      const target = '#' + router.current.path + HM.toQuery(query);
      history.replaceState(null, '', target);
      router.current.query = router.parse().query;
    },

    // Проверка, что экран ещё актуален (пользователь не ушёл, пока шла загрузка)
    isActive(id) {
      return id === renderId;
    },

    async resolve() {
      const { path, query } = router.parse();
      const app = document.getElementById('app');
      let match = null;
      let params = {};
      for (const r of routes) {
        const m = path.match(r.regex);
        if (m) {
          match = r;
          r.keys.forEach((k, i) => {
            params[k] = decodeURIComponent(m[i + 1]);
          });
          break;
        }
      }
      const id = ++renderId;
      router.current = { path, params, query, id };
      HM.emit('route:change', router.current);
      updateActiveNav(path);
      closeMenus();

      if (!match) {
        app.innerHTML = HM.ui.empty('fa-basketball', t('Страница не найдена'), t('Возможно, ссылка устарела.'), `<a href="#/" class="btn btn-primary">${t('На главную')}</a>`);
        return;
      }
      if ((match.opts.auth || match.opts.admin) && !HM.isLoggedIn()) {
        app.innerHTML = HM.ui.empty('fa-lock', t('Нужно войти'), t('Этот раздел доступен после входа в аккаунт.'), `<button class="btn btn-primary" data-login>${t('Войти')}</button>`);
        app.querySelector('[data-login]').addEventListener('click', () => HM.auth.open('login'));
        return;
      }
      if (match.opts.admin && !HM.isAdmin()) {
        app.innerHTML = HM.ui.empty('fa-shield-halved', t('Доступ запрещён'), t('Раздел только для администраторов.'));
        return;
      }
      if (!router.keepScroll) window.scrollTo({ top: 0, behavior: 'instant' });
      router.keepScroll = false;
      // Каждый экран рисуется в новый контейнер: обработчики событий старого экрана
      // удаляются вместе с ним и не накапливаются
      const view = document.createElement('div');
      app.replaceChildren(view);
      try {
        await match.handler(view, params, query, id);
      } catch (err) {
        if (!router.isActive(id)) return;
        console.error(err);
        view.innerHTML = HM.ui.errorState(err);
        const retry = view.querySelector('[data-retry]');
        if (retry) retry.addEventListener('click', () => router.resolve());
      }
    },

    start() {
      window.addEventListener('hashchange', () => router.resolve());
      router.resolve();
    },
  });

  // Подсветка активного пункта меню
  function updateActiveNav(path) {
    const section = path.split('/')[1] || 'home';
    HM.qsa('[data-nav]').forEach((el) => {
      const match = el.dataset.nav === section || (section === 'team' && el.dataset.nav === 'catalog') || (section === 'player' && el.dataset.nav === 'catalog') || (section === 'product' && el.dataset.nav === 'catalog');
      el.classList.toggle('active', match);
    });
  }

  function closeMenus() {
    HM.emit('menus:close');
  }
})();
