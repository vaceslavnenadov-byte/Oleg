// realtime.js — уведомления: колокольчик в шапке, список, события в реальном времени (Server-Sent Events)
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const realtime = (HM.realtime = {});
  let source = null;

  const ICONS = {
    order: 'fa-box',
    restock: 'fa-bell',
    drop_open: 'fa-bolt',
    drop_win: 'fa-trophy',
    drop_lose: 'fa-ticket',
    resale_auth: 'fa-shield-halved',
    resale_sold: 'fa-tag',
    resale_payout: 'fa-wallet',
    resale: 'fa-arrows-rotate',
  };
  const SAFE_LINK = /^#\/[\w\-/?=&%.,:]*$/;

  function setCount(n) {
    HM.state.notifCount = Math.max(0, n);
    const el = document.getElementById('notif-count');
    el.textContent = n > 99 ? '99+' : String(n);
    el.classList.toggle('hidden', !n);
  }

  // Выпадающий список уведомлений под колокольчиком
  function ensureDropdown() {
    const btn = document.getElementById('notif-btn');
    let dd = document.getElementById('notif-dropdown');
    if (!dd) {
      const wrap = document.createElement('div');
      wrap.className = 'relative';
      btn.parentNode.insertBefore(wrap, btn);
      wrap.appendChild(btn);
      dd = document.createElement('div');
      dd.id = 'notif-dropdown';
      dd.className = 'dropdown hidden right-0 w-[min(380px,calc(100vw-24px))] max-h-[70vh] overflow-auto';
      wrap.appendChild(dd);
      btn.addEventListener('click', async () => {
        const wasHidden = dd.classList.contains('hidden');
        HM.emit('menus:close');
        if (!wasHidden) return;
        dd.classList.remove('hidden');
        await renderList(dd);
      });
      dd.addEventListener('click', async (e) => {
        if (e.target.closest('[data-read-all]')) {
          await HM.api('/notifications/read-all', { method: 'POST' }).catch(() => {});
          setCount(0);
          renderList(dd);
          return;
        }
        const item = e.target.closest('[data-notif]');
        if (item) {
          dd.classList.add('hidden');
          HM.api(`/notifications/${item.dataset.notif}/read`, { method: 'POST' }).catch(() => {});
          if (item.dataset.unread === '1') setCount(HM.state.notifCount - 1);
        }
      });
    }
    return dd;
  }

  async function renderList(dd) {
    dd.innerHTML = `<div class="p-3">${HM.ui.skeletonLines(4)}</div>`;
    try {
      const data = await HM.api('/notifications');
      setCount(data.unread);
      dd.innerHTML = html`<div class="flex items-center justify-between px-3 py-2 border-b border-line">
          <b>${t('Уведомления')}</b>${data.unread ? raw(html`<button class="link text-xs" data-read-all>${t('Прочитать все')}</button>`) : ''}</div>
        ${data.items.length ? raw(data.items.map((n) => html`<a href="${SAFE_LINK.test(n.link) ? n.link : '#/'}" class="dropdown-item !items-start ${n.isRead ? 'opacity-70' : ''}" data-notif="${n.id}" data-unread="${n.isRead ? 0 : 1}">
            <i class="fa-solid ${ICONS[n.type] || 'fa-circle-info'} text-accent mt-1 w-4"></i>
            <span class="flex-1 min-w-0"><span class="block font-semibold text-sm ${n.isRead ? '' : 'text-ink'}">${t(n.title)}</span>
              ${n.text ? raw(html`<span class="block text-xs text-muted line-clamp-2">${n.text}</span>`) : ''}
              <span class="block text-[11px] text-muted mt-0.5">${HM.fmtDate(n.createdAt, true)}</span></span>
            ${n.isRead ? '' : raw('<span class="w-2 h-2 rounded-full bg-accent mt-2 shrink-0"></span>')}</a>`).join(''))
          : raw(html`<div class="px-3 py-6 text-center text-sm text-muted">${t('Уведомлений пока нет')}</div>`)}`;
    } catch (err) {
      dd.innerHTML = html`<div class="p-3 text-sm text-err">${err.message}</div>`;
    }
  }

  // Поток событий: EventSource сам переподключается при обрыве
  function connect() {
    disconnect();
    if (!HM.isLoggedIn() || !window.EventSource) return;
    source = new EventSource('/api/notifications/stream');
    source.addEventListener('notification', (e) => {
      let n;
      try {
        n = JSON.parse(e.data);
      } catch {
        return;
      }
      setCount(HM.state.notifCount + 1);
      const link = SAFE_LINK.test(n.link || '') ? n.link : '';
      const type = n.type === 'drop_win' || n.type === 'resale_sold' || n.type === 'resale_payout' ? 'success' : n.type === 'drop_lose' ? 'info' : 'info';
      HM.ui.toast(raw(html`<b>${t(n.title)}</b>${n.text ? raw(html`<br><span class="text-muted">${n.text}</span>`) : ''}${link ? raw(html`<br><a href="${link}" class="text-accent font-bold">${t('Открыть')}</a>`) : ''}`), type, 7000);
      // Изменился баланс или статус — обновляем данные пользователя
      if (['order', 'resale_payout', 'drop_win'].includes(n.type)) HM.auth.refresh();
      HM.emit('notification', n);
    });
    source.addEventListener('broadcast', (e) => {
      let data;
      try {
        data = JSON.parse(e.data);
      } catch {
        return;
      }
      if (data.event === 'drop_open') {
        HM.ui.toast(raw(html`<b>${t('Начался приём заявок на релиз')}</b><br>${data.title || ''}<br><a href="#/drops" class="text-accent font-bold">${t('Участвовать')}</a>`), 'info', 8000);
        if (HM.router.current.path === '/drops') HM.router.resolve();
      }
    });
    // Сервер сообщает, что сессия завершена (блокировка, смена пароля)
    source.addEventListener('logout', () => {
      disconnect();
      HM.state.user = null;
      HM.emit('auth:changed', null);
      HM.ui.warning(t('Сессия завершена. Войдите снова'));
    });
    source.onerror = () => {
      // Ответ 401/403 закрывает поток окончательно — переподключение не нужно
      if (source && source.readyState === EventSource.CLOSED) source = null;
    };
  }

  function disconnect() {
    if (source) source.close();
    source = null;
  }

  realtime.refreshCount = async () => {
    if (!HM.isLoggedIn()) return setCount(0);
    try {
      const { count } = await HM.api('/notifications/unread-count');
      setCount(count);
    } catch {
      /* не критично */
    }
  };

  HM.on('auth:changed', (user) => {
    const btn = document.getElementById('notif-btn');
    btn.classList.toggle('hidden', !user);
    ensureDropdown();
    if (user) {
      realtime.refreshCount();
      connect();
    } else {
      setCount(0);
      disconnect();
    }
  });
})();
