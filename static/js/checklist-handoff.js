/**
 * CHECKLIST-01: preview + handoff from the free site checklist to Event App.
 * Does not change localStorage progress of the public page.
 */
(function () {
  'use strict';

  var STORAGE_IDEMPOTENCY = 'mw_checklist_import_idempotency';

  function csrfToken() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') || '' : '';
  }

  function wishedIds() {
    var ids = [];
    document.querySelectorAll('.wake-checklist__checkbox').forEach(function (cb) {
      if (cb.checked && cb.id) ids.push(cb.id);
    });
    return ids;
  }

  function newIdempotencyKey() {
    return 'site-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function idempotencyKey() {
    try {
      var existing = sessionStorage.getItem(STORAGE_IDEMPOTENCY);
      if (existing) return existing;
      var created = newIdempotencyKey();
      sessionStorage.setItem(STORAGE_IDEMPOTENCY, created);
      return created;
    } catch (e) {
      return newIdempotencyKey() + '-fallback';
    }
  }

  function releaseIdempotencyKey() {
    try {
      sessionStorage.removeItem(STORAGE_IDEMPOTENCY);
    } catch (e) {
      /* ignore quota / private mode */
    }
  }

  function $(id) {
    return document.getElementById(id);
  }

  function setError(message) {
    var el = $('checklist-handoff-error');
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = message;
  }

  function openModal() {
    var modal = $('checklist-handoff');
    if (modal) modal.hidden = false;
  }

  function closeModal() {
    var modal = $('checklist-handoff');
    if (modal) modal.hidden = true;
    setError('');
  }

  function renderPreview(data) {
    var summary = $('checklist-handoff-summary');
    var list = $('checklist-handoff-list');
    if (summary) {
      summary.textContent =
        'Будет передано пунктов: ' + data.item_count +
        '. Отмечено как пожелания: ' + data.wished_count +
        '. Версия каталога: ' + data.version + '.';
    }
    if (!list) return;
    list.innerHTML = '';
    (data.items || []).forEach(function (item) {
      var li = document.createElement('li');
      li.textContent = (item.wished ? '☑ ' : '☐ ') + item.title;
      list.appendChild(li);
    });
  }

  function postJson(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': csrfToken()
      },
      credentials: 'same-origin',
      body: JSON.stringify(body)
    }).then(function (resp) {
      return resp.json().then(function (data) {
        return { ok: resp.ok, status: resp.status, data: data };
      });
    });
  }

  function startPreview() {
    setError('');
    openModal();
    postJson('/api/checklist-org/preview', { wished_item_ids: wishedIds() })
      .then(function (result) {
        if (!result.ok) {
          setError('Не удалось подготовить предпросмотр.');
          return;
        }
        renderPreview(result.data);
      })
      .catch(function () {
        setError('Не удалось подготовить предпросмотр.');
      });
  }

  function confirmHandoff() {
    var btn = $('checklist-handoff-confirm');
    if (btn) btn.disabled = true;
    setError('');
    postJson('/api/checklist-org/imports', {
      wished_item_ids: wishedIds(),
      idempotency_key: idempotencyKey()
    })
      .then(function (result) {
        if (!result.ok) {
          setError((result.data && result.data.error) || 'Кабинет соревнований недоступен. Чек-лист на сайте сохранён.');
          return;
        }
        if (result.data && result.data.redirect_url) {
          // Ключ принадлежит одному будущему соревнованию. Повтор до редиректа
          // использует тот же ключ; следующее создание получает новый ключ.
          releaseIdempotencyKey();
          window.location.href = result.data.redirect_url;
          return;
        }
        setError('Кабинет соревнований не вернул адрес перехода.');
      })
      .catch(function () {
        setError('Кабинет соревнований недоступен. Чек-лист на сайте сохранён.');
      })
      .then(function () {
        if (btn) btn.disabled = false;
      });
  }

  function init() {
    document.querySelectorAll('.js-checklist-create-event').forEach(function (btn) {
      btn.addEventListener('click', startPreview);
    });
    var cancel = $('checklist-handoff-cancel');
    var confirm = $('checklist-handoff-confirm');
    if (cancel) cancel.addEventListener('click', closeModal);
    if (confirm) confirm.addEventListener('click', confirmHandoff);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
