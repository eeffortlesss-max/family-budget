// app.js — экраны и кнопки. Расчёты берём из logic.js, данные — из хранилища (store).
import { parseAmount, monthKey, monthTotals, categoryStatus, savingsProgress, sortEntries } from './logic.js';
import { createLocalStore } from './store.js';

const TYPE_NAMES = { expense: 'Трата', income: 'Доход', saving: 'Накопление' };
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

// Защита от «грязного» текста: превращаем <, > и & в безопасные символы.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function start(store) {
  const view = document.getElementById('view');
  const state = { tab: 'home', month: monthKey(new Date()), entries: [], settings: null };

  // ---------- Вспомогательное ----------
  // 125050 -> "1 250,50 MDL"
  const money = (cents) => {
    const n = cents / 100;
    const text = n.toLocaleString('ru-RU', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return esc(`${text} ${state.settings.currency || ''}`.trim());
  };
  // Перевод «копеек» в текст для поля ввода: 125050 -> "1250,5"
  const toInput = (cents) => (cents ? String(cents / 100).replace('.', ',') : '');
  const todayStr = () => {
    const d = new Date();
    return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const shiftMonth = (key, delta) => {
    const [y, m] = key.split('-').map(Number);
    return monthKey(new Date(y, m - 1 + delta, 1));
  };
  const monthTitle = () => {
    const [y, m] = state.month.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  };
  // Эмодзи-иконка категории: ищем по ключевым словам, иначе — ярлычок.
  const ICONS = [
    [/продукт|еда|магазин|супермаркет/i, '🛒'], [/транспорт|авто|бензин|машин|такси/i, '🚌'],
    [/кафе|ресторан|обед|кофе/i, '☕'], [/дом|квартир|коммун|жиль|аренд/i, '🏠'],
    [/дет|ребён|ребен|школ|сад/i, '🧸'], [/здоров|аптек|врач|медиц/i, '💊'],
    [/одежд|обув/i, '👕'], [/подар|праздн/i, '🎁'], [/отдых|путеш|отпуск|развлеч|кино/i, '🎈'],
    [/связь|интернет|телефон/i, '📱'], [/зарплат|доход/i, '💼'], [/другое|прочее|разное/i, '✨'],
  ];
  const iconFor = (name) => (ICONS.find(([re]) => re.test(name)) || [0, '🏷️'])[1];
  const TYPE_ICONS = { expense: '🛍️', income: '💰', saving: '🐷' };
  const entryIcon = (e) => (e.type === 'expense' ? iconFor(e.category) : TYPE_ICONS[e.type]);
  // Дата «2026-12-18» -> «18 декабря»
  const MONTHS_GEN = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const niceDate = (d) => { const [, m, day] = d.split('-').map(Number); return `${day} ${MONTHS_GEN[m - 1]}`; };
  // Кольцо прогресса (inline SVG). ratio от 0 до 1; pathLength=100 упрощает расчёт штриха.
  const ring = (ratio, label, size = 112) => `
    <div class="ring" style="width:${size}px;height:${size}px" role="img" aria-label="Накоплено ${Math.round(ratio * 100)} процентов цели">
      <svg viewBox="0 0 120 120" width="${size}" height="${size}" aria-hidden="true">
        <circle class="ring-bg" cx="60" cy="60" r="50" pathLength="100" />
        ${ratio > 0 ? `<circle class="ring-fg" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="${Math.round(ratio * 100)} 100" transform="rotate(-90 60 60)" />` : ''}
      </svg><div class="ring-label">${label}</div></div>`;
  const header = (title, hello = '') => `
    <header class="top">
      <h1>${title}</h1>${hello ? `<p class="hello">${hello}</p>` : ''}
    </header>
    <div class="month-nav">
      <button class="secondary round" data-month="-1" aria-label="Прошлый месяц">‹</button>
      <div class="month-name">${monthTitle()}</div>
      <button class="secondary round" data-month="1" aria-label="Следующий месяц">›</button>
    </div>`;

  async function reload() {
    state.entries = await store.listEntries();
    state.settings = await store.getSettings();
    // Пока человек печатает в поле (лимит, цель, настройки), экран не перерисовываем,
    // иначе набранный текст пропадёт, когда второй добавит запись. Данные уже обновлены.
    const a = document.activeElement;
    if (view.contains(a) && a.matches('input, select')) return;
    render();
  }

  // ---------- Экраны ----------
  function homeScreen() {
    const t = monthTotals(state.entries, state.month);
    const sp = savingsProgress(state.entries, state.month, state.settings.goal);
    const list = sortEntries(state.entries.filter((e) => e.date.startsWith(state.month))).slice(0, 10);
    const rows = list.length
      ? list.map((e) => `
        <div class="entry">
          <span class="ico" aria-hidden="true">${entryIcon(e)}</span>
          <div class="grow"><div class="title">${esc(e.category)} <span class="muted">· ${esc(e.who)}</span></div><div class="muted">${esc(TYPE_NAMES[e.type])}, ${esc(niceDate(e.date))}</div></div>
          <div class="sum ${esc(e.type)}">${e.type === 'income' ? '+' : e.type === 'saving' ? '→' : '−'}${money(e.amount)}</div>
          <button class="ghost" data-del="${esc(e.id)}" aria-label="Удалить запись">✕</button>
        </div>`).join('')
      : `<div class="empty"><div class="empty-ico" aria-hidden="true">🌱</div><b>Здесь пока тихо</b><p class="muted">В этом месяце записей ещё нет. Добавьте первую трату или доход.</p><button data-open-add>Добавить трату</button></div>`;
    const noteLeft = t.left < 0 ? 'Расходы больше доходов. Давайте притормозим' : t.income === 0 && t.expense === 0 ? 'Добавьте доходы, и мы посчитаем остаток' : 'Можно спокойно планировать';
    const pct = Math.round(sp.ratio * 100);
    const ringBlock = sp.target
      ? `${ring(sp.ratio, `<b>${pct}%</b>`)}<div class="grow"><div class="muted">🐷 Копилка месяца</div><div class="mid">${money(sp.saved)}</div><div class="muted">из ${money(sp.target)}</div></div>`
      : `${ring(0, '<b>🐷</b>')}<div class="grow"><div class="muted">🐷 Копилка месяца</div><div class="mid">${money(sp.saved)}</div><div class="muted">Цель не задана — загляните во вкладку «Копилка»</div></div>`;
    return `${header('Главная', 'Как у нас дела с деньгами')}
      <div class="card hero ${t.left < 0 ? 'neg' : ''}"><div class="hero-cap">Осталось на месяц</div>
        <div class="big ${t.left < 0 ? 'negative' : ''}">${money(t.left)}</div>
        <div class="hero-note">${noteLeft}</div>
        <div class="chips"><span class="chip">💰 Доходы ${money(t.income)}</span><span class="chip">🛍️ Траты ${money(t.expense)}</span></div></div>
      <div class="card ring-card">${ringBlock}</div>
      <h2>Последние записи</h2><div class="card list">${rows}</div>`;
  }

  function budgetScreen() {
    const status = categoryStatus(state.entries, state.month, state.settings.limits);
    const names = state.settings.categories;
    const rows = names.map((name) => {
      const s = status.find((x) => x.category === name) || { spent: 0, limit: 0, ratio: 0, state: 'ok' };
      const note = s.state === 'over' ? `<div class="error note">Лимит превышен на ${money(s.spent - s.limit)}</div>`
        : s.state === 'warn' ? '<div class="note warn-text">Почти весь лимит</div>'
          : s.limit ? `<div class="muted note">Осталось ${money(s.limit - s.spent)}</div>` : '';
      return `<div class="card cat ${s.state === 'over' ? 'is-over' : ''}">
        <div class="cat-head"><span class="ico" aria-hidden="true">${iconFor(name)}</span><b class="grow">${esc(name)}</b><span class="spent">${money(s.spent)}</span></div>
        <div class="bar"><i class="${s.state}" style="width:${Math.min(100, Math.round(s.ratio * 100))}%"></i></div>
        ${note}
        <label class="field">Лимит на месяц
          <input data-limit="${esc(name)}" inputmode="decimal" value="${toInput(s.limit)}" placeholder="без лимита"></label>
      </div>`;
    }).join('');
    return `${header('Бюджет', 'Лимиты по категориям')}${rows}`;
  }

  function savingsScreen() {
    const sp = savingsProgress(state.entries, state.month, state.settings.goal);
    const msg = !sp.target ? 'Задайте цель, чтобы видеть прогресс.' : sp.onTrack ? 'Цель месяца выполнена 🎉' : `Осталось отложить ${money(sp.target - sp.saved)}`;
    return `${header('Копилка', 'Откладываем вместе')}
      <div class="card savings">
        <div class="ring-center">${ring(sp.ratio, `<b>${Math.round(sp.ratio * 100)}%</b><small>цели</small>`, 176)}</div>
        <div class="center"><div class="mid">${money(sp.saved)}</div>
          <div class="muted">${sp.target ? 'из ' + money(sp.target) : 'цель не задана'}</div></div>
        <div class="goal-msg ${sp.onTrack ? 'done' : ''}">${msg}</div>
        <label class="field">Сколько откладываем в месяц
          <input id="goal" inputmode="decimal" value="${toInput(state.settings.goal.monthlyAmount)}" placeholder="например 5000"></label>
        <div class="muted">Чтобы отложить деньги, нажмите «+» и выберите «Накопление».</div>
      </div>`;
  }

  function summaryScreen() {
    const spent = categoryStatus(state.entries, state.month, {}).filter((s) => s.spent > 0).sort((a, b) => b.spent - a.spent);
    const t = monthTotals(state.entries, state.month);
    const max = spent.length ? spent[0].spent : 1;
    const rows = spent.length
      ? spent.map((s) => `<div class="chart-row"><span><i aria-hidden="true">${iconFor(s.category)}</i> ${esc(s.category)}</span><div class="bar"><i style="width:${Math.round((s.spent / max) * 100)}%"></i></div><span class="amt">${money(s.spent)}</span></div>`).join('')
      : '<div class="empty"><div class="empty-ico" aria-hidden="true">📊</div><b>Трат пока нет</b><p class="muted">Как только появятся траты, здесь будет видно, куда ушли деньги.</p></div>';
    const sp = savingsProgress(state.entries, state.month, state.settings.goal);
    return `${header('Итоги месяца', 'Что получилось')}
      <div class="card stats">
        <div class="stat"><span>💰 Доходы</span><b>${money(t.income)}</b></div>
        <div class="stat"><span>🛍️ Траты</span><b>${money(t.expense)}</b></div>
        <div class="stat"><span>🐷 Отложено</span><b>${money(sp.saved)}</b></div>
        <div class="stat total ${t.left < 0 ? 'negative' : ''}"><span>Осталось</span><b>${money(t.left)}</b></div></div>
      <h2>Куда ушли деньги</h2><div class="card">${rows}</div>`;
  }

  function settingsScreen() {
    const s = state.settings;
    const familyCode = store.currentUser?.()?.familyCode; // есть только в облачной версии
    const currencies = ['MDL', 'RUB', 'UAH', 'EUR', 'USD', 'RON'];
    return `<header class="top"><h1>Настройки</h1><p class="hello">Подстроим приложение под вас</p></header>
      <div class="card">
        <label class="field">Валюта
          <select id="set-currency">${!s.currency ? '<option value="">— выберите —</option>' : ''}${currencies.map((c) => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label class="field">Имя первого
          <input id="set-who0" value="${esc(s.who[0])}"></label>
        <label class="field">Имя второго
          <input id="set-who1" value="${esc(s.who[1])}"></label>
        <label class="field">Категории (через запятую)
          <input id="set-cats" value="${esc(s.categories.join(', '))}"></label>
        <button id="save-settings">Сохранить настройки</button>
      </div>
      ${familyCode ? `<div class="card"><div class="muted">👨‍👩‍👧 Код семьи (для второго человека)</div><div class="big code">${esc(familyCode)}</div>
        <div class="row"><button class="secondary" id="copy-code">Скопировать код</button><button class="secondary" id="sign-out">Выйти</button></div></div>` : ''}`;
  }

  const screens = { home: homeScreen, budget: budgetScreen, savings: savingsScreen, summary: summaryScreen, settings: settingsScreen };

  function render() {
    // Если валюта ещё не выбрана — сначала отправляем в настройки.
    if (!state.settings.currency && state.tab !== 'settings') state.tab = 'settings';
    view.innerHTML = screens[state.tab]();
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
  }

  // ---------- Действия на экране (нажатия делаем «на лету» через view) ----------
  view.addEventListener('click', async (ev) => {
    const el = ev.target.closest('button');
    if (!el) return;
    if (el.dataset.month) { state.month = shiftMonth(state.month, Number(el.dataset.month)); render(); }
    if (el.hasAttribute('data-open-add')) openAdd();
    if (el.dataset.del) {
      const e = state.entries.find((x) => x.id === el.dataset.del);
      if (e && confirm(`Удалить запись «${e.category}» на ${money(e.amount)}?`)) await store.deleteEntry(e.id);
    }
    if (el.id === 'copy-code') { await navigator.clipboard?.writeText(store.currentUser().familyCode); el.textContent = 'Скопировано'; }
    if (el.id === 'sign-out' && confirm('Выйти из аккаунта?')) { await store.signOut(); location.reload(); }
    if (el.id === 'save-settings') {
      const cur = document.getElementById('set-currency').value;
      if (!cur) { alert('Выберите валюту'); return; }
      const cats = document.getElementById('set-cats').value.split(',').map((c) => c.trim()).filter(Boolean);
      state.tab = 'home'; // переключаем заранее: после сохранения экран перерисуется сам
      await store.saveSettings({
        ...state.settings, currency: cur, categories: cats.length ? cats : state.settings.categories,
        who: [document.getElementById('set-who0').value.trim() || 'Я', document.getElementById('set-who1').value.trim() || 'Вторая половинка'],
      });
    }
  });
  // Лимиты и цель сохраняются, когда поле «потеряло фокус» (change).
  view.addEventListener('change', async (ev) => {
    const el = ev.target;
    if (el.dataset.limit) {
      const limits = { ...state.settings.limits };
      const v = el.value.trim() === '' ? 0 : parseAmount(el.value);
      if (v === null) { el.value = toInput(limits[el.dataset.limit]); return; }
      if (v === 0) delete limits[el.dataset.limit]; else limits[el.dataset.limit] = v;
      await store.saveSettings({ ...state.settings, limits });
    }
    if (el.id === 'goal') {
      const v = el.value.trim() === '' ? 0 : parseAmount(el.value);
      if (v === null) { el.value = toInput(state.settings.goal.monthlyAmount); return; }
      await store.saveSettings({ ...state.settings, goal: { monthlyAmount: v } });
    }
  });
  document.getElementById('tabs').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (b) { state.tab = b.dataset.tab; render(); }
  });

  // ---------- Окно «Новая запись» ----------
  const dlg = document.getElementById('add-dialog');
  const amountEl = document.getElementById('amount');
  const errEl = document.getElementById('amount-error');
  function openAdd() {
    if (!state.settings.currency) { state.tab = 'settings'; render(); return; }
    const cat = document.getElementById('category');
    cat.innerHTML = state.settings.categories.map((c) => `<option>${esc(c)}</option>`).join('');
    document.getElementById('who').innerHTML = state.settings.who.map((w) => `<option>${esc(w)}</option>`).join('');
    document.getElementById('date').value = todayStr();
    amountEl.value = ''; errEl.hidden = true;
    document.querySelector('input[name=type][value=expense]').checked = true; // каждый раз начинаем с «Трата»
    dlg.showModal();
    amountEl.focus();
  }
  document.getElementById('add-btn').addEventListener('click', openAdd);
  document.getElementById('cancel-btn').addEventListener('click', () => dlg.close());
  document.getElementById('add-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const amount = parseAmount(amountEl.value);
    if (amount === null) { errEl.hidden = false; amountEl.focus(); return; }
    const saveBtn = document.getElementById('save-btn');
    if (saveBtn.disabled) return; // защита от двойного нажатия
    saveBtn.disabled = true;
    await store.addEntry({
      type: document.querySelector('input[name=type]:checked').value,
      amount, category: document.getElementById('category').value,
      who: document.getElementById('who').value, date: document.getElementById('date').value || todayStr(),
    });
    dlg.close();
    saveBtn.disabled = false;
  });

  store.subscribe(reload); // любое изменение данных — перерисовать экран
  await reload();
}

