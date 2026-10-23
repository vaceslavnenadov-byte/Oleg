// core.js — общее ядро: состояние, запросы к API, экранирование, форматирование, перевод, события
(function () {
  'use strict';

  const HM = (window.HM = window.HM || {});

  // ---------- Глобальное состояние ----------
  HM.state = {
    user: null, // текущий пользователь или null (гость)
    meta: null, // справочники с сервера (/api/meta)
    teams: [], // все команды
    cartCount: 0,
    notifCount: 0,
    favorites: new Set(), // id избранных товаров
  };

  // ---------- Шина событий ----------
  const listeners = {};
  HM.on = (event, fn) => {
    (listeners[event] = listeners[event] || []).push(fn);
  };
  HM.emit = (event, data) => {
    (listeners[event] || []).forEach((fn) => {
      try {
        fn(data);
      } catch (err) {
        console.error(err);
      }
    });
  };

  // ---------- Безопасное хранилище настроек ----------
  HM.storage = {
    get(key, fallback = null) {
      try {
        const v = localStorage.getItem('hm_' + key);
        return v === null ? fallback : JSON.parse(v);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem('hm_' + key, JSON.stringify(value));
      } catch {
        /* приватный режим — настройки просто не сохраняются */
      }
    },
  };

  // ---------- Перевод интерфейса (RU / EN) ----------
  // Ключ — русский текст; если перевода нет, показывается русский
  HM.i18n = { lang: HM.storage.get('lang', 'ru'), en: {} };
  HM.t = (text, vars) => {
    let s = HM.i18n.lang === 'en' && HM.i18n.en[text] ? HM.i18n.en[text] : text;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(v);
    return s;
  };

  // ---------- Экранирование HTML ----------
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
  HM.esc = (value) => (value === null || value === undefined ? '' : String(value).replace(/[&<>"'`]/g, (c) => ESC[c]));

  // Шаблонная функция: подставляемые значения экранируются автоматически.
  // Уже готовый HTML передаётся через HM.raw(...)
  class RawHtml {
    constructor(html) {
      this.html = html;
    }
  }
  HM.raw = (html) => new RawHtml(html);
  HM.html = (strings, ...values) =>
    strings.reduce((out, str, i) => {
      if (i === 0) return str;
      const v = values[i - 1];
      let piece;
      if (v instanceof RawHtml) piece = v.html;
      else if (Array.isArray(v)) piece = v.map((x) => (x instanceof RawHtml ? x.html : HM.esc(x))).join('');
      else piece = HM.esc(v);
      return out + piece + str;
    }, '');

  // ---------- Форматирование ----------
  HM.fmtPrice = (n) => {
    const locale = HM.i18n.lang === 'en' ? 'en-US' : 'ru-RU';
    return new Intl.NumberFormat(locale).format(Math.round(Number(n) || 0)) + ' ₽';
  };
  HM.fmtNumber = (n) => new Intl.NumberFormat(HM.i18n.lang === 'en' ? 'en-US' : 'ru-RU').format(Number(n) || 0);
  HM.fmtDate = (d, withTime = false) => {
    if (!d) return '';
    const opts = { day: 'numeric', month: 'long', year: 'numeric' };
    if (withTime) Object.assign(opts, { hour: '2-digit', minute: '2-digit' });
    return new Date(d).toLocaleString(HM.i18n.lang === 'en' ? 'en-US' : 'ru-RU', opts);
  };
  // Склонение: plural(5, ['товар','товара','товаров'])
  HM.plural = (n, forms) => {
    if (HM.i18n.lang === 'en') return n === 1 ? forms[0] : forms[2];
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5) return forms[1];
    if (b === 1) return forms[0];
    return forms[2];
  };

  HM.debounce = (fn, ms = 300) => {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  };

  HM.qs = (sel, root = document) => root.querySelector(sel);
  HM.qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // ---------- Запросы к API ----------
  class ApiError extends Error {
    constructor(status, message, data) {
      super(message);
      this.status = status;
      this.data = data;
    }
  }
  HM.ApiError = ApiError;

  // HM.api('/products', { method: 'POST', body: {...} }) или { form: FormData }
  HM.api = async (path, { method = 'GET', body, form, signal } = {}) => {
    const headers = { Accept: 'application/json' };
    // Служебный заголовок — защита от CSRF (сервер отклоняет изменяющие запросы без него)
    if (method !== 'GET') headers['X-Requested-With'] = 'HoopMarket';
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch('/api' + path, { method, headers, body: payload, credentials: 'same-origin', signal });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new ApiError(0, HM.t('Нет связи с сервером. Проверьте подключение'));
    }
    let data = null;
    const text = await res.text();
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const message = (data && data.error) || HM.t('Ошибка сервера') + ` (${res.status})`;
      const error = new ApiError(res.status, HM.t(message), data);
      // Сессия истекла или завершена — сбрасываем пользователя
      if (res.status === 401 && HM.state.user && !path.startsWith('/auth/login')) {
        HM.state.user = null;
        HM.emit('auth:changed', null);
      }
      throw error;
    }
    return data;
  };

  // Строка запроса из объекта (пустые значения пропускаются)
  HM.toQuery = (params) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params || {})) {
      if (v === undefined || v === null || v === '' || v === false) continue;
      sp.set(k, Array.isArray(v) ? v.join(',') : String(v));
    }
    const s = sp.toString();
    return s ? '?' + s : '';
  };

  // ---------- Справочники ----------
  HM.loadMeta = async () => {
    const [meta, teams] = await Promise.all([HM.api('/meta'), HM.api('/teams')]);
    HM.state.meta = meta;
    HM.state.teams = teams.teams;
    return meta;
  };

  HM.label = {
    category: (c) => HM.t((HM.state.meta && HM.state.meta.categories[c] && HM.state.meta.categories[c].label) || c),
    sub: (c, s) => {
      const cat = HM.state.meta && HM.state.meta.categories[c];
      return HM.t((cat && cat.sub[s]) || s);
    },
    edition: (e) => (HM.state.meta && HM.state.meta.editions[e] ? HM.state.meta.editions[e].label : e),
    kit: (k) => HM.t((HM.state.meta && HM.state.meta.kits[k]) || k),
    gender: (g) => HM.t((HM.state.meta && HM.state.meta.genders[g]) || g),
    condition: (c) => HM.t((HM.state.meta && HM.state.meta.conditions[c]) || c),
    status: (s) => HM.t((HM.state.meta && HM.state.meta.orderStatuses[s]) || s),
    sizeFit: (f) => HM.t((HM.state.meta && HM.state.meta.sizeFit[f]) || f),
    // Размер кроссовок показываем с префиксом US
    size: (size, category) => (category === 'sneakers' || (/^\d+(\.5)?$/.test(size) && Number(size) < 20) ? 'US ' + size : size),
  };

  HM.isLoggedIn = () => !!HM.state.user;
  HM.isAdmin = () => !!HM.state.user && HM.state.user.role === 'admin';
})();
