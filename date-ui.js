// date-ui.js — «Вдвоём»: общий список мест и идей для свиданий.
// Расчёты берём из date-logic.js, данные — из хранилища (store.getMeta / patchMeta, ключ 'dates').
// Фото лежат отдельно, каждое в своём ключе 'date-photo-<номер идеи>', чтобы не раздувать главный документ.
// app.js создаёт этот экран одной строкой (createDateUI) и передаёт нужные помощники.
import { DATE_CATS, DATE_FILTERS, DEFAULT_CHEAP, catName, nextSaturday, listIdeas, sortIdeas, filterIdeas, pickRandom, parsePrice, cleanRating, fitSize, buildIdea, isVisited, newsFor, otherName, notifyText } from './date-logic.js';

// Значки (простые линии, как в остальном приложении)
const ICONS = {
  food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  nature: '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/>',
  cinema: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  active: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  other: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  dice: '<rect width="12" height="12" x="2" y="10" rx="2" ry="2"/><path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6"/><path d="M6 18h.01"/><path d="M10 14h.01"/><path d="M15 6h.01"/><path d="M18 9h.01"/>',
  camera: '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"/><circle cx="12" cy="13" r="3"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  cal: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
};
const CAT_HUE = { food: 30, nature: 140, cinema: 270, home: 200, active: 350, other: 50 }; // цвет значка категории
const svg = (key, size = 22) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[key]}</svg>`;

export function createDateUI(ctx) {
  // ctx: { store, esc, money, icon, toInput, todayStr, niceDate, settings(), refresh() }
  // money здесь — «умная» (в режиме «инкогнито» вместо цифр точки)
  const { store, esc, money, toInput, todayStr, niceDate } = ctx;

  // Всё, что экран помнит: фильтр, последние данные, уже загруженные фото, что уже показывали в «Другую»
  const ui = { filter: 'all', doc: {}, loaded: false, error: false, photos: {}, skip: [], topic: null, notifyOpen: false };
  let sheet = null; // что открыто в окне: { type: 'idea' | 'view' | 'been' | 'pick', id, draft }

  // ---------- Помощники ----------
  const byId = (id) => listIdeas(ui.doc).find((i) => i.id === id) || null;
  const cheapLimit = () => (ui.doc.cheapLimit > 0 ? ui.doc.cheapLimit : DEFAULT_CHEAP);
  const cur = () => esc(ctx.settings().currency || '');
  const priceText = (p) => (p === null || p === undefined ? '' : p === 0 ? '0' : toInput(p)); // для поля ввода
  const priceLabel = (p) => (p === null || p === undefined ? '' : p === 0 ? 'бесплатно' : money(p)); // для экрана
  const who = () => localStorage.getItem('food-who') || ctx.settings().who[0];
  // «Что нового от второй половинки»: нужно знать, кто сейчас держит этот телефон (имя помним в телефоне)
  const meChosen = () => !!localStorage.getItem('food-who');
  const seenAt = () => { // когда этот телефон в последний раз смотрел новости (первый раз — «сейчас», чтобы старые идеи не считались новыми)
    let v = localStorage.getItem('dates-seen');
    if (v === null) { v = String(Date.now()); localStorage.setItem('dates-seen', v); }
    return Number(v);
  };
  const news = () => (meChosen() ? newsFor(listIdeas(ui.doc), who(), seenAt()) : { plans: [], added: [], total: 0 });
  // Ссылки в заметке делаем нажимаемыми (только http/https)
  const noteHtml = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">ссылка</a>`);
  // Сердечки: r закрашенных из 5
  const hearts = (r, size = 14) => `<span class="hearts" role="img" aria-label="Оценка ${r} из 5">${[1, 2, 3, 4, 5].map((k) => `<span class="${k <= r ? 'on' : ''}">${svg('heart', size)}</span>`).join('')}</span>`;
  const planText = (d) => (d >= todayStr() ? `Идём ${niceDate(d)}` : `Планировали ${niceDate(d)}`);
  const catIco = (cat, size = 22) => `<span class="ico" style="--h:${CAT_HUE[cat] ?? 50}">${svg(ICONS[cat] ? cat : 'other', size)}</span>`;

  // Записать часть полей идеи (остальное не трогаем) и обновить экран
  async function patch(id, fields) {
    await store.patchMeta('dates', { items: { [id]: fields } });
    await load();
    ctx.refresh();
  }

  // ---------- Загрузка ----------
  // quiet — фоновое чтение ради красной точки «есть новое»: без связи молча остаёмся с тем, что было
  async function load(quiet = false) {
    try { ui.doc = await store.getMeta('dates'); ui.error = false; ui.loaded = true; }
    catch (e) { if (quiet) return; console.error('Вдвоём:', e); ui.error = true; ui.loaded = true; }
    ensureTopic(); // имя подписки для уведомлений (только в облачной версии)
    // Открыта карточка места, а второй человек что-то поменял или удалил: обновляем её (формы ввода не трогаем)
    if (sheet && sheet.type === 'view') { if (byId(sheet.id)) showSheet(); else closeSheet(); }
  }

  // ---------- Уведомления второй половинке (бесплатный сервис ntfy.sh) ----------
  // У каждого из двоих своё секретное «имя подписки» (из кода семьи и имени). Телефон подписывается на своё,
  // а когда мы что-то предлагаем, приложение отправляет сообщение на имя подписки второго.
  const cloudCode = () => (ctx.familyCode && ctx.familyCode()) || null; // кода семьи нет в версии «только на этом телефоне»
  async function topicFor(code, name) {
    const bytes = new TextEncoder().encode(`${code}|${name}`);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return 'fbd-' + [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
  }
  async function ensureTopic() {
    const code = cloudCode();
    if (!code || !meChosen() || ui.topic) return;
    try { ui.topic = await topicFor(code, who()); ctx.refresh(); } catch (e) { /* нет шифрования в браузере — уведомлений не будет, остальное работает */ }
  }
  const notifyOn = () => localStorage.getItem('dates-notify') !== '0'; // можно выключить галочкой
  // Отправить сообщение. toMe — себе (для проверки). Ничего не ломает: нет связи — просто тихо не отправится.
  async function sendNotify(kind, idea, toMe = false) {
    try {
      const code = cloudCode();
      if (!code || !meChosen() || (!toMe && !notifyOn())) return false;
      const target = toMe ? who() : otherName(ctx.settings().who, who());
      if (!target) return false;
      const text = notifyText(kind, who(), idea || {}, niceDate);
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 8000);
      const res = await fetch('https://ntfy.sh/', { method: 'POST', signal: ctl.signal, body: JSON.stringify({ topic: await topicFor(code, target), title: text.title, message: text.message, tags: ['heart'], click: location.origin + location.pathname }) });
      clearTimeout(timer);
      return res.ok;
    } catch (e) { return false; }
  }
  // Карточка «Уведомления на телефон» внизу экрана (только когда есть облако и известно, чей телефон)
  function notifyCard() {
    if (!ui.topic || !meChosen()) return '';
    const link = `ntfy://ntfy.sh/${ui.topic}`;
    return `<details class="card notify" ${ui.notifyOpen ? 'open' : ''}><summary data-date="fold">Уведомления на телефон</summary>
      <p class="muted">Чтобы вторая половинка узнавала сразу, даже когда приложение закрыто, нужно бесплатное приложение «ntfy». На каждом телефоне:</p>
      <ol class="steps"><li>Установите «ntfy» из App Store или Google Play.</li><li>Нажмите «Подключить уведомления». Если не открылось, в ntfy нажмите «+» и впишите имя: <b class="code">${esc(ui.topic)}</b></li><li>Нажмите «Проверить»: на этот телефон придёт пробное сообщение.</li></ol>
      <a class="date-link" href="${esc(link)}">Подключить уведомления</a>
      <div class="row"><button type="button" class="secondary" data-date="ntfy-copy">Скопировать имя</button><button type="button" class="secondary" data-date="ntfy-test">Проверить</button></div>
      <label class="check-row"><input type="checkbox" id="d-notify" ${notifyOn() ? 'checked' : ''}><span>Сообщать второй половинке</span></label>
      <p class="muted">Текст уведомления идёт через бесплатный сервис ntfy.sh, цен в нём нет. Имя подписки секретное: не показывайте его посторонним.</p></details>`;
  }

  // ---------- Экран ----------
  function row(i) {
    const sub = [catName(i.cat), i.where].filter(Boolean).map(esc).join(' · ');
    const status = isVisited(i) ? `<div class="muted">Были ${esc(niceDate(i.visited))}</div>`
      : i.planned ? `<div class="plan">${svg('cal', 14)} ${esc(planText(i.planned))}</div>` : '';
    const price = priceLabel(i.price);
    const tail = isVisited(i) ? `${i.rating ? hearts(i.rating) : ''}${i.hasPhoto ? `<span class="has-photo" title="Есть фото">${svg('camera', 15)}</span>` : ''}` : '';
    return `<div class="entry date-row" data-date="open" data-id="${esc(i.id)}" role="button" tabindex="0" aria-label="Открыть: ${esc(i.title)}">
      ${catIco(i.cat)}
      <div class="grow"><div class="title">${esc(i.title)}</div><div class="muted">${sub}</div>${status}</div>
      ${price ? `<div class="sum">${price}</div>` : ''}
      ${tail ? `<div class="date-tail">${tail}</div>` : ''}
      <button type="button" class="row-del" data-date="del" data-id="${esc(i.id)}" aria-label="Удалить: ${esc(i.title)}">${ctx.icon('trash', 22)}</button>
    </div>`;
  }

  function render() {
    if (!ui.loaded) return '<div class="empty muted">Загрузка…</div>';
    if (ui.error) return '<div class="card"><p>Не получилось загрузить данные. Проверьте интернет и повторите.</p><button data-date="retry">Повторить</button></div>';
    const all = listIdeas(ui.doc);
    if (!all.length) {
      return `<div class="card empty"><div class="empty-ico">${svg('heart', 40)}</div><b>Пока нет идей</b>
        <p class="muted">Записывайте места и идеи для свиданий. А в субботу мы сами выберем, куда пойти.</p>
        <button data-date="new">Добавить первую идею</button></div>`;
    }
    const hasPool = all.some((i) => !isVisited(i));
    const names = ctx.settings().who || [];
    const meCard = meChosen() ? '' : `<div class="card"><b>Кто пользуется этим телефоном?</b><p class="muted">Так мы покажем вам, что предложила вторая половинка.</p><div class="row">${names.map((n, k) => `<button type="button" class="secondary" data-date="me" data-v="${k}">${esc(n)}</button>`).join('')}</div></div>`;
    const nw = news();
    const newsLines = [...nw.plans.map((i) => `${esc(i.plannedBy)} предлагает: «${esc(i.title)}», ${esc(niceDate(i.planned))}`),
      ...(nw.added.length ? [`Новые идеи (${nw.added.length}) от ${esc(nw.added[0].addedBy)}: ${nw.added.slice(0, 3).map((i) => `«${esc(i.title)}»`).join(', ')}${nw.added.length > 3 ? ' и другие' : ''}`] : [])];
    const newsCard = nw.total ? `<div class="card news" role="status"><b>Новое от второй половинки</b>${newsLines.map((l) => `<div class="news-line">${l}</div>`).join('')}<button type="button" data-date="seen">Понятно</button></div>` : '';
    const cta = `<button type="button" class="date-cta" data-date="pick" ${hasPool ? '' : 'disabled'}>
      <span class="date-cta-ico">${svg('dice', 28)}</span>
      <span class="date-cta-txt"><b>Что делаем в субботу?</b><small>${hasPool ? 'Выберем случайную идею' : 'Везде были! Добавьте новую идею'}</small></span></button>`;
    const pills = `<div class="chips-row date-pills" role="group" aria-label="Фильтр">${DATE_FILTERS.map(([k, t]) => `<button type="button" class="chip-btn ${ui.filter === k ? 'on' : ''}" data-date="filter" data-v="${k}" aria-pressed="${ui.filter === k}">${t}</button>`).join('')}</div>`;
    const limitRow = ui.filter === 'cheap' ? `<label class="field">Считать дёшевым до (${cur()})<input id="d-limit" inputmode="decimal" autocomplete="off" value="${esc(toInput(cheapLimit()))}"></label>` : '';
    const shown = sortIdeas(filterIdeas(all, ui.filter, cheapLimit()));
    const list = shown.length ? `<div class="card list">${shown.map(row).join('')}</div>`
      : '<div class="card empty"><p class="muted">Ничего не нашлось. Попробуйте другой фильтр.</p></div>';
    return `${meCard}${newsCard}${cta}${pills}${limitRow}${list}<button class="secondary wide" data-date="new">Добавить идею</button>${notifyCard()}`;
  }

  // ---------- Окно (шторка) ----------
  const dlg = document.getElementById('date-dialog');
  const sheetEl = document.getElementById('date-sheet');
  const errLine = '<p class="error" id="d-error" hidden></p>';
  const showErr = (text) => { const e = document.getElementById('d-error'); if (e) { e.textContent = text; e.hidden = false; } };
  const val = (id) => (document.getElementById(id) ? document.getElementById(id).value : '');
  const actions = (saveAct, saveText) => `<div class="row sticky-actions"><button type="button" class="secondary" data-sheet-date="close">Отмена</button><button type="button" data-sheet-date="${saveAct}">${saveText}</button></div>`;

  function showSheet() {
    const s = sheet; if (!s) return;
    sheetEl.innerHTML = s.type === 'idea' ? ideaSheet() : s.type === 'been' ? beenSheet() : s.type === 'pick' ? pickSheet() : s.type === 'expense' ? expenseSheet() : viewSheet();
    if (!dlg.open) {
      dlg.showModal();
      document.getElementById('date-top')?.focus({ preventScroll: true }); // чтобы на телефоне сразу не вылезла клавиатура
    }
    if ((s.type === 'view' || s.type === 'been') && byId(s.id)?.hasPhoto) showPhoto(s.id);
  }
  const closeSheet = () => { sheet = null; if (dlg.open) dlg.close(); };

  // Фото читаем только когда оно нужно (в списке его нет — так список не тормозит)
  async function photoOf(id) {
    if (ui.photos[id] === undefined) {
      try { ui.photos[id] = (await store.getMeta(`date-photo-${id}`)).data || ''; } catch (e) { return ''; } // нет связи — просто без фото
    }
    return ui.photos[id];
  }
  async function showPhoto(id) {
    const url = sheet && sheet.type === 'been' && typeof sheet.draft.photo === 'string' ? sheet.draft.photo : await photoOf(id);
    const img = document.getElementById('d-photo-img');
    if (!img || !sheet || sheet.id !== id) return;
    if (sheet.type === 'been' && sheet.draft.photo === null) return; // фото убрали
    if (url) { img.src = url; img.hidden = false; document.getElementById('d-photo-wait')?.remove(); }
    else document.getElementById('d-photo-wait')?.replaceChildren('Фото не загрузилось');
  }

  // --- Идея: добавить / изменить ---
  function openIdea(id) {
    const i = id ? byId(id) : null;
    sheet = { type: 'idea', id, draft: { title: i?.title || '', where: i?.where || '', price: priceText(i?.price), note: i?.note || '', cat: i?.cat || 'food' } };
    showSheet();
  }
  function readIdea() {
    const d = sheet.draft;
    d.title = val('d-title'); d.where = val('d-where'); d.price = val('d-price'); d.note = val('d-note');
  }
  function ideaSheet() {
    const d = sheet.draft;
    return `<h2>${sheet.id ? 'Изменить идею' : 'Новая идея'}</h2>
      <label class="field">Название<input id="d-title" maxlength="80" autocomplete="off" value="${esc(d.title)}" placeholder="например, Прогулка в парке"></label>
      <label class="field">Где (место или адрес)<input id="d-where" maxlength="120" autocomplete="off" value="${esc(d.where)}"></label>
      <label class="field">Примерная цена (${cur()})<input id="d-price" inputmode="decimal" autocomplete="off" value="${esc(d.price)}" placeholder="0 — бесплатно"></label>
      <div class="muted hint">Не знаете цену — оставьте пустой. Ноль — бесплатно.</div>
      <label class="field">Заметка или ссылка<input id="d-note" maxlength="300" autocomplete="off" value="${esc(d.note)}"></label>
      <div class="field-label" id="d-cat-label">Категория</div>
      <div class="chips-row date-cats" role="group" aria-labelledby="d-cat-label">${DATE_CATS.map(([k, t]) => `<button type="button" class="chip-btn ${d.cat === k ? 'on' : ''}" data-sheet-date="cat" data-v="${k}" aria-pressed="${d.cat === k}">${t}</button>`).join('')}</div>
      ${errLine}${actions('save-idea', 'Сохранить')}`;
  }
  async function saveIdea() {
    readIdea();
    const r = buildIdea(sheet.draft);
    if (r.error) { showErr(r.error); return; }
    const btn = dlg.querySelector('[data-sheet-date="save-idea"]');
    if (btn.disabled) return; btn.disabled = true; // защита от двойного нажатия
    try {
      const isNew = !sheet.id;
      const id = sheet.id || `d-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      const fields = sheet.id ? r.idea : { ...r.idea, addedBy: who(), createdAt: Date.now(), visited: '', rating: 0, review: '', hasPhoto: false, planned: '', spent: false, deleted: false };
      closeSheet();
      await patch(id, fields);
      if (isNew) sendNotify('idea', { title: fields.title }); // новая идея: сообщаем второй половинке (правка — нет)
    } catch (e) { console.error(e); alert('Не получилось сохранить. Попробуйте ещё раз.'); }
  }

  // --- Карточка места ---
  function openView(id) {
    if (!byId(id)) return;
    sheet = { type: 'view', id }; showSheet();
    verifySpent(id);
  }
  // Если запись расхода удалили в бюджете, снова показываем кнопку «Записать расход»
  async function verifySpent(id) {
    if (!byId(id)?.spent) return;
    try { if (!(await store.getEntry(`date-${id}`))) await patch(id, { spent: false }); } catch (e) { /* нет связи — оставляем как есть */ }
  }
  function viewSheet() {
    const i = byId(sheet.id);
    const sub = [catName(i.cat), i.where].filter(Boolean).map(esc).join(' · ');
    const price = priceLabel(i.price);
    let been = '';
    if (isVisited(i)) {
      been = `<div class="card-in"><div class="muted">Были ${esc(niceDate(i.visited))}</div>${i.rating ? hearts(i.rating, 22) : ''}
        ${i.review ? `<p class="review">${esc(i.review)}</p>` : ''}
        ${i.hasPhoto ? '<div id="d-photo-wait" class="muted">Загружаю фото…</div><img id="d-photo-img" class="date-photo" alt="Фото с места" hidden>' : ''}</div>`;
    }
    const spent = i.price !== 0 && isVisited(i)
      ? (i.spent ? '<div class="ok-text center spent">✓ Расход записан в бюджет</div>' : '<button type="button" class="wide" data-sheet-date="expense">Записать расход</button>') : '';
    const main = isVisited(i)
      ? `${spent}<button type="button" class="secondary wide" data-sheet-date="been">Изменить отметку</button><button type="button" class="secondary wide" data-sheet-date="unbeen">Вернуть в «Хочу»</button>`
      : `<button type="button" class="wide" data-sheet-date="been">Мы тут были</button>${i.planned ? '<button type="button" class="secondary wide" data-sheet-date="unplan">Убрать из плана</button>' : ''}`;
    return `<h2>${esc(i.title)}</h2>
      <div class="view-top">${catIco(i.cat)}<div class="grow"><div class="muted">${sub}</div>${price ? `<div class="mid view-price">${price}</div>` : ''}</div></div>
      ${i.planned && !isVisited(i) ? `<div class="plan">${svg('cal', 16)} ${esc(planText(i.planned))}</div>` : ''}
      ${i.note ? `<p class="view-note">${noteHtml(i.note)}</p>` : ''}
      ${been}
      <div class="view-actions">${main}<button type="button" class="secondary wide" data-sheet-date="edit">Изменить идею</button></div>
      <button type="button" class="danger" data-sheet-date="delete">Удалить идею</button>
      <button type="button" class="secondary wide close-btn" data-sheet-date="close">Закрыть</button>`;
  }

  // --- Отметка «Были» ---
  function openBeen(id) {
    const i = byId(id); if (!i) return;
    // дата: прежняя отметка, иначе день плана (если он уже наступил), иначе сегодня
    const date = i.visited || (i.planned && i.planned <= todayStr() ? i.planned : todayStr());
    sheet = { type: 'been', id, draft: { date, rating: cleanRating(i.rating), review: i.review || '', photo: undefined } }; // photo: undefined — не менялось
    showSheet();
  }
  function readBeen() { const d = sheet.draft; d.date = val('d-date'); d.review = val('d-review'); }
  function beenSheet() {
    const i = byId(sheet.id); const d = sheet.draft;
    const has = typeof d.photo === 'string' || (d.photo === undefined && i.hasPhoto);
    return `<h2>Были! Как всё прошло?</h2><div class="muted center">${esc(i.title)}</div>
      <label class="field">Дата<input id="d-date" type="date" value="${esc(d.date)}"></label>
      <div class="field-label" id="d-rate-label">Оценка</div>
      <div class="hearts-pick" role="group" aria-labelledby="d-rate-label">${[1, 2, 3, 4, 5].map((k) => `<button type="button" class="heart ${k <= d.rating ? 'on' : ''}" data-sheet-date="rate" data-v="${k}" aria-label="Оценка ${k} из 5" aria-pressed="${k <= d.rating}">${svg('heart', 30)}</button>`).join('')}</div>
      <label class="field">Короткий отзыв<input id="d-review" maxlength="300" autocomplete="off" value="${esc(d.review)}" placeholder="Что понравилось?"></label>
      <div class="field-label">Фото (по желанию)</div>
      <div id="d-photo-box">${has ? '<div id="d-photo-wait" class="muted">Загружаю фото…</div>' : ''}<img id="d-photo-img" class="date-photo" alt="Фото с места" hidden></div>
      <input type="file" id="d-file" accept="image/*" hidden>
      <div class="row"><button type="button" class="secondary" data-sheet-date="pick-photo" id="d-photo-btn">${has ? 'Заменить фото' : 'Добавить фото'}</button><button type="button" class="secondary" data-sheet-date="drop-photo" id="d-photo-drop" ${has ? '' : 'hidden'}>Убрать фото</button></div>
      ${errLine}${actions('save-been', 'Сохранить')}`;
  }
  // Фото: уменьшаем до 800 px по длинной стороне и сохраняем как маленький JPEG-текст
  async function compress(file) {
    let bmp = null;
    if (window.createImageBitmap) { try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { bmp = null; } }
    if (!bmp) { // запасной путь для старых браузеров
      const url = URL.createObjectURL(file);
      try { bmp = new Image(); bmp.src = url; await bmp.decode(); } finally { URL.revokeObjectURL(url); }
    }
    const { w, h } = fitSize(bmp.width || bmp.naturalWidth, bmp.height || bmp.naturalHeight, 800);
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    let url = canvas.toDataURL('image/jpeg', 0.72);
    if (url.length > 220000) url = canvas.toDataURL('image/jpeg', 0.5); // слишком тяжёлое — сжимаем сильнее
    return url;
  }
  // Показать выбранное фото в окне, не перерисовывая его целиком (иначе пропадёт набранный текст)
  function paintPhoto() {
    const d = sheet.draft; const img = document.getElementById('d-photo-img');
    const has = typeof d.photo === 'string' || (d.photo === undefined && byId(sheet.id)?.hasPhoto);
    document.getElementById('d-photo-wait')?.remove();
    if (typeof d.photo === 'string') { img.src = d.photo; img.hidden = false; } else { img.hidden = true; img.removeAttribute('src'); }
    document.getElementById('d-photo-btn').textContent = has ? 'Заменить фото' : 'Добавить фото';
    document.getElementById('d-photo-drop').hidden = !has;
  }
  async function onFile(file) {
    if (!file || !sheet || sheet.type !== 'been') return;
    const btn = document.getElementById('d-photo-btn'); const save = dlg.querySelector('[data-sheet-date="save-been"]');
    btn.textContent = 'Сжимаю фото…'; save.disabled = true;
    try { const url = await compress(file); if (sheet && sheet.type === 'been') { sheet.draft.photo = url; paintPhoto(); } }
    catch (e) { console.error(e); showErr('Не получилось открыть это фото. Попробуйте другое.'); paintPhoto(); }
    finally { save.disabled = false; }
  }
  async function saveBeen() {
    readBeen();
    const d = sheet.draft; const id = sheet.id; const i = byId(id);
    if (!i) { closeSheet(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) { showErr('Выберите дату'); return; }
    const btn = dlg.querySelector('[data-sheet-date="save-been"]');
    if (btn.disabled) return; btn.disabled = true;
    try {
      let hasPhoto = !!i.hasPhoto;
      // Сначала фото, потом сама отметка: так отметка никогда не ссылается на фото, которого нет
      if (typeof d.photo === 'string') { await store.patchMeta(`date-photo-${id}`, { data: d.photo }); ui.photos[id] = d.photo; hasPhoto = true; }
      else if (d.photo === null && hasPhoto) { await store.patchMeta(`date-photo-${id}`, { data: '' }); ui.photos[id] = ''; hasPhoto = false; }
      closeSheet();
      await patch(id, { visited: d.date, rating: cleanRating(d.rating), review: d.review.trim(), hasPhoto, planned: '' });
      toast('Записали: были тут');
    } catch (e) {
      console.error(e);
      btn.disabled = false;
      showErr('Не получилось сохранить. Если дело в фото, не хватает места: сохраните без него.');
    }
  }

  // --- «Что делаем в субботу?» ---
  function openPick() {
    const first = pickRandom(listIdeas(ui.doc), []);
    if (!first) { toast('Везде были! Добавьте новую идею'); return; }
    ui.skip = [];
    sheet = { type: 'pick', id: first.id };
    showSheet();
  }
  function pickSheet() {
    const i = byId(sheet.id);
    const left = listIdeas(ui.doc).filter((x) => !isVisited(x)).length;
    const sat = nextSaturday(todayStr());
    const price = priceLabel(i.price);
    return `<h2>Что делаем в субботу?</h2>
      <div class="pick-card">${catIco(i.cat, 28)}
        <div class="mid">${esc(i.title)}</div>
        <div class="muted">${[catName(i.cat), i.where].filter(Boolean).map(esc).join(' · ')}</div>
        ${price ? `<div class="price-chip">${price}</div>` : ''}
        ${i.note ? `<div class="view-note">${noteHtml(i.note)}</div>` : ''}</div>
      <p class="muted center">${sat === todayStr() ? 'Сегодня суббота' : `Ближайшая суббота — ${esc(niceDate(sat))}`}</p>
      <div class="row"><button type="button" data-sheet-date="go">Идём!</button><button type="button" class="secondary" data-sheet-date="again" ${left > 1 ? '' : 'disabled'}>Другую</button></div>
      ${left > 1 ? '' : '<p class="muted center">Это единственная идея без отметки «были». Добавьте ещё.</p>'}
      <button type="button" class="secondary wide close-btn" data-sheet-date="close">Закрыть</button>`;
  }
  async function pickAgain() {
    const list = listIdeas(ui.doc);
    let skip = [...ui.skip, sheet.id];
    let next = pickRandom(list, skip);
    if (!next) { skip = [sheet.id]; next = pickRandom(list, skip); } // показали все — начинаем круг заново
    if (next) { ui.skip = skip; sheet.id = next.id; showSheet(); }
  }
  async function goSaturday() {
    const id = sheet.id; const sat = nextSaturday(todayStr());
    closeSheet();
    await patch(id, { planned: sat, plannedBy: who(), plannedAt: Date.now() }); // кто и когда предложил: второй человек увидит это в новостях
    sendNotify('plan', { title: byId(id)?.title || '', planned: sat }); // и сразу уведомление на его телефон
    toast(sat === todayStr() ? 'Идём сегодня!' : `Идём в субботу, ${niceDate(sat)}`);
  }

  // --- Расход в бюджет: спрашиваем, сколько потратили на самом деле, и категорию ---
  // Категория по умолчанию: «развлечения», иначе «другое», иначе первая
  function guessCat() {
    const cats = ctx.settings().categories || [];
    return cats.find((c) => /развлеч/i.test(c)) || cats.find((c) => /друг/i.test(c)) || cats[0] || 'другое';
  }
  function openExpense() {
    const i = byId(sheet.id); if (!i) return;
    sheet = { type: 'expense', id: i.id, draft: { sum: priceText(i.price), cat: guessCat() } };
    showSheet();
  }
  function expenseSheet() {
    const i = byId(sheet.id); const d = sheet.draft;
    const cats = ctx.settings().categories || [];
    return `<h2>Записать расход</h2><div class="muted center">${esc(i.title)}</div>
      <label class="field">Сколько потратили (${cur()})<input id="d-sum" inputmode="decimal" autocomplete="off" value="${esc(d.sum)}"></label>
      <label class="field">Категория<select id="d-expcat">${cats.map((c) => `<option ${c === d.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <div class="muted hint">Запись появится в «Бюджете» с датой «были» и названием места.</div>
      ${errLine}${actions('save-expense', 'Записать')}`;
  }
  async function saveExpense() {
    const i = byId(sheet.id); if (!i) { closeSheet(); return; }
    const amount = parsePrice(val('d-sum'));
    if (amount === null || Number.isNaN(amount) || amount <= 0) { showErr('Введите сумму больше нуля, например 150'); return; }
    const btn = dlg.querySelector('[data-sheet-date="save-expense"]');
    if (btn.disabled) return; btn.disabled = true; // защита от двойного нажатия
    const category = val('d-expcat') || guessCat();
    try {
      // Номер записи привязан к месту: сколько ни нажимай, расход будет один
      await store.addEntry({ id: `date-${i.id}`, type: 'expense', amount, category, who: who(), date: i.visited || todayStr(), note: i.title });
      closeSheet();
      await patch(i.id, { spent: true });
      toast('Расход записан в бюджет');
    } catch (e) { console.error(e); btn.disabled = false; showErr('Не получилось записать. Попробуйте ещё раз.'); }
  }

  // --- Удаление (с возможностью вернуть) ---
  async function removeIdea(id) {
    const i = byId(id); if (!i) return;
    await patch(id, { deleted: true });
    toast('Идею удалили', 'Вернуть', () => patch(id, { deleted: false }));
  }

  // Короткое сообщение внизу, пропадает через 5 секунд
  let toastEl = null; let toastTimer = null;
  function toast(text, actionLabel, action) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.append(toastEl); }
    toastEl.innerHTML = `<span>${esc(text)}</span>${actionLabel ? `<button type="button">${esc(actionLabel)}</button>` : ''}`;
    toastEl.hidden = false;
    toastEl.querySelector('button')?.addEventListener('click', async () => { toastEl.hidden = true; await action(); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 5000);
  }

  // ---------- Нажатия ----------
  // Нажатия на экране. Возвращает true, если нажатие относилось к «Вдвоём».
  async function onClick(ev) {
    const el = ev.target.closest('[data-date]');
    if (!el) return false;
    const a = el.dataset.date; const id = el.dataset.id;
    if (a === 'new') openIdea(null);
    else if (a === 'pick') openPick();
    else if (a === 'filter') {
      ui.filter = el.dataset.v; ctx.refresh();
      const box = document.querySelector('.date-pills'); const on = box && box.querySelector('.on'); // полоса таблеток могла сдвинуться: показываем выбранную
      if (on) box.scrollLeft = Math.max(0, on.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft - 12);
    }
    else if (a === 'open') openView(id);
    else if (a === 'del') await removeIdea(id);
    else if (a === 'retry') { await load(); ctx.refresh(); }
    else if (a === 'me') { // «Это мой телефон»
      localStorage.setItem('food-who', (ctx.settings().who || [])[Number(el.dataset.v)] || ctx.settings().who[0]);
      localStorage.setItem('dates-seen', String(Date.now()));
      ctx.refresh(); ensureTopic();
    }
    else if (a === 'fold') { const d = el.closest('details'); setTimeout(() => { ui.notifyOpen = d.open; }, 0); }
    else if (a === 'ntfy-copy') {
      try { await navigator.clipboard.writeText(ui.topic); toast('Имя скопировано'); } catch (e) { toast('Не получилось скопировать: перепишите имя вручную'); }
    }
    else if (a === 'ntfy-test') { toast((await sendNotify('test', {}, true)) ? 'Пробное уведомление отправлено' : 'Не получилось отправить. Проверьте интернет'); }
    else if (a === 'seen') { localStorage.setItem('dates-seen', String(Date.now())); ctx.refresh(); }
    return true;
  }
  // С клавиатуры: Enter и пробел на строке-кнопке (только когда фокус на самой строке)
  function onKey(ev) {
    const el = ev.target.closest?.('[data-date][role=button]');
    if (el && el === ev.target && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); onClick({ target: el }); }
  }
  // «Считать дёшевым до»: запоминаем в общем документе, чтобы у обоих было одинаково
  async function onChange(ev) {
    if (ev.target.id === 'd-notify') { localStorage.setItem('dates-notify', ev.target.checked ? '1' : '0'); return true; }
    if (ev.target.id !== 'd-limit') return false;
    const v = parsePrice(ev.target.value);
    if (v === null || Number.isNaN(v) || v <= 0) { ev.target.value = toInput(cheapLimit()); return true; } // не число — возвращаем прежнее
    await store.patchMeta('dates', { cheapLimit: v });
    await load();
    ctx.refresh();
    return true;
  }

  // Нажатия внутри окна
  dlg.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-sheet-date]');
    if (!el || !sheet) return;
    const a = el.dataset.sheetDate;
    if (a === 'close') closeSheet();
    else if (a === 'cat') { readIdea(); sheet.draft.cat = el.dataset.v; dlg.querySelectorAll('.date-cats .chip-btn').forEach((b) => { const on = b.dataset.v === sheet.draft.cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
    else if (a === 'save-idea') await saveIdea();
    else if (a === 'edit') openIdea(sheet.id);
    else if (a === 'been') openBeen(sheet.id);
    else if (a === 'rate') { sheet.draft.rating = Number(el.dataset.v); dlg.querySelectorAll('.heart').forEach((b) => { const on = Number(b.dataset.v) <= sheet.draft.rating; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
    else if (a === 'pick-photo') document.getElementById('d-file').click();
    else if (a === 'drop-photo') { sheet.draft.photo = null; paintPhoto(); }
    else if (a === 'save-been') await saveBeen();
    else if (a === 'expense') openExpense();
    else if (a === 'save-expense') await saveExpense();
    else if (a === 'unbeen') { const id = sheet.id; await patch(id, { visited: '', rating: 0, review: '' }); }
    else if (a === 'unplan') await patch(sheet.id, { planned: '' });
    else if (a === 'delete') { const i = byId(sheet.id); if (i && confirm(`Удалить идею «${i.title}»?`)) { const id = sheet.id; closeSheet(); await removeIdea(id); } }
    else if (a === 'go') await goSaturday();
    else if (a === 'again') await pickAgain();
  });
  dlg.addEventListener('change', (ev) => { if (ev.target.id === 'd-file') { onFile(ev.target.files[0]); ev.target.value = ''; } });
  // Поле, в которое нажали, прокручиваем в видимую часть (клавиатура на телефоне)
  dlg.addEventListener('focusin', (ev) => { setTimeout(() => ev.target.scrollIntoView?.({ block: 'nearest' }), 300); });
  // Как только человек начал исправлять ввод, красная подсказка об ошибке пропадает
  dlg.addEventListener('input', () => { const e = document.getElementById('d-error'); if (e) e.hidden = true; });
  dlg.addEventListener('close', () => { sheet = null; });

  return { render, load, onClick, onKey, onChange, news };
}