// Регистрируем сервис-воркер (офлайн-режим и установка на экран).
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');

// ---------- Вход и семья (только для облачного хранилища) ----------
// Рисует экран входа и ждёт, пока человек войдёт и попадёт в семью.
export function authScreen(store, root = document) {
  const view = root.getElementById('view');
  root.getElementById('tabs').hidden = true;
  root.getElementById('add-btn').hidden = true;
  // Показываем понятную фразу и в скобках технический код: так проще найти причину.
  const friendly = (err) => `${friendlyText(err)} [${String(err.code || err.message || 'неизвестно').slice(0, 80)}]`;
  const friendlyText = (err) => {
    const c = String(err.code || err.message || '');
    if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Неверная почта или пароль.';
    if (c.includes('email-already-in-use')) return 'Эта почта уже зарегистрирована. Нажмите «Войти».';
    if (c.includes('weak-password')) return 'Пароль слишком короткий (минимум 6 символов).';
    if (c.includes('invalid-email')) return 'Проверьте адрес почты.';
    if (c.includes('permission-denied') || c.includes('not-found')) return 'Такой семьи нет или в ней уже двое. Проверьте код.';
    if (c.includes('network') || c.includes('timeout') || c.includes('unavailable')) return 'Нет связи с облаком. Проверьте интернет и попробуйте ещё раз.';
    return 'Не получилось. Попробуйте ещё раз.';
  };

  return new Promise((resolve) => {
    function showLogin(message = '') {
      view.innerHTML = `<h1>Вход</h1><div class="card">
        <label class="field">Почта <input id="a-email" type="email" autocomplete="email"></label>
        <label class="field">Пароль <input id="a-pass" type="password" autocomplete="current-password"></label>
        <div class="error" id="a-msg">${esc(message)}</div>
        <div class="row"><button class="secondary" id="a-up">Создать аккаунт</button><button id="a-in">Войти</button></div></div>`;
      const go = (method) => async (ev) => {
        const btn = ev.currentTarget; btn.disabled = true;
        try { await store[method](view.querySelector('#a-email').value.trim(), view.querySelector('#a-pass').value); next(); }
        catch (e) { view.querySelector('#a-msg').textContent = friendly(e); btn.disabled = false; }
      };
      view.querySelector('#a-in').onclick = go('signIn');
      view.querySelector('#a-up').onclick = go('signUp');
    }
    function showFamily(message = '', code = '') {
      view.innerHTML = `<h1>Ваша семья</h1><div class="card">
        ${code ? `<div class="muted">Код семьи — отправьте его второму человеку:</div><div class="big" id="a-code">${esc(code)}</div>
          <div class="row"><button id="a-done">Продолжить</button></div>` : `
        <button id="a-new" style="width:100%">Создать семью</button>
        <h2>Или вступить по коду</h2>
        <label class="field">Код семьи <input id="a-code-in" autocapitalize="characters" autocomplete="off"></label>
        <div class="error" id="a-msg">${esc(message)}</div>
        <button id="a-join" style="width:100%">Вступить</button>`}</div>`;
      if (code) { view.querySelector('#a-done').onclick = finish; return; }
      // Создание и вступление требуют интернета: кнопка блокируется, пока идёт запрос.
      view.querySelector('#a-new').onclick = async (ev) => {
        const btn = ev.currentTarget; btn.disabled = true; btn.textContent = 'Подождите…';
        try { showFamily('', await store.createFamily()); }
        catch (e) { btn.disabled = false; btn.textContent = 'Создать семью'; view.querySelector('#a-msg').textContent = friendly(e); }
      };
      view.querySelector('#a-join').onclick = async (ev) => {
        const btn = ev.currentTarget; btn.disabled = true;
        try { await store.joinFamily(view.querySelector('#a-code-in').value); finish(); }
        catch (e) { btn.disabled = false; view.querySelector('#a-msg').textContent = friendly(e); }
      };
    }
    function next() { store.currentUser()?.familyCode ? finish() : showFamily(); }
    function finish() {
      root.getElementById('tabs').hidden = false;
      root.getElementById('add-btn').hidden = false;
      resolve();
    }
    store.currentUser() ? next() : showLogin();
  });
}

