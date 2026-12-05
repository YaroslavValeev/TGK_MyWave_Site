/**
 * Club Box install wizard — пошаговая модалка (UX как запись).
 * Секреты не отправляются на сервер: только скачивание club.yaml / .env / SETUP_REPORT.md.
 */
(function () {
  'use strict';

  const STATUS_MARK = { supported: 'работает', partial: 'частично', planned: 'в планах' };
  const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const DAY_ALIASES = { пн: 0, вт: 1, ср: 2, чт: 3, пт: 4, сб: 5, вс: 6 };
  const CONTENT = {
    smmplanner: 'SMMplanner',
    telegram: 'Telegram-канал',
    vk: 'ВКонтакте',
  };
  const SECTIONS = { shop: 'Магазин', blog: 'Блог', reviews: 'Отзывы', contacts: 'Контакты' };

  const state = {
    step: 0,
    catalogs: null,
    selected: [],
    club: {},
    location: {},
    groupParams: {},
    schedule: {},
    contacts: {},
    siteSections: { shop: true, blog: true, reviews: true, contacts: true },
    contentProviders: [],
    secrets: {},
    secretExtras: {},
  };

  let UI = {};

  function dataUrl(name) {
    const base = (document.body.dataset.cbwDataBase || '/static/club_box_wizard/data').replace(/\/$/, '');
    return `${base}/${name}.json`;
  }

  async function loadCatalogs() {
    const [disciplines, integrations] = await Promise.all([
      fetch(dataUrl('disciplines')).then((r) => r.json()),
      fetch(dataUrl('integrations')).then((r) => r.json()),
    ]);
    const groups = {};
    (disciplines.groups || []).forEach((g) => { groups[g.id] = g; });
    state.catalogs = {
      groups,
      disciplines: disciplines.disciplines || [],
      integrations: integrations.integrations || [],
    };
  }

  function groupsFor(selected) {
    const chosen = new Set(selected.map((id) => state.catalogs.disciplines.find((d) => d.id === id).group));
    return Object.keys(state.catalogs.groups).filter((g) => chosen.has(g));
  }

  function integrationsFor(selected, providers) {
    const groups = new Set(groupsFor(selected));
    const wanted = new Set((providers || []).map((p) => `content:${p}`));
    return state.catalogs.integrations.filter((item) => {
      const req = item.required_for;
      const reqs = typeof req === 'string' ? [req] : (req || []);
      return reqs.some((r) => r === 'always' || groups.has(r) || wanted.has(r));
    });
  }

  function unsupportedNotes(selected) {
    return selected.map((id) => {
      const d = state.catalogs.disciplines.find((x) => x.id === id);
      if (d.status === 'planned') return `${d.title}: пока нет движка записи Club Box v1`;
      if (d.status === 'partial') return `${d.title}: ${d.status_note || 'частичная поддержка'}`;
      return null;
    }).filter(Boolean);
  }

  function parseDays(text) {
    const raw = (text || '').trim().toLowerCase();
    if (!raw || raw === 'все' || raw === 'all') return [0, 1, 2, 3, 4, 5, 6];
    const out = new Set();
    raw.split(/[,\s;]+/).filter(Boolean).forEach((part) => {
      if (part.includes('-')) {
        const [a, b] = part.split('-');
        const i = DAY_ALIASES[a.slice(0, 2)];
        const j = DAY_ALIASES[b.slice(0, 2)];
        if (i == null || j == null) throw new Error('Дни: пн-пт или ср,сб,вс');
        if (i <= j) for (let n = i; n <= j; n++) out.add(n);
        else {
          for (let n = i; n < 7; n++) out.add(n);
          for (let n = 0; n <= j; n++) out.add(n);
        }
      } else {
        const i = DAY_ALIASES[part.slice(0, 2)];
        if (i == null) throw new Error('Дни: пн-пт или ср,сб,вс');
        out.add(i);
      }
    });
    return [...out].sort();
  }

  function generateSlots(start, end, step) {
    const toMin = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    let a = toMin(start);
    const b = toMin(end);
    if (!(b > a) || step <= 0) throw new Error('Конец позже начала, шаг > 0');
    const slots = [];
    while (a + step <= b) {
      slots.push(`${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`);
      a += step;
    }
    return slots;
  }

  function slugify(name) {
    const map = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
    return (name || '').toLowerCase().split('').map((ch) => map[ch] || ch).join('')
      .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'club';
  }

  function envQuote(v) {
    if (v === '' || /^[A-Za-z0-9_@%+=:,./\\-]*$/.test(v)) return v;
    return `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }

  function genSecret(kind) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = new Uint8Array(kind === 'password' ? 16 : 36);
    crypto.getRandomValues(bytes);
    if (kind === 'password') return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function validate(name, raw) {
    const v = (raw || '').trim();
    if (name === 'nonempty') return v ? { ok: true, value: v } : { ok: false, message: 'Поле не может быть пустым.' };
    if (name === 'min8') return v.length >= 8 ? { ok: true, value: v } : { ok: false, message: 'Минимум 8 символов.' };
    if (name === 'min16') return v.length >= 16 ? { ok: true, value: v } : { ok: false, message: 'Минимум 16 символов.' };
    if (name === 'digits') return /^\d+$/.test(v.replace(/^-/, '')) ? { ok: true, value: v.replace(/^-/, '') } : { ok: false, message: 'Только цифры.' };
    if (name === 'hostname') {
      const h = v.replace(/^https?:\/\//, '').replace(/\/$/, '').toLowerCase();
      return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{2,5})?$/.test(h) ? { ok: true, value: h } : { ok: false, message: 'Без http://, напр. localhost:5000' };
    }
    if (name === 'url') {
      try {
        const u = new URL(v);
        if (!/^https?:$/.test(u.protocol)) throw 0;
        return { ok: true, value: v.replace(/\/$/, '') };
      } catch {
        return { ok: false, message: 'Нужен адрес с http:// или https://' };
      }
    }
    if (name === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? { ok: true, value: v } : { ok: false, message: 'Неверная почта' };
    if (name === 'phone') {
      let p = v.replace(/[\s()\-]/g, '');
      if (p.length === 11 && p.startsWith('8')) p = '+7' + p.slice(1);
      if (p.length === 11 && p.startsWith('7')) p = '+' + p;
      return /^\+\d{10,15}$/.test(p) ? { ok: true, value: p } : { ok: false, message: 'Формат +79991234567' };
    }
    if (name === 'clock') {
      let t = v;
      if (/^\d:\d{2}$/.test(t)) t = '0' + t;
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? { ok: true, value: t } : { ok: false, message: 'ЧЧ:ММ' };
    }
    if (name === 'spreadsheet_id') {
      const m = v.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
      const id = m ? m[1] : v;
      return /^[A-Za-z0-9_-]{30,60}$/.test(id)
        ? { ok: true, value: id, message: 'ID таблицы определён.' }
        : { ok: false, message: 'Вставьте ссылку на Google Таблицу целиком.' };
    }
    if (name === 'calendar_id') {
      return (v === 'primary' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
        ? { ok: true, value: v }
        : { ok: false, message: 'ID календаря как email@group.calendar.google.com' };
    }
    if (name === 'telegram_token') {
      return /^\d{6,12}:[A-Za-z0-9_-]{30,}$/.test(v)
        ? { ok: true, value: v }
        : { ok: false, message: 'Токен вида 123456789:AAE… из @BotFather' };
    }
    if (name === 'telegram_chat_id') {
      return /^-?\d{5,15}$/.test(v) ? { ok: true, value: v } : { ok: false, message: 'Числовой ID чата' };
    }
    if (name === 'telegram_channel') {
      let c = v;
      if (c && !c.startsWith('@') && !c.startsWith('-') && /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(c)) c = '@' + c;
      return /^(@[A-Za-z][A-Za-z0-9_]{4,31}|-100\d{5,})$/.test(c)
        ? { ok: true, value: c }
        : { ok: false, message: '@channel или -100…' };
    }
    if (name === 'service_account_json') {
      // В браузере путь к файлу хоста недоступен — принимаем как «позже» или имя-напоминание.
      return v
        ? { ok: true, value: v, message: 'Путь сохраните на своём ПК; JSON в веб-мастер не загружается (безопасность).' }
        : { ok: false, message: 'Укажите путь, куда положите JSON, например C:/ClubBox/secrets/sa.json' };
    }
    return { ok: true, value: v };
  }

  function buildClubYaml() {
    const selected = state.selected;
    const groups = groupsFor(selected);
    const mods = { booking_boat: groups.includes('boat'), projects: false };
    Object.keys(SECTIONS).forEach((k) => { mods[k] = !!state.siteSections[k]; });
    const clubId = slugify(state.club.name);
    const data = {
      version: 1,
      club: {
        id: clubId,
        name: state.club.name,
        timezone: state.club.timezone || 'Europe/Moscow',
        default_locale: 'ru',
        powered_by_mywave: true,
      },
      branding: {
        brand_name: state.club.name,
        primary_color: '#35C0CD',
        secondary_color: '#111111',
      },
      location: {
        name: state.location.name || state.club.name,
        address: state.location.address || '',
        map_url: state.location.map_url || '',
      },
      staff: [{ id: 'admin_1', role: 'admin', full_name: 'Администратор', active: true }],
      pricing: { currency: 'RUB', services: [] },
      services_catalog: [],
      schedules: { weekly: state.schedule.weekly || {}, overrides: [] },
      commercial_booking: { enabled: false, provider: 'site_internal' },
      telegram: {
        enabled: !!state.secrets.TELEGRAM_BOT_TOKEN,
        bot_username: '',
        admin_chat_id: '',
        public_contact: state.contacts.telegram || '',
      },
      legal: { legal_name: '', inn: '', offer_url: '', privacy_url: '' },
      contacts: {
        phone: state.contacts.phone || '',
        email: state.contacts.email || '',
        telegram: state.contacts.telegram || '',
        website: '',
        socials: [],
      },
      cancellation_rules: {
        cancellation_window_hours: 24,
        reschedule_window_hours: 24,
        no_show: 'charge',
        bad_weather: 'reschedule',
      },
      modules: mods,
      content_pipeline: {
        enabled: state.contentProviders.length > 0,
        providers: state.contentProviders,
      },
      selection: { wizard_version: 1, disciplines: selected, groups },
    };
    if (groups.includes('boat')) {
      const bp = state.groupParams.boat || {};
      data.boats = [{
        id: 'boat_1',
        name: bp.boat_name || 'Main Boat',
        active: true,
        slot_minutes: Number(bp.slot_minutes || 30),
        ride_minutes: Number(bp.ride_minutes || 25),
      }];
      data.booking = { hero_service: 'boat' };
    }
    selected.forEach((sid) => {
      const d = state.catalogs.disciplines.find((x) => x.id === sid);
      const g = state.catalogs.groups[d.group];
      const price = Number((state.groupParams[d.group] || {}).price_rub || 0);
      data.pricing.services.push({ id: sid, name: d.title, price, active: true });
      data.services_catalog.push({
        id: sid, module: g.engine_module, discipline: sid, title: d.title, active: true, status: d.status,
      });
    });
    return data;
  }

  function toYaml(obj, indent) {
    indent = indent || 0;
    const pad = '  '.repeat(indent);
    if (obj === null || obj === undefined) return 'null';
    if (typeof obj === 'boolean' || typeof obj === 'number') return String(obj);
    if (typeof obj === 'string') {
      if (obj === '' || /[:#\n"'{}[\],&*?|>!%@`]/.test(obj) || /^\s|\s$/.test(obj)) {
        return JSON.stringify(obj);
      }
      return obj;
    }
    if (Array.isArray(obj)) {
      if (!obj.length) return '[]';
      return obj.map((item) => {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          const keys = Object.keys(item);
          if (!keys.length) return `${pad}- {}`;
          const lines = [`${pad}- ${keys[0]}: ${toYaml(item[keys[0]], 0)}`];
          keys.slice(1).forEach((k) => {
            const val = item[k];
            if (val !== null && typeof val === 'object') {
              lines.push(`${pad}  ${k}:`);
              lines.push(toYaml(val, indent + 2));
            } else {
              lines.push(`${pad}  ${k}: ${toYaml(val, 0)}`);
            }
          });
          return lines.join('\n');
        }
        return `${pad}- ${toYaml(item, 0)}`;
      }).join('\n');
    }
    const keys = Object.keys(obj);
    if (!keys.length) return '{}';
    return keys.map((k) => {
      const val = obj[k];
      if (val !== null && typeof val === 'object') {
        const nested = toYaml(val, indent + 1);
        if (nested === '{}' || nested === '[]') return `${pad}${k}: ${nested}`;
        return `${pad}${k}:\n${nested}`;
      }
      return `${pad}${k}: ${toYaml(val, 0)}`;
    }).join('\n');
  }

  function dumpYaml(data) {
    return (
      '# Сгенерировано веб-мастером Club Box. Секреты — только в .env.\n' +
      '# Проверка: python scripts/validate.py club.yaml\n\n' +
      toYaml(data) + '\n'
    );
  }

  function renderEnv(items) {
    const lines = [
      '# Сгенерировано веб-мастером Club Box. НЕ коммитьте.',
      '',
      '# --- Канон Club Box ---',
      'APP_ENV=local',
      'CLUB_BOX_MODE=1',
      'CLUB_CONFIG_PATH=/etc/mywave/club.yaml',
      'CLUB_SCHEMA_PATH=/etc/mywave/club.schema.json',
      'CLUB_CONFIG_VALIDATE=1',
      'HERO_BOOKING_EXTERNAL_URL=',
    ];
    items.forEach((item) => {
      const suffix = item.runtime === 'active' ? '' : ' [пока не в Club Box v1]';
      lines.push('', `# --- ${item.title}${suffix} ---`);
      (item.fields || []).forEach((f) => {
        const val = state.secrets[f.env];
        if (val) lines.push(`${f.env}=${envQuote(val)}`);
        else lines.push(`# ${f.env}=   # заполнить позже: ${f.label}`);
      });
    });
    return lines.join('\n') + '\n';
  }

  function renderReport(items) {
    const lines = ['# Отчёт установки Club Box', '', `Клуб: **${state.club.name}**`, '', '## Дисциплины'];
    state.selected.forEach((id) => {
      const d = state.catalogs.disciplines.find((x) => x.id === id);
      lines.push(`- ${d.title} — ${STATUS_MARK[d.status]}`);
    });
    const notes = unsupportedNotes(state.selected);
    if (notes.length) {
      lines.push('', '### Ограничения', ...notes.map((n) => `- ${n}`));
    }
    lines.push('', '## Секреты');
    items.forEach((item) => {
      lines.push(`### ${item.title}`);
      (item.fields || []).forEach((f) => {
        lines.push(state.secrets[f.env] ? `- [x] \`${f.env}\`` : `- [ ] \`${f.env}\` — ${f.label}`);
      });
    });
    lines.push(
      '',
      '## Дальше',
      '1. `python scripts/validate.py club.yaml`',
      '2. Google JSON положите по пути из `.env` (`GOOGLE_SA_HOST_PATH`) — см. `docs/GOOGLE_SETUP_CLUB_B.md`',
      '3. `docker compose -f docker-compose.yml -f docker-compose.google.yml up -d`',
      '',
    );
    return lines.join('\n');
  }

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function openModal() {
    const m = UI.root;
    if (!m) return;
    m.classList.remove('hidden');
    m.classList.add('show');
    m.style.setProperty('display', 'flex', 'important');
    state.step = 0;
    render();
  }

  function closeModal() {
    const m = UI.root;
    if (!m) return;
    m.classList.add('hidden');
    m.classList.remove('show');
    m.style.display = 'none';
  }

  function setBody(html) {
    UI.body.innerHTML = html;
  }

  function bindActions(handlers) {
    UI.actions.innerHTML = '';
    (handlers || []).forEach((h) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = h.back ? 'btn-back-step' : 'btn btn-primary';
      btn.textContent = h.label;
      btn.addEventListener('click', h.onClick);
      UI.actions.appendChild(btn);
    });
  }

  function stepTitle(n, total, title) {
    UI.title.textContent = title;
    UI.progress.textContent = `Шаг ${n} / ${total} — Club Box`;
  }

  const TOTAL = 7;

  function render() {
    const steps = [
      renderDisciplines,
      renderBasics,
      renderParams,
      renderSchedule,
      renderExtras,
      renderSecrets,
      renderDone,
    ];
    steps[state.step]();
  }

  function renderDisciplines() {
    stepTitle(1, TOTAL, 'Что есть в клубе?');
    const q = (UI._discQuery || '').toLowerCase();
    const list = state.catalogs.disciplines.filter((d) => {
      if (!q) return true;
      const hay = [d.title, d.id, ...(d.search || [])].join(' ').toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
    setBody(`
      <p class="cbw-help">Отметьте дисциплины галочками — любая комбинация. Поиск по словам (лебёдка, катер…).</p>
      <input class="cbw-search" id="cbwSearch" type="search" placeholder="Поиск…" value="${UI._discQuery || ''}">
      <ul class="cbw-list" id="cbwDiscList">
        ${list.map((d) => `
          <li data-id="${d.id}">
            <input type="checkbox" ${state.selected.includes(d.id) ? 'checked' : ''} aria-label="${d.title}">
            <div>
              <div><strong>${d.title}</strong> <span class="cbw-status">[${STATUS_MARK[d.status]}]</span></div>
            </div>
          </li>`).join('')}
      </ul>
      <div id="cbwDiscNotes"></div>
    `);
    const notes = unsupportedNotes(state.selected);
    const notesEl = document.getElementById('cbwDiscNotes');
    if (notes.length) {
      notesEl.innerHTML = `<div class="cbw-note warn"><strong>Важно:</strong><ul>${notes.map((n) => `<li>${n}</li>`).join('')}</ul></div>`;
    }
    document.getElementById('cbwSearch').addEventListener('input', (e) => {
      UI._discQuery = e.target.value;
      renderDisciplines();
    });
    document.getElementById('cbwDiscList').addEventListener('click', (e) => {
      const li = e.target.closest('li[data-id]');
      if (!li) return;
      const id = li.dataset.id;
      const i = state.selected.indexOf(id);
      if (i >= 0) state.selected.splice(i, 1);
      else state.selected.push(id);
      renderDisciplines();
    });
    bindActions([
      {
        label: 'Далее',
        onClick: () => {
          if (!state.selected.length) {
            alert('Выберите хотя бы одну дисциплину.');
            return;
          }
          state.step = 1;
          render();
        },
      },
    ]);
  }

  function fieldHtml(id, label, value, help, example, type) {
    return `
      <div class="cbw-field">
        <label for="${id}">${label}</label>
        ${help ? `<p class="cbw-help">${help}</p>` : ''}
        ${example ? `<p class="cbw-example">Пример: ${example}</p>` : ''}
        <input id="${id}" type="${type || 'text'}" value="${value || ''}">
        <div class="cbw-error" id="${id}Err"></div>
      </div>`;
  }

  function renderBasics() {
    stepTitle(2, TOTAL, 'О клубе');
    setBody(
      fieldHtml('cbwName', 'Название клуба', state.club.name || '', 'Так клуб будет называться на сайте.', 'Wake Club Нева') +
      fieldHtml('cbwTz', 'Часовой пояс', state.club.timezone || 'Europe/Moscow', 'Для Москвы/СПб оставьте как есть.', 'Europe/Moscow') +
      fieldHtml('cbwAddr', 'Адрес / место', state.location.address || '', 'Где вас найти.', 'Санкт-Петербург…') +
      fieldHtml('cbwMap', 'Ссылка на карту', state.location.map_url || '', 'Можно пропустить.', 'https://yandex.ru/maps/…', 'url'),
    );
    bindActions([
      { label: '← Назад', back: true, onClick: () => { state.step = 0; render(); } },
      {
        label: 'Далее',
        onClick: () => {
          const name = document.getElementById('cbwName').value.trim();
          if (!name) { document.getElementById('cbwNameErr').textContent = 'Укажите название.'; return; }
          state.club = { name, timezone: document.getElementById('cbwTz').value.trim() || 'Europe/Moscow' };
          state.location = {
            name,
            address: document.getElementById('cbwAddr').value.trim(),
            map_url: document.getElementById('cbwMap').value.trim(),
          };
          state.step = 2;
          render();
        },
      },
    ]);
  }

  function renderParams() {
    stepTitle(3, TOTAL, 'Параметры направлений');
    const groups = groupsFor(state.selected);
    let html = '';
    groups.forEach((gid) => {
      const g = state.catalogs.groups[gid];
      const vals = state.groupParams[gid] || {};
      html += `<h4>${g.title}</h4><p class="cbw-help">${g.description}</p>`;
      (g.params || []).forEach((p) => {
        const id = `cbw_${gid}_${p.key}`;
        html += fieldHtml(id, p.label, vals[p.key] != null ? vals[p.key] : (p.default ?? ''), p.help, p.example, p.type === 'int' ? 'number' : 'text');
      });
    });
    setBody(html || '<p>Нет параметров.</p>');
    bindActions([
      { label: '← Назад', back: true, onClick: () => { state.step = 1; render(); } },
      {
        label: 'Далее',
        onClick: () => {
          groups.forEach((gid) => {
            const g = state.catalogs.groups[gid];
            const vals = {};
            (g.params || []).forEach((p) => {
              const raw = document.getElementById(`cbw_${gid}_${p.key}`).value;
              vals[p.key] = p.type === 'int' ? Number(raw || p.default || 0) : (raw || p.default || '');
            });
            if (vals.ride_minutes > vals.slot_minutes) vals.ride_minutes = vals.slot_minutes;
            state.groupParams[gid] = vals;
          });
          state.step = 3;
          render();
        },
      },
    ]);
  }

  function renderSchedule() {
    stepTitle(4, TOTAL, 'Расписание');
    const step = Number((state.groupParams.boat || state.groupParams.cable || state.groupParams.pool || {}).slot_minutes || 60);
    setBody(
      fieldHtml('cbwDays', 'Рабочие дни', 'все', 'Примеры: все, пн-пт, ср,сб,вс', 'пн-пт') +
      fieldHtml('cbwStart', 'Начало', '10:00', '', '10:00') +
      fieldHtml('cbwEnd', 'Конец', '18:00', '', '18:00') +
      `<p class="cbw-help">Шаг слота: ${step} мин (из параметров направления).</p>`,
    );
    bindActions([
      { label: '← Назад', back: true, onClick: () => { state.step = 2; render(); } },
      {
        label: 'Далее',
        onClick: () => {
          try {
            const days = parseDays(document.getElementById('cbwDays').value);
            const start = validate('clock', document.getElementById('cbwStart').value);
            const end = validate('clock', document.getElementById('cbwEnd').value);
            if (!start.ok) { document.getElementById('cbwStartErr').textContent = start.message; return; }
            if (!end.ok) { document.getElementById('cbwEndErr').textContent = end.message; return; }
            const slots = generateSlots(start.value, end.value, step);
            const weekly = {};
            DAYS.forEach((name, idx) => { weekly[name] = days.includes(idx) ? slots.slice() : []; });
            state.schedule = { weekly };
            state.step = 4;
            render();
          } catch (err) {
            alert(err.message || String(err));
          }
        },
      },
    ]);
  }

  function renderExtras() {
    stepTitle(5, TOTAL, 'Контакты и разделы');
    const chips = Object.keys(CONTENT).map((k) => {
      const on = state.contentProviders.includes(k);
      return `<button type="button" class="cbw-chip ${on ? 'is-on' : ''}" data-c="${k}">${CONTENT[k]}</button>`;
    }).join('');
    const sec = Object.keys(SECTIONS).map((k) => `
      <label style="display:block;margin:0.25rem 0">
        <input type="checkbox" data-sec="${k}" ${state.siteSections[k] ? 'checked' : ''}> ${SECTIONS[k]}
      </label>`).join('');
    setBody(
      fieldHtml('cbwPhone', 'Телефон', state.contacts.phone || '', '', '+79991234567', 'tel') +
      fieldHtml('cbwEmail', 'Почта', state.contacts.email || '', '', 'club@example.com', 'email') +
      fieldHtml('cbwTg', 'Telegram клуба', state.contacts.telegram || '', '', '@club_neva') +
      `<h4>Разделы сайта</h4>${sec}` +
      `<h4>Контент-конвейер</h4><p class="cbw-help">Ключи сохраним; публикатор пока в планах.</p><div class="cbw-chips" id="cbwContent">${chips}</div>`,
    );
    document.getElementById('cbwContent').addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      const k = b.dataset.c;
      const i = state.contentProviders.indexOf(k);
      if (i >= 0) state.contentProviders.splice(i, 1);
      else state.contentProviders.push(k);
      renderExtras();
    });
    bindActions([
      { label: '← Назад', back: true, onClick: () => { state.step = 3; render(); } },
      {
        label: 'Далее',
        onClick: () => {
          const phone = document.getElementById('cbwPhone').value.trim();
          const email = document.getElementById('cbwEmail').value.trim();
          if (phone) {
            const r = validate('phone', phone);
            if (!r.ok) { document.getElementById('cbwPhoneErr').textContent = r.message; return; }
            state.contacts.phone = r.value;
          } else state.contacts.phone = '';
          if (email) {
            const r = validate('email', email);
            if (!r.ok) { document.getElementById('cbwEmailErr').textContent = r.message; return; }
            state.contacts.email = r.value;
          } else state.contacts.email = '';
          state.contacts.telegram = document.getElementById('cbwTg').value.trim();
          document.querySelectorAll('[data-sec]').forEach((el) => {
            state.siteSections[el.dataset.sec] = el.checked;
          });
          state.step = 5;
          render();
        },
      },
    ]);
  }

  function renderSecrets() {
    stepTitle(6, TOTAL, 'Секреты и доступы');
    const items = integrationsFor(state.selected, state.contentProviders);
    let html = `<p class="cbw-help">Значения попадут только в скачанный <code>.env</code> и <strong>не отправляются</strong> на сервер MyWave. Любое поле можно оставить пустым («позже»).</p>`;
    items.forEach((item, ii) => {
      html += `<div class="cbw-note"><strong>${item.title}</strong><br>${item.why}`;
      if (item.runtime !== 'active') html += '<br><em>Пока не используется в Club Box v1 — сохраним на будущее.</em>';
      if (item.docs_status === 'unverified') html += '<br><em>Шаги ключей не проверены на практике — сверяйтесь со справкой сервиса.</em>';
      html += '</div>';
      (item.fields || []).forEach((f, fi) => {
        const id = `cbwSec_${ii}_${fi}`;
        const canGen = !!f.generate;
        html += `
          <div class="cbw-field" data-env="${f.env}" data-validate="${f.validate}" data-generate="${f.generate || ''}" data-kind="${f.kind}">
            <label for="${id}">${f.label} <code>${f.env}</code></label>
            <p class="cbw-help">${f.help}</p>
            <p class="cbw-example">Пример: ${f.example}</p>
            <ol class="cbw-where">${(f.where || []).map((w) => `<li>${w}</li>`).join('')}</ol>
            <input id="${id}" type="${f.kind === 'secret' ? 'password' : 'text'}" value="${state.secrets[f.env] || f.default || ''}" autocomplete="off">
            ${canGen ? `<button type="button" class="btn btn-secondary cbw-gen" data-for="${id}" data-gen="${f.generate}" style="margin-top:0.35rem">Создать автоматически</button>` : ''}
            <div class="cbw-error" id="${id}Err"></div>
          </div>`;
      });
    });
    setBody(html);
    UI.body.querySelectorAll('.cbw-gen').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(btn.dataset.for);
        input.type = 'text';
        input.value = genSecret(btn.dataset.gen);
      });
    });
    bindActions([
      { label: '← Назад', back: true, onClick: () => { state.step = 4; render(); } },
      {
        label: 'Далее',
        onClick: () => {
          let ok = true;
          UI.body.querySelectorAll('.cbw-field[data-env]').forEach((wrap) => {
            const input = wrap.querySelector('input');
            const err = wrap.querySelector('.cbw-error');
            const raw = (input.value || '').trim();
            err.textContent = '';
            if (!raw) {
              if (wrap.dataset.generate) {
                const v = genSecret(wrap.dataset.generate);
                state.secrets[wrap.dataset.env] = v;
                input.value = v;
              } else {
                delete state.secrets[wrap.dataset.env];
              }
              return;
            }
            const res = validate(wrap.dataset.validate, raw);
            if (!res.ok) {
              err.textContent = res.message;
              ok = false;
              return;
            }
            state.secrets[wrap.dataset.env] = res.value;
          });
          if (!ok) return;
          state.step = 6;
          render();
        },
      },
    ]);
  }

  function renderDone() {
    stepTitle(7, TOTAL, 'Скачать пакет Club Box');
    const items = integrationsFor(state.selected, state.contentProviders);
    let data;
    try {
      data = buildClubYaml();
    } catch (e) {
      setBody(`<p class="cbw-error">${e.message}</p>`);
      bindActions([{ label: '← Назад', back: true, onClick: () => { state.step = 5; render(); } }]);
      return;
    }
    const yamlText = dumpYaml(data);
    const envText = renderEnv(items);
    const report = renderReport(items);
    setBody(`
      <div class="cbw-done">
        <p class="cbw-help">Секреты никуда не уходили с этой страницы. Скачайте три файла и положите их в папку Club Box.</p>
        <div class="cbw-note">Дальше: <code>docs/GOOGLE_SETUP_CLUB_B.md</code> (если ещё не расшарили таблицу/календарь) → Docker с <code>docker-compose.google.yml</code>.</div>
        <p><button type="button" class="btn btn-primary" id="cbwDlYaml">Скачать club.yaml</button></p>
        <p><button type="button" class="btn btn-primary" id="cbwDlEnv">Скачать .env</button></p>
        <p><button type="button" class="btn btn-secondary" id="cbwDlReport">Скачать SETUP_REPORT.md</button></p>
      </div>
    `);
    document.getElementById('cbwDlYaml').onclick = () => downloadText('club.yaml', yamlText);
    document.getElementById('cbwDlEnv').onclick = () => downloadText('clubbox.env', envText);
    document.getElementById('cbwDlReport').onclick = () => downloadText('SETUP_REPORT.md', report);
    bindActions([
      { label: '← Назад', back: true, onClick: () => { state.step = 5; render(); } },
      { label: 'Закрыть', onClick: closeModal },
    ]);
  }

  function ensureDom() {
    UI.root = document.getElementById('modalClubBoxWizard');
    if (!UI.root) return false;
    UI.title = document.getElementById('cbwTitle');
    UI.progress = document.getElementById('cbwProgress');
    UI.body = document.getElementById('cbwBody');
    UI.actions = document.getElementById('cbwActions');
    UI.root.querySelectorAll('.close-modal').forEach((el) => el.addEventListener('click', closeModal));
    UI.root.addEventListener('click', (e) => { if (e.target === UI.root) closeModal(); });
    return true;
  }

  async function start() {
    if (!ensureDom()) {
      console.warn('[club_box_wizard] modal markup missing');
      return;
    }
    if (!state.catalogs) {
      try {
        await loadCatalogs();
      } catch (e) {
        alert('Не удалось загрузить каталог Club Box. Обновите страницу.');
        console.error(e);
        return;
      }
    }
    openModal();
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open-club-box-wizard]');
    if (!btn) return;
    e.preventDefault();
    start();
  });

  window.ClubBoxWizard = { open: start, close: closeModal };
})();
