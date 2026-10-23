// reviews.js — отзывы на карточке товара: сводка, посадка по размеру, список, форма с фото
(function () {
  'use strict';

  const { html, raw, t } = HM;
  const reviews = (HM.reviews = {});

  const FIT_ICON = { small: 'fa-compress', true: 'fa-check', large: 'fa-expand' };
  const SAFE_IMG = /^\/uploads\/reviews\/[a-f0-9]{32}\.(jpg|png|webp)$/;

  function summaryHtml(s) {
    const max = Math.max(1, ...Object.values(s.distribution));
    return html`<div class="grid sm:grid-cols-[180px_1fr] gap-6 items-center">
      <div class="text-center">
        <div class="text-5xl font-black">${s.average ? s.average.toFixed(1) : '—'}</div>
        <div class="text-xl">${raw(HM.ui.stars(s.average))}</div>
        <div class="text-sm text-muted">${s.count} ${HM.plural(s.count, [t('отзыв'), t('отзыва'), t('отзывов')])}</div>
      </div>
      <div class="space-y-1">${[5, 4, 3, 2, 1].map((n) =>
        raw(html`<div class="flex items-center gap-2 text-sm"><span class="w-3">${n}</span><i class="fa-solid fa-star text-gold text-xs"></i>
          <div class="flex-1 h-2 rounded bg-line overflow-hidden"><div class="h-full bg-gold" style="width:${Math.round((s.distribution[n] / max) * 100)}%"></div></div>
          <span class="w-6 text-right text-muted">${s.distribution[n]}</span></div>`))}</div>
    </div>
    ${s.sizeFit ? raw(html`<div class="grid grid-cols-3 gap-2 mt-5">${['small', 'true', 'large'].map((k) =>
      raw(html`<div class="panel-2 p-2 text-center ${s.sizeFit.verdict === k ? 'ring-2 ring-accent' : ''}">
        <i class="fa-solid ${FIT_ICON[k]} ${s.sizeFit.verdict === k ? 'text-accent' : 'text-muted'}"></i>
        <div class="text-xs sm:text-sm font-semibold mt-1 break-words">${HM.label.sizeFit(k)}</div>
        <div class="text-xs text-muted">${Math.round((s.sizeFit.counts[k] / s.sizeFit.total) * 100)}%</div></div>`))}</div>`) : ''}`;
  }

  function reviewHtml(r, category) {
    return html`<article class="py-4 border-b border-line last:border-0">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1">
        ${raw(HM.ui.stars(r.rating))}
        <span class="font-semibold text-sm">${r.author}</span>
        <span class="text-xs text-muted">${HM.fmtDate(r.createdAt)}</span>
      </div>
      <div class="flex flex-wrap gap-2 mb-2">
        <span class="chip chip-muted"><i class="fa-solid ${FIT_ICON[r.sizeFit]}"></i> ${HM.label.sizeFit(r.sizeFit)}</span>
        ${r.size ? raw(html`<span class="chip chip-muted">${t('Размер')} ${HM.label.size(r.size, category)}</span>`) : ''}
      </div>
      ${r.comment ? raw(html`<p class="text-sm leading-relaxed whitespace-pre-line">${r.comment}</p>`) : ''}
      ${r.images.length ? raw(html`<div class="flex gap-2 mt-3 flex-wrap">${r.images.filter((src) => SAFE_IMG.test(src)).map((src) =>
        raw(html`<button class="w-20 h-20 rounded-lg overflow-hidden border border-line" data-photo="${src}"><img src="${src}" alt="${t('Фото из отзыва')}" class="w-full h-full object-cover" loading="lazy"></button>`))}</div>`) : ''}
    </article>`;
  }

  // Блок отзывов на карточке товара
  reviews.mount = async (container, product) => {
    const state = { page: 1, sort: 'new', photos: false };
    container.innerHTML = html`<div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 class="section-title">${t('Отзывы')}</h2>
        <div class="flex gap-2 items-center flex-wrap">
          <label class="checkbox text-sm"><input type="checkbox" data-photos>${t('С фото')}</label>
          <select class="select w-auto !min-h-[36px] text-sm" data-sort>
            <option value="new">${t('Сначала новые')}</option>
            <option value="rating_high">${t('Сначала положительные')}</option>
            <option value="rating_low">${t('Сначала отрицательные')}</option>
          </select>
          <span data-write></span>
        </div>
      </div>
      <div class="grid lg:grid-cols-[360px_1fr] gap-6 items-start">
        <div class="panel p-5" data-summary>${raw(HM.ui.skeletonLines(5))}</div>
        <div class="panel px-5" data-list>${raw(HM.ui.skeletonLines(4))}</div>
      </div>`;

    async function load() {
      try {
        const data = await HM.api(`/products/${product.id}/reviews` + HM.toQuery(state));
        container.querySelector('[data-summary]').innerHTML = summaryHtml(data.summary);
        container.querySelector('[data-list]').innerHTML = data.items.length
          ? data.items.map((r) => reviewHtml(r, product.category)).join('') + `<div class="pb-4">${HM.ui.pagination(data.page, data.pages)}</div>`
          : HM.ui.empty('fa-comment', t('Отзывов пока нет'), t('Отзыв может оставить покупатель, получивший товар.'));
      } catch (err) {
        container.querySelector('[data-list]').innerHTML = HM.ui.errorState(err);
      }
    }

    // Кнопка «Оставить отзыв» — только если сервер подтверждает право
    if (HM.isLoggedIn()) {
      HM.api('/reviews/eligibility/' + product.id)
        .then((e) => {
          if (!e.canReview) return;
          const slot = container.querySelector('[data-write]');
          slot.innerHTML = html`<button class="btn btn-primary btn-sm"><i class="fa-regular fa-star"></i> ${t('Оставить отзыв')}</button>`;
          slot.querySelector('button').addEventListener('click', () => reviews.openForm(product.id, product.title, () => {
            slot.innerHTML = '';
            state.page = 1;
            load();
          }));
        })
        .catch(() => {});
    }

    container.querySelector('[data-sort]').addEventListener('change', (e) => {
      state.sort = e.target.value;
      state.page = 1;
      load();
    });
    container.querySelector('[data-photos]').addEventListener('change', (e) => {
      state.photos = e.target.checked || undefined;
      state.page = 1;
      load();
    });
    container.addEventListener('click', (e) => {
      const p = e.target.closest('[data-page]');
      if (p && !p.disabled) {
        state.page = Number(p.dataset.page);
        load();
      }
      const photo = e.target.closest('[data-photo]');
      if (photo && SAFE_IMG.test(photo.dataset.photo)) {
        HM.ui.modal({ title: t('Фото из отзыва'), size: 'xl', body: html`<img src="${photo.dataset.photo}" alt="" class="w-full rounded-xl">` });
      }
    });
    load();
  };

  // Форма отзыва (открывается с карточки товара и из «Моих заказов»)
  reviews.openForm = async (productId, title, onDone) => {
    let elig;
    try {
      elig = await HM.api('/reviews/eligibility/' + productId);
    } catch (err) {
      return HM.ui.apiError(err);
    }
    if (!elig.canReview) return HM.ui.info(t(elig.reason));
    const rules = HM.state.meta.rules;
    const m = HM.ui.modal({
      title: t('Отзыв о товаре'),
      size: 'md',
      body: html`<form class="space-y-4" data-review-form novalidate>
        <div class="text-sm text-muted">${title}${elig.size ? ' · ' + t('размер') + ' ' + elig.size : ''}</div>
        <div><div class="label">${t('Оценка')}</div>
          <div class="flex gap-1 text-3xl" data-stars role="radiogroup" aria-label="${t('Оценка')}">${[1, 2, 3, 4, 5].map((n) =>
            raw(html`<button type="button" class="text-line hover:text-gold" data-star="${n}" aria-label="${n}">★</button>`))}</div></div>
        <div><div class="label">${t('Как сидит по размеру?')}</div>
          <div class="grid grid-cols-3 gap-2">${['small', 'true', 'large'].map((k) =>
            raw(html`<label class="panel-2 p-2 text-center cursor-pointer has-[:checked]:ring-2 has-[:checked]:ring-accent">
              <input type="radio" name="sizeFit" value="${k}" class="sr-only" ${k === 'true' ? 'checked' : ''}>
              <i class="fa-solid ${FIT_ICON[k]} text-accent"></i><div class="text-sm font-semibold">${HM.label.sizeFit(k)}</div></label>`))}</div></div>
        <div><label class="label" for="rv-comment">${t('Комментарий')}</label>
          <textarea id="rv-comment" name="comment" class="textarea" maxlength="${rules.REVIEW_MAX_LENGTH}" placeholder="${t('Качество, посадка, материал…')}"></textarea>
          <div class="text-xs text-muted text-right" data-counter>0 / ${rules.REVIEW_MAX_LENGTH}</div></div>
        <div><label class="label" for="rv-photos">${t('Фото (до {n}, JPEG/PNG/WebP, до 10 МБ)', { n: rules.REVIEW_MAX_IMAGES })}</label>
          <input id="rv-photos" type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple class="text-sm">
          <div class="flex gap-2 mt-2 flex-wrap" data-previews></div></div>
        <button class="btn btn-primary btn-block">${t('Опубликовать отзыв')}</button>
      </form>`,
    });
    const form = m.root.querySelector('[data-review-form]');
    let rating = 0;
    const paint = (n) =>
      HM.qsa('[data-star]', form).forEach((b) => {
        b.classList.toggle('text-gold', Number(b.dataset.star) <= n);
        b.classList.toggle('text-line', Number(b.dataset.star) > n);
      });
    form.querySelector('[data-stars]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-star]');
      if (!b) return;
      rating = Number(b.dataset.star);
      paint(rating);
    });
    const textarea = form.querySelector('textarea');
    textarea.addEventListener('input', () => {
      form.querySelector('[data-counter]').textContent = `${textarea.value.length} / ${rules.REVIEW_MAX_LENGTH}`;
    });
    const fileInput = form.querySelector('[type=file]');
    fileInput.addEventListener('change', () => {
      const box = form.querySelector('[data-previews]');
      box.innerHTML = '';
      const files = Array.from(fileInput.files);
      if (files.length > rules.REVIEW_MAX_IMAGES) {
        HM.ui.warning(t('Не больше {n} фото', { n: rules.REVIEW_MAX_IMAGES }));
        fileInput.value = '';
        return;
      }
      for (const f of files) {
        if (f.size > rules.UPLOAD_MAX_BYTES) {
          HM.ui.warning(t('Файл {name} больше 10 МБ', { name: f.name }));
          fileInput.value = '';
          box.innerHTML = '';
          return;
        }
        const img = document.createElement('img');
        img.className = 'w-16 h-16 object-cover rounded-lg border border-line';
        img.src = URL.createObjectURL(f);
        img.onload = () => URL.revokeObjectURL(img.src);
        box.appendChild(img);
      }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!rating) return HM.ui.warning(t('Поставьте оценку от 1 до 5'));
      const fd = new FormData();
      fd.append('productId', productId);
      fd.append('rating', String(rating));
      fd.append('sizeFit', form.querySelector('[name=sizeFit]:checked').value);
      fd.append('comment', textarea.value.trim());
      for (const f of fileInput.files) fd.append('images', f);
      await HM.ui.withLoading(e.submitter, async () => {
        try {
          await HM.api('/reviews', { method: 'POST', form: fd });
          m.close();
          HM.ui.success(t('Спасибо! Отзыв опубликован'));
          if (onDone) onDone();
        } catch (err) {
          HM.ui.apiError(err);
        }
      });
    });
  };
})();