// ---------- Запуск ----------
// Если в firebase-config.js заполнены настройки — работаем через облако, иначе локально.
// Показывает любую неожиданную ошибку красной плашкой сверху (чтобы не было пустого экрана).
function showFatal(err) {
  const d = document.createElement('div');
  d.textContent = `Ошибка: ${String(err?.code || err?.message || err).slice(0, 160)}`;
  d.style.cssText = 'position:fixed;top:0;left:0;right:0;padding:12px;background:#c0392b;color:#fff;z-index:99;font-size:14px';
  document.body.append(d);
}
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => showFatal(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => showFatal(e.reason));
}

async function boot() {
  const { firebaseConfig } = await import('./firebase-config.js');
  if (firebaseConfig && firebaseConfig.apiKey) {
    document.getElementById('view').innerHTML = '<div class="empty muted">Загрузка…</div>';
    try {
      const { createFirebaseStore } = await import('./firebase-store.js');
      const store = await createFirebaseStore(firebaseConfig);
      await authScreen(store);
      return start(store);
    } catch (e) {
      // Не переключаемся молча на локальный режим: данные разъехались бы с партнёром.
      console.error('Облако недоступно:', e);
      const reason = String(e?.code || e?.message || e).slice(0, 120);
      document.getElementById('tabs').hidden = true;
      document.getElementById('add-btn').hidden = true;
      document.getElementById('view').innerHTML = `<h1>Облако недоступно</h1><div class="card">
        <p>Не получилось подключиться. Проверьте интернет и попробуйте ещё раз. Ваши данные не потеряны.</p>
        <p class="muted">Код: ${esc(reason)}</p>
        <button id="retry" style="width:100%">Повторить</button></div>`;
      document.getElementById('retry').onclick = () => location.reload();
      return;
    }
  }
  return start(createLocalStore());
}

if (typeof document !== 'undefined' && !globalThis.__NO_AUTOSTART__) boot();
