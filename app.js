// app.js — экраны и кнопки. Расчёты берём из logic.js, данные — из хранилища (store).
import { parseAmount, monthKey, monthTotals, categoryStatus, savingsProgress, sortEntries, bigGoalProgress, entriesToCsv, DEFAULT_SETTINGS, mandatoryDue, newLimitAlerts, toPrb, fromPrb, lastMonths, seriesFor, categoryTotalsFor, analyzePeriod, insightLines } from './logic.js';
import { incomeExpenseChart, balanceChart } from './charts.js';
import { createLocalStore } from './store.js';
import { createFoodUI } from './food-ui.js';
import { createDateUI } from './date-ui.js';
import { parseSmsAll } from './sms-logic.js';

const TYPE_NAMES = { expense: 'Трата', income: 'Доход', saving: 'Накопление' };
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

// Защита от «грязного» текста: превращаем <, > и & в безопасные символы.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Четыре ночных оформления (четвёртое — «Зима», winter): «Лес» (matcha), «Сияние» (graphite), «Океан» (sakura); ключи прежние, чтобы выбор не потерялся. Выбранное помним в телефоне. Прежние названия переводим на ближайшие.
const DESIGNS = [['matcha', 'Лес', '#0A2415'], ['graphite', 'Сияние', '#000000'], ['sakura', 'Океан', '#030A14'], ['winter', 'Зима', '#050C17']];
const design = () => {
  const saved = localStorage.getItem('design');
  if (DESIGNS.some((d) => d[0] === saved)) return saved;
  if (saved === 'night' || saved === 'sunset') return 'graphite';
  if (saved === 'warm' || saved === 'paper') return 'matcha';
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'graphite' : 'matcha'; // первый запуск: по теме телефона
};
function setDesign(name) {
  localStorage.setItem('design', name);
  document.documentElement.dataset.design = name;
  // Цвет строки состояния телефона подстраиваем под оформление.
  const color = (DESIGNS.find((d) => d[0] === name) || DESIGNS[0])[2];
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => { m.content = color; });
}
// Двойное нажатие и щипок не увеличивают экран (на iPhone для этого нужны ещё и события gesture*)
['gesturestart', 'gesturechange', 'gestureend'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault()));
setDesign(design());

export async function start(store) {
  const view = document.getElementById('view');
  const state = { openCats: new Set(), rows: 10, tab: 'home', sview: 'savings', bview: 'cats', dynMonths: 6, month: monthKey(new Date()), entries: [], settings: null, hide: localStorage.getItem('hide-money') === '1' }; // hide — режим «инкогнито»: суммы скрыты

  // ---------- Вспомогательное ----------
  // 125050 -> "1 250,50 MDL"
  const nfInt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }); // целые суммы
  const nfFrac = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); // с копейками
  // Настоящая сумма (для вкладки «Продукты» и полей ввода)
  const realMoney = (cents) => {
    const n = cents / 100;
    const text = (n % 1 ? nfFrac : nfInt).format(n);
    return esc(`${text} ${state.settings.currency || ''}`.trim());
  };
  // Сумма на экране: в режиме «инкогнито» вместо цифр точки
  const money = (cents) => (state.hide ? esc(`•••• ${state.settings.currency || ''}`.trim()) : realMoney(cents));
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
  // Смотрим ли мы сейчас прошлый месяц (не текущий)
  const isPastMonth = () => state.month < monthKey(new Date());
  // Дата для новой записи: в текущем месяце — сегодня, в другом — последний день того месяца,
  // чтобы забытую запись можно было добавить «задним числом» в нужный месяц
  const defaultDate = () => {
    if (state.month === monthKey(new Date())) return todayStr();
    const [y, m] = state.month.split('-').map(Number);
    return `${state.month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  };
  const monthTitle = () => {
    const [y, m] = state.month.split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  };
  // Иконки: простые линейные SVG (одинаково выглядят на iPhone и Android).
  // У каждой категории свой цвет (hue) — иконка лежит на мягкой цветной плашке.
  const SVG = {
    cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
    bus: '<path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>',
    coffee: '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    shirt: '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
    market: '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-4h4v4"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
    briefcase: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
    bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    up: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    piggy: '<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z"/><path d="M2 9v1c0 1.1.9 2 2 2h1"/><path d="M16 11h.01"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M9.9 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    cat: '<path d="M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7.14-.42 7.74 0 .6.7 1.41.7 3.26C21 18.2 16.5 21 12 21s-9-2.8-9-7.74c0-1.85.7-2.66.7-3.26 0-.6-1.82-7.16-.42-7.74 1.39-.58 4.64.26 6.42 2.26.65-.17 1.33-.26 2-.26z"/><path d="M8 14v.5"/><path d="M16 14v.5"/><path d="M11.25 16.25h1.5L12 17l-.75-.75z"/>',
    book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    microwave: '<rect width="20" height="15" x="2" y="4" rx="2"/><rect width="8" height="7" x="6" y="8" rx="1"/><path d="M18 8v7"/><path d="M6 19v2"/><path d="M18 19v2"/>',
    pulse: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
    ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
    dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
    dollar: '<circle cx="12" cy="12" r="10"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 18V6"/>',
    euro: '<circle cx="12" cy="12" r="10"/><path d="M15.5 8.5a5 5 0 1 0 0 7"/><path d="M7 11h6M7 13.5h6"/>',
    bulb: '<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V18h6v-1.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/>',
    fuel: '<line x1="3" x2="15" y1="22" y2="22"/><line x1="4" x2="14" y1="9" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2 2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
    sprout: '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
  };
  const icon = (key, size = 22) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[key]}</svg>`;
  // [слово в названии, иконка, цвет]
  // Иконка по названию категории. Порядок важен: сначала самые точные («учёба» -> учебник, «Мия (кошка)» -> кошка).
  const ICONS = [
    [/мия|кошк|котик|питомец/i, 'cat', 30], [/учеб|учён|универ|школ|курс|репетитор/i, 'book', 270],
    [/микроволн|рассроч|техник|телевиз|холодил/i, 'microwave', 210], [/коммун|свет|электр|газ\b|водоснаб/i, 'bulb', 50], [/аренд|квартир|жиль|ипотек|\bдом\b/i, 'home', 250],
    [/связ|интернет|телефон|мобильн/i, 'phone', 190], [/продукт|еда|магазин|супермаркет/i, 'cart', 145],
    [/бензин|топлив|заправ/i, 'fuel', 25], [/транспорт|авто|машин|такси|проезд/i, 'bus', 215],
    [/здоров|аптек|врач|медиц|лекарств/i, 'pulse', 355], [/одежд|обув/i, 'shirt', 285],
    [/развлеч|кино|отдых|путеш|отпуск|игр/i, 'ticket', 320], [/кафе|ресторан|обед|кофе/i, 'coffee', 28],
    [/дет|ребён|ребен|сад/i, 'smile', 330], [/подар|праздн/i, 'gift', 315],
    [/зарплат|доход/i, 'briefcase', 160], [/другое|прочее|разное/i, 'dots', 220],
  ];
  // Плашка с иконкой. Для своих категорий цвет берём из «хеша» названия, чтобы он всегда был одинаковым.
  const plate = (key, hue, size = 22) => `<span class="ico" style="--h:${hue}" aria-hidden="true">${icon(key, size)}</span>`;
  const iconFor = (name) => {
    const hit = ICONS.find(([re]) => re.test(name));
    if (hit) return plate(hit[1], hit[2]);
    let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return plate('tag', h);
  };
  const TYPE_PLATES = { expense: ['bag', 20], income: ['up', 150], saving: ['piggy', 195] };
  const entryIcon = (e) => (e.type === 'expense' ? iconFor(e.category) : plate(...TYPE_PLATES[e.type]));
  // Дата «2026-12-18» -> «18 декабря»
  const MONTHS_GEN = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const niceDate = (d) => { const [, m, day] = d.split('-').map(Number); return `${day} ${MONTHS_GEN[m - 1]}`; };
  // ----- Курсы валют и обязательные траты -----
  const SYMBOL = { USD: 'USD', EUR: 'EUR' }; // подписи валют: просто код, без знаков $ и €
  // Курс, введённый вручную (запасной), и курс, который берётся автоматически (rates.json: официальный курс Банка Приднестровья)
  const ratesManual = () => ({ ...DEFAULT_SETTINGS.rates, ...(state.settings.rates || {}) });
  const ratesAutoOn = () => state.settings.rates?.auto !== false && state.ratesAuto?.USD > 0; // галочка «автоматически» включена и файл загрузился
  const rates = () => { // копеек за 1 $ / 1 €
    const m = ratesManual(); const a = state.ratesAuto;
    const up = m.markup || 0; // надбавка к официальному курсу
    return ratesAutoOn() ? { ...m, USD: a.USD + up, EUR: a.EUR > 0 ? a.EUR + up : m.EUR, updated: a.updated } : m;
  };
  const mandatory = () => state.settings.mandatory || {};
  // Цена бензина А-95: сначала автоматическая (fuel.json на сайте обновляется раз в час с сайта Шерифа), иначе введённая вручную
  const fuelNow = () => (state.fuelAuto?.a95 > 0 ? state.fuelAuto : (state.settings.fuel || {}));
  // Файлы fuel.json и rates.json на сайте обновляются раз в час (GitHub Actions). Читаем оба.
  async function loadAuto() {
    const get = async (name) => { try { const res = await fetch(`./${name}`, { cache: 'no-cache' }); return res.ok ? await res.json() : null; } catch (e) { return null; } }; // нет сети — останутся ручные значения
    const [f, r] = await Promise.all([get('fuel.json'), get('rates.json')]);
    if (f && f.a95 > 0) state.fuelAuto = f;
    if (r && r.USD > 0) state.ratesAuto = r;
    const a = document.activeElement;
    if ((state.tab === 'home' || state.tab === 'settings') && !(view.contains(a) && a.matches('input, select'))) render();
  }
  // Категории: обязательные всегда первыми, дальше остальные в своём порядке
  const orderedCats = (extra) => {
    const cats = [...state.settings.categories]; if (extra && !cats.includes(extra)) cats.push(extra);
    return [...cats.filter((c) => mandatory()[c]), ...cats.filter((c) => !mandatory()[c])];
  };
  // 600 + 'USD' -> «6 $»
  // Сумма в чужой валюте (250 USD). В режиме «инкогнито» вместо цифр точки, как у обычных сумм.
  const foreignText = (cents, cur) => esc(`${state.hide ? '••••' : (cents / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}\u00A0${SYMBOL[cur] || cur}`);
  const rateText = (kop) => (kop / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const daysAgo = (day) => (day ? Math.floor((Date.now() - new Date(`${day}T12:00:00`).getTime()) / 86400000) : 999);
  // Красная плашка-уведомление сверху (пропадает через 7 секунд или по нажатию)
  let alertEl = null; let alertTimer = null;
  function showAlert(lines) {
    if (!alertEl) { alertEl = document.createElement('div'); alertEl.className = 'app-alert'; alertEl.setAttribute('role', 'alert'); document.body.append(alertEl); alertEl.addEventListener('click', () => { alertEl.hidden = true; }); }
    alertEl.innerHTML = lines.map((l) => `<div>${esc(l)}</div>`).join('');
    alertEl.hidden = false;
    clearTimeout(alertTimer); alertTimer = setTimeout(() => { alertEl.hidden = true; }, 7000);
  }
  // Кольцо прогресса (inline SVG). ratio от 0 до 1; pathLength=100 упрощает расчёт штриха.
  const ring = (ratio, label, size = 112) => `
    <div class="ring" style="width:${size}px;height:${size}px" role="img" aria-label="Накоплено ${Math.round(ratio * 100)} процентов цели">
      <svg viewBox="0 0 120 120" width="${size}" height="${size}" aria-hidden="true">
        <circle class="ring-bg" cx="60" cy="60" r="50" pathLength="100" />
        ${ratio > 0 ? `<circle class="ring-fg" cx="60" cy="60" r="50" pathLength="100" stroke-dasharray="${Math.round(ratio * 100)} 100" transform="rotate(-90 60 60)" />` : ''}
      </svg><div class="ring-label">${label}</div></div>`;
  // Большая цель: «накопить X к дате». Считается по всем накоплениям за всё время.
  const bigGoal = () => bigGoalProgress(state.entries, state.settings.bigGoal);
  const bigGoalText = (g) => g.done ? 'Цель достигнута!'
    : g.perMonth ? `Осталось ${money(g.left)}. Чтобы успеть, откладывайте ${money(g.perMonth)} в месяц`
      : g.monthsLeft !== null && g.monthsLeft <= 0 ? `Срок вышел. Осталось ${money(g.left)}` : `Осталось ${money(g.left)}`;
  // Шапка со значком-глазом (без выбора месяца) — для «Вдвоём»
  const topOnly = (title, hello = '') => `
    <header class="top">
      <h1>${title}</h1>${hello ? `<p class="hello">${hello}</p>` : ''}
      <button type="button" class="eye ${state.hide ? 'on' : ''}" data-hide aria-pressed="${state.hide}" aria-label="${state.hide ? 'Показать суммы' : 'Скрыть суммы (если кто-то смотрит)'}">${icon(state.hide ? 'eyeoff' : 'eye', 22)}</button>
    </header>`;
  const header = (title, hello = '') => `${topOnly(title, hello)}
    <div class="month-nav">
      <button class="secondary round" data-month="-1" aria-label="Прошлый месяц">‹</button>
      <div class="month-name">${monthTitle()}</div>
      <button class="secondary round" data-month="1" aria-label="Следующий месяц">›</button>
    </div>
    ${isPastMonth() ? `<div class="past-note">${icon('pencil', 16)}<span>Прошлый месяц: записи можно добавлять и менять, итоги пересчитаются</span></div>` : ''}`;

  // Вкладка «Продукты» живёт в food-ui.js; ей нужны только эти помощники.
  const food = createFoodUI({
    store, esc, money: realMoney, icon, toInput, todayStr, niceDate,
    settings: () => state.settings, entries: () => state.entries, refresh: () => render(),
  });
  // Вкладка «Вдвоём» (лежит внутри «Копилки») живёт в date-ui.js. Режим «инкогнито» её не касается: цены тут всегда видны, ничего не размывается.
  const dates = createDateUI({
    store, esc, money: realMoney, icon, toInput, todayStr, niceDate,
    settings: () => state.settings, refresh: () => render(),
    familyCode: () => store.currentUser?.()?.familyCode || null, // есть только в облачной версии
  });
  const onDates = () => state.tab === 'savings' && state.sview === 'dates'; // сейчас открыт экран «Вдвоём»?
  // Красная точка на вкладке «Копилка», если вторая половинка что-то предложила (меняем только значок, экран не перерисовываем)
  const paintBadge = () => document.querySelector('#tabs [data-tab=savings]')?.classList.toggle('has-news', dates.news().total > 0);

  async function reload() {
    state.entries = await store.listEntries();
    state.settings = await store.getSettings();
    // Один раз переводим старые настройки на новый список категорий, обязательные траты и курс
    if (!state.settings.v2) {
      state.settings = { ...state.settings, categories: [...DEFAULT_SETTINGS.categories], mandatory: { ...DEFAULT_SETTINGS.mandatory, ...(state.settings.mandatory || {}) }, rates: { ...DEFAULT_SETTINGS.rates, ...(state.settings.rates || {}) }, v2: true };
      await store.saveSettings(state.settings);
    }
    // Один раз добавляем «коммуналку» в список (она меняется каждый месяц, поэтому не «обязательный платёж» с фиксированной суммой)
    if (!state.settings.utilities) {
      const cats = state.settings.categories || [];
      if (!cats.some((c) => /коммун/i.test(c))) {
        const i = cats.indexOf('оплата связи');
        cats.splice(i >= 0 ? i + 1 : 0, 0, 'коммуналка');
      }
      state.settings = { ...state.settings, categories: [...cats], utilities: true };
      await store.saveSettings(state.settings);
    }
    if (onDates()) await dates.load(); // данные «Вдвоём» читаем сразу, когда экран открыт
    else dates.load(true).then(paintBadge); // иначе в фоне, чтобы на вкладке была точка «есть новое»
    if (state.tab === 'food') await food.load(); // данные «Продуктов» читаем, только когда вкладка открыта
    // Пока человек печатает в поле (лимит, цель, настройки), экран не перерисовываем,
    // иначе набранный текст пропадёт, когда второй добавит запись. Данные уже обновлены.
    const a = document.activeElement;
    if (view.contains(a) && a.matches('input, select')) return;
    render();
  }

  // ---------- Экраны ----------
  // Красная урна справа: появляется, когда запись сдвинули пальцем влево
  const delBtnHtml = (e) => `<button type="button" class="row-del" data-del="${esc(e.id)}" aria-label="Удалить запись: ${esc(e.category)}">${icon('trash', 22)}</button>`;
  function homeScreen() {
    const t = monthTotals(state.entries, state.month, mandatory());
    const sp = savingsProgress(state.entries, state.month, state.settings.goal);
    const list = sortEntries(state.entries.filter((e) => e.date.startsWith(state.month)));
    const shown = list.slice(0, state.rows); // длинный список рисуем порциями, чтобы не тормозило
    const rows = list.length
      ? shown.map((e) => `
        <div class="entry" data-edit="${esc(e.id)}" role="button" tabindex="0" aria-label="Изменить запись: ${esc(e.category)}">
          ${entryIcon(e)}
          <div class="grow"><div class="title">${esc(e.category)} <span class="muted">· ${esc(e.who)}</span></div><div class="muted">${esc(TYPE_NAMES[e.type])}, ${esc(niceDate(e.date))}${e.origCur ? ` · ${foreignText(e.origAmount, e.origCur)}` : ''}</div>${e.note ? `<div class="entry-note">${esc(e.note)}</div>` : ''}</div>
          <div class="sum ${esc(e.type)}">${e.type === 'income' ? '+' : e.type === 'saving' ? '→' : '−'}${money(e.amount)}</div>
          <span class="edit-hint" aria-hidden="true">${icon('pencil', 15)}</span>${delBtnHtml(e)}
        </div>`).join('')
      : `<div class="empty"><div class="empty-ico" aria-hidden="true">${icon('receipt', 40)}</div><b>Здесь пока ничего нет</b><p class="muted">В этом месяце записей ещё нет. Добавьте первую трату или доход.</p><button data-open-add>Добавить трату</button></div>`;
    const noteLeft = t.left < 0 ? 'Расходы больше доходов. Давайте притормозим' : t.income === 0 && t.expense === 0 ? 'Добавьте доходы, и мы посчитаем остаток' : 'Можно спокойно планировать';
    const pct = Math.round(sp.ratio * 100);
    const ringBlock = sp.target
      ? `${ring(sp.ratio, `<b>${pct}%</b>`)}<div class="grow"><div class="muted">${icon('piggy', 16)} Копилка месяца</div><div class="mid">${money(sp.saved)}</div><div class="muted">из ${money(sp.target)}</div></div>`
      : `${ring(0, `<b>${icon('piggy', 30)}</b>`)}<div class="grow"><div class="muted">${icon('piggy', 16)} Копилка месяца</div><div class="mid">${money(sp.saved)}</div><div class="muted">Цель не задана — загляните во вкладку «Копилка»</div></div>`;
    return `${header('Главная', 'Как у нас дела с деньгами')}
      ${ratesStrip()}
      <div class="card hero ${t.left < 0 ? 'neg' : ''}"><div class="hero-cap">Осталось на месяц</div>
        <div class="big ${t.left < 0 ? 'negative' : ''}">${money(t.left)}</div>
        <div class="hero-note">${noteLeft}</div>
        <div class="chips"><span class="chip">${icon('up', 16)} Доходы ${money(t.income)}</span><span class="chip">${icon('bag', 16)} Траты ${money(t.expense)}</span></div></div>
      <div class="card ring-card">${ringBlock}</div>
      ${bigGoal().target ? (() => { const g = bigGoal(); return `<div class="card"><div class="muted">${icon('star', 16)} ${esc(state.settings.bigGoal.name || 'Большая цель')}</div>
        <div class="mid">${money(g.saved)} <span class="muted">из ${money(g.target)}</span></div>
        <div class="bar"><i style="width:${Math.round(g.ratio * 100)}%"></i></div><div class="muted">${bigGoalText(g)}</div></div>`; })() : ''}
      ${limitCard()}
      ${summaryCard()}
      <h2>${state.rows > 10 ? 'Записи месяца' : 'Последние записи'}</h2><div class="card list">${rows}</div>
      ${list.length > shown.length ? `<button class="secondary wide" data-show-all>Показать ещё (${Math.min(50, list.length - shown.length)} из ${list.length - shown.length})</button>` : ''}
      ${state.rows > 10 && list.length > 10 ? '<button class="secondary wide" data-show-less>Свернуть</button>' : ''}
      ${list.length ? '<p class="muted center hint">Нажмите на запись, чтобы изменить. Сдвиньте влево, чтобы удалить</p>' : ''}`;
  }

  // Полоска «курс и бензин» на Главной (по нажатию — в Настройки, где их меняют)
  function ratesStrip() {
    const r = rates(); const fuel = fuelNow();
    // Предупреждаем только если данные застряли: автоматические — старше 3 дней (сайт не обновляется), ручные — старше недели
    const old = daysAgo(r.updated) >= (ratesAutoOn() ? 3 : 7) || (fuel.a95 > 0 && daysAgo(fuel.updated) >= (state.fuelAuto ? 3 : 7));
    // Каждая плитка — отдельная кнопка: открывает своё окно с подробностями
    const tile = (kind, label, kop, sub, name) => `<button class="rt" data-info="${kind}" aria-label="${name}: подробнее"><span class="rt-k">${label}</span><b>${kop ? rateText(kop) : '—'}</b><small>${sub}</small></button>`;
    const cur = esc(state.settings.currency || '');
    const foot = old ? 'Данные устарели, проверьте настройки' : `${ratesAutoOn() || state.fuelAuto ? 'Обновляется само' : 'Введено вручную'}${r.updated ? ` · от ${esc(niceDate(r.updated))}` : ''}`;
    return `<div class="rates-card ${old ? 'old' : ''}">
      <div class="rt-row">${tile('usd', `${icon('dollar', 14)}USD`, r.USD, cur, 'Доллар')}${tile('eur', `${icon('euro', 14)}EUR`, r.EUR, cur, 'Евро')}${tile('fuel', `${icon('fuel', 14)}А-95`, fuel.a95, `${cur}/л`, 'Бензин А-95')}</div>
      <div class="rt-foot"><i></i>${foot}</div></div>`;
  }
  // Окно с подробностями: у доллара, евро и бензина своё
  function openInfo(kind) {
    const r = rates(); const m = ratesManual(); const a = state.ratesAuto; const f = fuelNow();
    const cur = esc(state.settings.currency || '');
    const row = (k, v) => `<div class="info-row"><span>${k}</span><b>${v}</b></div>`;
    let title, big, rowsHtml;
    if (kind === 'fuel') {
      title = `${icon('fuel', 22)} Бензин А-95`; big = `${f.a95 ? rateText(f.a95) : '—'} <small>${cur}/л</small>`;
      rowsHtml = row('Обновлено', f.updated ? esc(niceDate(f.updated)) : '—') + row('Источник', state.fuelAuto ? 'sheriff.md, Тирасполь' : 'введено вручную');
    } else {
      const k = kind === 'eur' ? 'EUR' : 'USD'; const off = ratesAutoOn() ? (k === 'EUR' ? a.EUR : a.USD) : 0;
      title = `${icon(kind === 'eur' ? 'euro' : 'dollar', 22)} ${kind === 'eur' ? 'Евро' : 'Доллар'}`; big = `${r[k] ? rateText(r[k]) : '—'} <small>${cur}</small>`;
      rowsHtml = (off > 0 ? row('Официальный курс', rateText(off)) + row('Ваша надбавка', rateText(m.markup || 0)) : '')
        + row('Обновлено', r.updated ? esc(niceDate(r.updated)) : '—') + row('Источник', off > 0 ? 'cbpmr.net, официальный курс' : 'введено вручную');
    }
    document.getElementById('info-sheet').innerHTML = `<h2 class="info-title">${title}</h2><div class="info-big">${big}</div><div class="info-rows">${rowsHtml}</div>
      <div class="row sticky-actions"><button type="button" class="secondary" data-info-close>Закрыть</button><button type="button" data-info-edit>Изменить</button></div>`;
    document.getElementById('info-dialog').showModal();
  }
  // Красный блок на Главной: какие категории уже у лимита
  function limitCard() {
    const hot = categoryStatus(state.entries, state.month, state.settings.limits, mandatory()).filter((s) => !s.mandatory && s.limit && s.state !== 'ok');
    if (!hot.length) return '';
    return `<div class="card alert-card" role="status"><b>Внимание: лимиты</b>${hot.map((s) => `<div>${esc(s.category)}: ${s.state === 'over' ? 'превышен на ' + money(s.spent - s.limit) : 'потрачено ' + Math.round(s.ratio * 100) + '%, осталось ' + money(s.limit - s.spent)}</div>`).join('')}</div>`;
  }

  const bviewTabs = () => `<div class="seg2 bview"><button class="${state.bview === 'cats' ? 'on' : ''}" data-bview="cats">Категории</button><button class="${state.bview === 'dyn' ? 'on' : ''}" data-bview="dyn">Динамика</button></div>`;

  // «Динамика»: графики доходов/расходов и остатка по месяцам + анализ периода.
  function dynamicsScreen() {
    const months = lastMonths(state.month, state.dynMonths);
    const series = seriesFor(state.entries, months, mandatory());
    const cats = categoryTotalsFor(state.entries, months);
    const a = analyzePeriod(series, cats);
    const nm = (mk) => { const [y, m] = mk.split('-').map(Number); return `${MONTHS_GEN[m - 1]} ${y}`; };
    const rows = series.map((r) => ({ ...r, label: MONTHS_GEN[Number(r.month.slice(5)) - 1] }));
    const periodBtns = [3, 6, 12].map((n) => `<button class="${state.dynMonths === n ? 'on' : ''}" data-dyn="${n}">${n} мес.</button>`).join('');
    const head = `<div class="seg2 period">${periodBtns}</div>`;
    if (a.active < 2) return `${head}<div class="card"><p class="muted center">Пока мало данных: нужны записи хотя бы за 2 месяца из выбранного периода. Добавляйте доходы и траты — здесь появятся графики и анализ.</p></div>`;
    const lines = insightLines(a, money, nm);
    const maxTop = a.top[0]?.spent || 1;
    const topRows = a.top.map((c) => `<div class="chart-row"><span><i class="mini">${iconFor(c.category)}</i> ${esc(c.category)}</span><div class="bar"><i style="width:${Math.round((c.spent / maxTop) * 100)}%"></i></div><span class="amt">${Math.round(c.share * 100)}%</span></div>`).join('');
    // В таблице суммы целыми и без валюты (она в заголовке), чтобы строка помещалась на узком экране
    const whole = (cents) => (state.hide ? '••••' : Math.round(cents / 100).toLocaleString('ru-RU')); // в «инкогнито» цифры скрыты
    const table = rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${whole(r.income)}</td><td>${whole(r.expense)}</td><td class="${r.left < 0 ? 'negative' : ''}">${whole(r.left)}</td></tr>`).join('');
    return `${head}
      <h2>Доходы и расходы</h2>
      <div class="card"><div class="legend"><span><i class="lg inc"></i>Доход</span><span><i class="lg exp"></i>Расход</span></div>${incomeExpenseChart(rows)}</div>
      <h2>Остаток по месяцам</h2>
      <div class="card">${balanceChart(rows)}<div class="muted center bl-sub">Итого за период: <b class="${a.left < 0 ? 'negative' : ''}">${money(a.left)}</b></div></div>
      <h2>Анализ за ${state.dynMonths} мес.</h2>
      <div class="card analysis"><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>${topRows ? `<h3 class="group">Главные категории расходов</h3>${topRows}` : ''}</div>
      <details class="card"><summary>Цифры по месяцам${state.settings.currency ? ', ' + esc(state.settings.currency) : ''}</summary><div class="tbl-wrap"><table class="mtable"><tr><th>Мес.</th><th>Доход</th><th>Расход</th><th>Остаток</th></tr>${table}</table></div></details>`;
  }

  function budgetScreen() {
    if (state.bview === 'dyn') return `${header('Бюджет', 'Динамика по месяцам')}${bviewTabs()}${dynamicsScreen()}`;
    const status = categoryStatus(state.entries, state.month, state.settings.limits, mandatory());
    const t = monthTotals(state.entries, state.month, mandatory());
    const names = orderedCats();
    const row = (name) => {
      const m = mandatory()[name]; // обязательная трата (или undefined)
      const s = status.find((x) => x.category === name) || { spent: 0, limit: 0, ratio: 0, state: 'ok' };
      const hot = s.state === 'over' || s.state === 'warn'; // у лимита: подсвечиваем красным
      let note = '';
      if (s.mandatory) note = s.spent >= s.limit ? `<div class="note ok-text">Оплачено ${money(s.spent)} из ${money(s.limit)}</div>` : `<div class="muted note">Вычтено автоматически: ${money(s.limit)}${s.spent ? `, записано ${money(s.spent)}` : ''}</div>`;
      else if (s.state === 'over') note = `<div class="error note">Лимит превышен на ${money(s.spent - s.limit)}</div>`;
      else if (s.state === 'warn') note = `<div class="error note">Почти весь лимит: потрачено ${Math.round(s.ratio * 100)}%, осталось ${money(s.limit - s.spent)}</div>`;
      else if (s.limit) note = `<div class="muted note">Осталось ${money(s.limit - s.spent)}</div>`;
      if (m && !s.mandatory && m.amount > 0 && (m.from || m.to)) note = `<div class="muted note">Платежи ${m.from ? m.from.split('-').reverse().join('.') : '…'} — ${m.to ? m.to.split('-').reverse().join('.') : '…'}; в этом месяце не списывается</div>`;
      const right = s.limit ? `${money(s.spent)}<small>из ${money(s.limit)}</small>` : `${money(s.spent)}<small>${m ? 'платёж по плану' : 'лимит не задан'}</small>`;
      return `<details class="cat-row ${hot ? 'is-hot' : ''} ${m ? 'is-mand' : ''}" data-cat="${esc(name)}" ${state.openCats.has(name) ? 'open' : ''}>
        <summary data-cat-sum="${esc(name)}">${iconFor(name)}<span class="cr-name">${esc(name)}</span><span class="cr-sum">${right}</span>
          <div class="bar"><i class="${hot ? 'over' : s.state}" style="width:${Math.min(100, Math.round(s.ratio * 100))}%"></i></div></summary>
        <div class="cat-body">${note}${state.openCats.has(name) ? catEntries(name) : ''}
          ${m ? `<label class="field">Сумма в месяц (вычитается автоматически)
            <input data-mand-amount="${esc(name)}" inputmode="decimal" value="${toInput(m.amount)}" placeholder="например 3000"></label>`
    : `<label class="field">Лимит на месяц
            <input data-limit="${esc(name)}" inputmode="decimal" value="${toInput(s.limit)}" placeholder="без лимита"></label>`}
          <label class="check-line"><input type="checkbox" data-mand-toggle="${esc(name)}" ${m ? 'checked' : ''}> Платёж каждый месяц (аренда, связь…)</label>
        </div></details>`;
    };
    const mand = names.filter((n) => mandatory()[n]); const rest = names.filter((n) => !mandatory()[n]);
    const group = (title, list) => (list.length ? `<h3 class="group">${title}</h3><div class="card cat-list">${list.map(row).join('')}</div>` : '');
    return `${header('Бюджет', 'Лимиты по категориям')}${bviewTabs()}
      <div class="card budget-line"><div class="bl-main"><span>Осталось</span><b class="${t.left < 0 ? 'negative' : ''}">${money(t.left)}</b></div>
        <div class="muted bl-sub">Расходы ${money(t.expense)} · Доходы ${money(t.income)}</div></div>
      ${group('Обязательные', mand)}${group('Остальные', rest)}
      <p class="muted center hint">Нажмите на категорию, чтобы задать лимит или сумму</p>`;
  }

  // Записи месяца по одной категории (внутри «Бюджета»): нажал — открылось окно правки
  function catEntries(name) {
    const list = sortEntries(state.entries.filter((e) => e.category === name && e.date.startsWith(state.month)));
    if (!list.length) return '';
    return `<div class="mini-list">${list.map((e) => `<div class="mini-entry" data-edit="${esc(e.id)}" role="button" tabindex="0" aria-label="Изменить запись: ${esc(name)}, ${esc(niceDate(e.date))}">
      <b class="${esc(e.type)}">${e.type === 'income' ? '+' : e.type === 'saving' ? '→' : '−'}${money(e.amount)}</b>
      <span class="me-ico" aria-hidden="true">${icon('pencil', 14)}</span>
      <span class="me-meta">${esc(niceDate(e.date))} · ${esc(e.who)}${e.note ? ` · ${esc(e.note)}` : ''}</span>${delBtnHtml(e)}
    </div>`).join('')}</div>`;
  }

  function bigGoalCard() {
    const bg = state.settings.bigGoal; const g = bigGoal();
    const progress = g.target ? `<div class="mid">${money(g.saved)} <span class="muted">из ${money(g.target)}</span></div>
      <div class="bar"><i style="width:${Math.round(g.ratio * 100)}%"></i></div>
      <div class="goal-msg ${g.done ? 'done' : ''}">${bigGoalText(g)}</div>` : '<p class="muted">Например «Отпуск», «Машина» или «Накопить за год». Мы покажем, сколько осталось и сколько откладывать в месяц.</p>';
    return `<h2>Большая цель</h2><div class="card">${progress}
      <label class="field">Название
        <input id="big-name" value="${esc(bg.name)}" maxlength="40" placeholder="например, Отпуск"></label>
      <label class="field">Сколько нужно накопить
        <input id="big-target" inputmode="decimal" value="${toInput(bg.target)}" placeholder="например 60000"></label>
      <label class="field">К какой дате (можно не указывать)
        <input id="big-date" type="date" value="${esc(bg.date)}"></label>
      <div class="muted">В цель идут все накопления за всё время. Для цели на год выберите дату через год.</div>
    </div>`;
  }

  // Переключатель вверху «Копилки»: «Копилка» | «Вдвоём»
  const sviewBar = () => `<div class="segbar" role="group" aria-label="Раздел">${[['savings', 'Копилка'], ['dates', 'Вдвоём']].map(([k, t]) => `<button type="button" class="${state.sview === k ? 'on' : ''}" data-sview="${k}" aria-pressed="${state.sview === k}">${t}${k === 'dates' && dates.news().total ? '<i class="news-dot" aria-label="есть новое"></i>' : ''}</button>`).join('')}</div>`;
  function savingsScreen() {
    if (state.sview === 'dates') return `${topOnly('Вдвоём', 'Куда сходим вместе')}${sviewBar()}${dates.render()}`;
    const sp = savingsProgress(state.entries, state.month, state.settings.goal);
    const msg = !sp.target ? 'Задайте цель, чтобы видеть прогресс.' : sp.onTrack ? 'Цель месяца выполнена!' : `Осталось отложить ${money(sp.target - sp.saved)}`;
    return `${header('Копилка', 'Откладываем вместе')}${sviewBar()}
      <div class="card savings">
        <div class="ring-center">${ring(sp.ratio, `<b>${Math.round(sp.ratio * 100)}%</b><small>цели</small>`, 176)}</div>
        <div class="center"><div class="mid">${money(sp.saved)}</div>
          <div class="muted">${sp.target ? 'из ' + money(sp.target) : 'цель не задана'}</div></div>
        <div class="goal-msg ${sp.onTrack ? 'done' : ''}">${msg}</div>
        <label class="field">Сколько откладываем в месяц
          <input id="goal" inputmode="decimal" value="${toInput(state.settings.goal.monthlyAmount)}" placeholder="например 5000"></label>
        <div class="muted">Чтобы отложить деньги, нажмите «+» и выберите «Накопление» (отложить).</div>
      </div>
      ${savedTotalCard()}
      ${bigGoalCard()}`;
  }
  // Сколько в копилке за всё время: в основной валюте и по курсу в долларах и евро
  function savedTotalCard() {
    const all = state.entries.filter((e) => e.type === 'saving');
    const total = all.reduce((sum, e) => sum + e.amount, 0);
    const r = rates();
    const byCur = {}; for (const e of all) if (e.origCur) byCur[e.origCur] = (byCur[e.origCur] || 0) + e.origAmount;
    const chips = [r.USD > 0 ? `≈ ${foreignText(fromPrb(total, r.USD), 'USD')}` : '', r.EUR > 0 ? `≈ ${foreignText(fromPrb(total, r.EUR), 'EUR')}` : ''].filter(Boolean);
    const own = Object.entries(byCur).map(([c, v]) => foreignText(v, c)).join(', ');
    return `<div class="card"><div class="muted">${icon('piggy', 16)} Всего в копилке за всё время</div><div class="mid">${money(total)}</div>
      ${chips.length ? `<div class="chips">${chips.map((c) => `<span class="chip">${c}</span>`).join('')}</div>` : ''}
      ${own ? `<div class="muted">Из них отложено сразу в валюте: ${own}</div>` : ''}
      <div class="muted">Пересчёт по курсу на ${r.updated ? esc(niceDate(r.updated)) : 'сегодня'}. В «+» можно выбрать валюту суммы.</div></div>`;
  }

  // «Итоги»: куда ушли деньги в этом месяце (карточка на «Главной»; раньше это была отдельная вкладка).
  function summaryCard() {
    const spent = categoryStatus(state.entries, state.month, {}).filter((s) => s.spent > 0).sort((a, b) => b.spent - a.spent);
    if (!spent.length) return '';
    const max = spent[0].spent;
    const rows = spent.map((s) => `<div class="chart-row"><span><i class="mini">${iconFor(s.category)}</i> ${esc(s.category)}</span><div class="bar"><i style="width:${Math.round((s.spent / max) * 100)}%"></i></div><span class="amt">${money(s.spent)}</span></div>`).join('');
    return `<h2>Куда ушли деньги</h2><div class="card">${rows}</div>`;
  }

  function settingsScreen() {
    const s = state.settings;
    const familyCode = store.currentUser?.()?.familyCode; // есть только в облачной версии
    const currencies = ['PRB', 'MDL', 'RUB', 'UAH', 'EUR', 'USD', 'RON'];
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
      <div class="card"><div class="muted">Курсы валют и бензин</div>
        <p class="auto-line">${ratesAutoOn() ? `Курс обновляется сам раз в час: официальный Банка Приднестровья (1 $ = ${rateText(state.ratesAuto.USD)}) + ваша надбавка ${rateText(ratesManual().markup || 0)}. Итого 1 $ = ${rateText(rates().USD)}, 1 € = ${rates().EUR ? rateText(rates().EUR) : '—'}, на ${esc(niceDate(state.ratesAuto.date || state.ratesAuto.updated))}.` : 'Автоматический курс выключен или ещё не загрузился: используется курс, введённый ниже.'}</p>
        <p class="auto-line">${state.fuelAuto ? `Бензин А-95 обновляется сам раз в час (сайт Шерифа, Тирасполь): ${money(state.fuelAuto.a95)}, на ${esc(niceDate(state.fuelAuto.updated))}.` : 'Цена бензина с сайта пока не загрузилась: используется введённая ниже.'}</p>
        <label class="check-line"><input type="checkbox" id="set-rates-auto" ${s.rates?.auto === false ? '' : 'checked'}> Курс $ и € обновляется сам</label>
        <label class="field">Добавить к курсу (если обмен идёт дороже)
          <input id="set-markup" inputmode="decimal" value="${toInput(ratesManual().markup || 0)}" placeholder="например 0,25"></label>
        <details class="manual"><summary>Ввести курс самому</summary>
          <label class="field">1 $ = сколько ${esc(s.currency || '')}
            <input id="set-usd" inputmode="decimal" value="${toInput(ratesManual().USD)}" placeholder="например 16,35"></label>
          <label class="field">1 € = сколько ${esc(s.currency || '')}
            <input id="set-eur" inputmode="decimal" value="${toInput(ratesManual().EUR)}" placeholder="пока не задан"></label>
          <label class="field">Бензин А-95, цена за литр
            <input id="set-a95" inputmode="decimal" value="${toInput((s.fuel || {}).a95)}" placeholder="например 25,90"></label>
        </details>
        <button id="save-rates">Сохранить</button></div>
      <div class="card"><div class="muted">Оформление</div>
        <div class="design-pick">
          ${DESIGNS.map(([id, name]) => `<button class="design-opt ${design() === id ? 'on' : ''}" data-design="${id}"><span class="sw sw-${id}"></span>${name}</button>`).join('')}
        </div>
        <div class="muted">Выбор действует только на этом телефоне.</div></div>
      <div class="card"><div class="muted">Резервная копия</div>
        <p class="muted">Все записи за всё время в таблицу (файл CSV, открывается в Excel и Google Таблицах). Пригодится как своя копия данных.</p>
        <button class="secondary" id="export-csv">Сохранить все записи в файл</button></div>
      ${familyCode ? `<div class="card"><div class="muted">${icon('users', 16)} Код семьи (для второго человека)</div><div class="big code">${esc(familyCode)}</div>
        <div class="row"><button class="secondary" id="copy-code">Скопировать код</button><button class="secondary" id="sign-out">Выйти</button></div></div>` : ''}`;
  }

  const screens = { home: homeScreen, budget: budgetScreen, savings: savingsScreen, food: () => food.render(), settings: settingsScreen };

  // Числа не должны вылезать за рамки: если не помещаются, уменьшаем шрифт (до 10px). Блоки заранее без переноса и с обрезкой.
  const FIT = '.big, .bl-main b, .bstat b, .rt b, .cr-sum, .entry .sum, .shop-row .price, .chart-row .amt, .mid, .stat b, .chip, .rest-row b, .mini-entry b';
  function fitText(root = view) {
    const els = [...root.querySelectorAll(FIT)];
    els.forEach((el) => { el.style.fontSize = ''; });
    // Сначала только читаем (одна раскладка), потом меняем шрифт лишь у тех, кто не помещается
    const tight = els.filter((el) => el.scrollWidth > el.clientWidth + 1);
    tight.forEach((el) => {
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 1 && size > 10) { size -= 1; el.style.fontSize = `${size}px`; }
    });
  }
  let resizeTimer; // при повороте экрана событий много: пересчитываем один раз, когда затихло
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => fitText(), 150); });
  function render() {
    // Если валюта ещё не выбрана — сначала отправляем в настройки.
    if (!state.settings.currency && state.tab !== 'settings') state.tab = 'settings';
    // Экран рисуем заново целиком, поэтому запоминаем, где был фокус, и возвращаем его (важно для клавиатуры).
    const a = document.activeElement;
    const focusSel = a && view.contains(a) && a.dataset.food && a.dataset.key ? `[data-food="${a.dataset.food}"][data-key="${a.dataset.key}"]` : null;
    document.body.classList.toggle('incognito', state.hide);
    view.innerHTML = screens[state.tab]();
    if (focusSel) view.querySelector(focusSel)?.focus();
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
    fitText();
    paintBadge();
    document.getElementById('add-btn').hidden = state.tab === 'food' || onDates(); // на «Продуктах» и «Вдвоём» плавающий «+» мешает (у них свои кнопки «добавить»)
  }

  // ---------- Действия на экране (нажатия делаем «на лету» через view) ----------
  view.addEventListener('click', async (ev) => {
    if (ev.target.closest('[data-food]')) { await food.onClick(ev); return; } // вкладка «Продукты»
    const sv = ev.target.closest('[data-sview]'); // переключатель «Копилка» | «Вдвоём»
    if (sv) { state.sview = sv.dataset.sview; render(); if (onDates()) dates.load().then(() => { if (onDates()) render(); }); return; }
    if (ev.target.closest('[data-date]')) { // экран «Вдвоём»: красная урна и обычные нажатия; свайп отличаем от нажатия, как в записях
      if (!ev.target.closest('.row-del')) {
        if (swipeClicked) { swipeClicked = false; return; }
        const dr = ev.target.closest('.date-row');
        if (dr && dr.classList.contains('swiped')) { dr.classList.remove('swiped'); return; }
      }
      await dates.onClick(ev); return;
    }
    const sum = ev.target.closest('summary[data-cat-sum]'); // строка категории в «Бюджете»: помним, какие открыты
    if (sum) {
      const d = sum.parentElement; const name = sum.dataset.catSum;
      setTimeout(() => {
        if (d.open) {
          state.openCats.add(name);
          const body = d.querySelector('.cat-body'); // записи категории дорисовываем только при открытии
          if (body && !body.querySelector('.mini-list')) { body.querySelector('label.field')?.insertAdjacentHTML('beforebegin', catEntries(name)); fitText(body); }
        } else state.openCats.delete(name);
      }, 0);
      return;
    }
    const delB = ev.target.closest('.row-del');
    if (delB) { await store.deleteEntry(delB.dataset.del); return; } // нажали красную урну — запись удаляется
    if (swipeClicked) { swipeClicked = false; return; } // это был свайп, а не нажатие
    const row = ev.target.closest('[data-edit]');
    if (row && row.classList.contains('swiped')) { row.classList.remove('swiped'); return; } // нажали на сдвинутую запись — просто закрываем урну
    if (row) { openEdit(row.dataset.edit); return; }
    const el = ev.target.closest('button');
    if (!el) return;
    if (el.hasAttribute('data-hide')) { state.hide = !state.hide; localStorage.setItem('hide-money', state.hide ? '1' : '0'); render(); return; } // глаз: скрыть / показать суммы
    if (el.dataset.info) { openInfo(el.dataset.info); return; }
    if (el.dataset.bview) { state.bview = el.dataset.bview; render(); return; }
    if (el.dataset.dyn) { state.dynMonths = Number(el.dataset.dyn); render(); return; }
    if (el.dataset.go) { state.tab = el.dataset.go; render(); return; }
    if (el.dataset.design) { setDesign(el.dataset.design); render(); return; }
    if (el.hasAttribute('data-show-all')) { state.rows += 50; render(); return; }
    if (el.hasAttribute('data-show-less')) { state.rows = 10; render(); window.scrollTo(0, 0); return; }
    if (el.dataset.month) { state.month = shiftMonth(state.month, Number(el.dataset.month)); state.rows = 10; store.setMonth?.(state.month); render(); }
    if (el.hasAttribute('data-open-add')) openAdd();
    if (el.id === 'export-csv') { await exportCsv(el); return; }
    if (el.id === 'copy-code') { await navigator.clipboard?.writeText(store.currentUser().familyCode); el.textContent = 'Скопировано'; }
    if (el.id === 'sign-out' && confirm('Выйти из аккаунта?')) { await store.signOut(); location.reload(); }
    if (el.id === 'save-rates') {
      const usd = parseAmount(document.getElementById('set-usd').value);
      const eurText = document.getElementById('set-eur').value.trim(); const eur = eurText === '' ? 0 : parseAmount(eurText);
      const fuelText = document.getElementById('set-a95').value.trim(); const a95 = fuelText === '' ? 0 : parseAmount(fuelText);
      const mkText = document.getElementById('set-markup').value.trim(); const markup = mkText === '' ? 0 : parseAmount(mkText);
      if (markup === null) { alert('Надбавка: число, например 0,25 (или пусто, если не нужна)'); return; }
      if (usd === null || eur === null || a95 === null) { alert('Введите числа больше нуля, например 16,35 (евро и бензин можно оставить пустыми)'); return; }
      const day = todayStr();
      await store.saveSettings({ ...state.settings, rates: { USD: usd, EUR: eur, updated: day, markup, auto: document.getElementById('set-rates-auto').checked }, fuel: { a95, updated: day } });
      el.textContent = 'Сохранено'; setTimeout(() => { el.textContent = 'Сохранить'; }, 1500);
      return;
    }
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
  // Перерисовываем экран, только если человек сейчас не печатает в поле.
  // Ждём чуть-чуть: в момент события фокус ещё не переехал на новое место.
  function refreshIfIdle() {
    setTimeout(() => {
      const a = document.activeElement;
      if (state.pendingRender && !(view.contains(a) && a.matches('input, select'))) { state.pendingRender = false; render(); }
    }, 50);
  }
  view.addEventListener('focusout', refreshIfIdle);
  view.addEventListener('input', (ev) => { food.onInput(ev); }); // поиск в «Продуктах»
  // Выгрузка в файл. На телефоне открываем окно «Поделиться» (сохранить в «Файлы», отправить себе),
  // а если оно недоступно — обычное скачивание.
  async function exportCsv(btn) {
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Готовим файл…';
    try {
      const all = store.listAllEntries ? await store.listAllEntries() : state.entries;
      const csv = '\ufeff' + entriesToCsv(all); // \ufeff помогает Excel правильно понять русские буквы
      const name = `budget-${todayStr()}.csv`;
      const file = new File([csv], name, { type: 'text/csv' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: name }); return; }
        catch (err) { if (err.name === 'AbortError') return; /* иначе пробуем скачать */ }
      }
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) { alert('Не получилось выгрузить данные. Проверьте интернет и повторите.'); }
    finally { btn.disabled = false; btn.textContent = label; }
  }
  // Свайп справа налево: запись сдвигается и справа появляется красная урна.
  let swipe = null, swipeClicked = false;
  const SWIPE_W = 76;
  const closeSwiped = (except) => view.querySelectorAll('.swiped').forEach((r) => { if (r !== except) r.classList.remove('swiped'); });
  view.addEventListener('pointerdown', (ev) => {
    const row = ev.target.closest('.entry[data-edit], .mini-entry[data-edit], .date-row');
    closeSwiped(row);
    swipe = row && !ev.target.closest('.row-del') ? { row, x: ev.clientX, y: ev.clientY, moved: false, base: row.classList.contains('swiped') ? -SWIPE_W : 0, t: 0 } : null;
  });
  view.addEventListener('pointermove', (ev) => {
    if (!swipe) return;
    const dx = ev.clientX - swipe.x, dy = ev.clientY - swipe.y;
    if (!swipe.moved) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.5) return; // пока не ясно, что палец ведут вбок
      swipe.moved = true; swipe.row.style.transition = 'none';
    }
    swipe.t = Math.max(-SWIPE_W, Math.min(0, swipe.base + dx));
    swipe.row.style.transform = `translateX(${swipe.t}px)`;
  });
  const endSwipe = () => {
    if (!swipe) return;
    if (swipe.moved) { // отпустили: либо остаётся открытой урна, либо запись возвращается на место
      swipe.row.style.transition = ''; swipe.row.style.transform = '';
      swipe.row.classList.toggle('swiped', swipe.t < -SWIPE_W / 2);
      swipeClicked = true; setTimeout(() => { swipeClicked = false; }, 400);
    }
    swipe = null;
  };
  view.addEventListener('pointerup', endSwipe);
  view.addEventListener('pointercancel', endSwipe);
  // Запись можно открыть с клавиатуры (Enter / пробел).
  view.addEventListener('keydown', (ev) => {
    food.onKey(ev); dates.onKey(ev);
    const row = ev.target.closest?.('[data-edit]');
    if (row && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); openEdit(row.dataset.edit); }
  });
  // Лимиты и цель сохраняются, когда поле «потеряло фокус» (change).
  view.addEventListener('change', async (ev) => {
    if (food.onChange(ev)) return;
    if (await dates.onChange(ev)) return; // «Считать дёшевым до»
    const el = ev.target;
    if (el.dataset.mandToggle !== undefined) { // галочка «Обязательная трата»
      const name = el.dataset.mandToggle; const mand = { ...mandatory() };
      el.blur(); // чтобы экран сразу перерисовался (поле «лимит» превратится в «сумму в месяц»)
      if (el.checked) mand[name] = mand[name] || { amount: state.settings.limits?.[name] || 0 }; else delete mand[name];
      await store.saveSettings({ ...state.settings, mandatory: mand });
      return;
    }
    if (el.dataset.mandAmount !== undefined) { // сумма обязательной траты
      const name = el.dataset.mandAmount; const mand = { ...mandatory() };
      const v = el.value.trim() === '' ? 0 : parseAmount(el.value);
      if (v === null) { el.value = toInput(mand[name]?.amount); return; }
      mand[name] = { ...mand[name], amount: v };
      await store.saveSettings({ ...state.settings, mandatory: mand });
      return;
    }
    if (el.dataset.limit) {
      const limits = { ...state.settings.limits };
      const v = el.value.trim() === '' ? 0 : parseAmount(el.value);
      if (v === null) { el.value = toInput(limits[el.dataset.limit]); return; }
      if (v === 0) delete limits[el.dataset.limit]; else limits[el.dataset.limit] = v;
      await store.saveSettings({ ...state.settings, limits });
    }
    if (el.id === 'big-name' || el.id === 'big-target' || el.id === 'big-date') {
      const bg = { ...state.settings.bigGoal };
      if (el.id === 'big-name') bg.name = el.value.trim();
      if (el.id === 'big-date') bg.date = el.value;
      if (el.id === 'big-target') {
        const v = el.value.trim() === '' ? 0 : parseAmount(el.value);
        if (v === null) { el.value = toInput(bg.target); return; }
        bg.target = v;
      }
      state.settings = { ...state.settings, bigGoal: bg }; // сразу запоминаем, чтобы быстрые правки не затёрли друг друга
      await store.saveSettings(state.settings);
      // Прогресс покажем, когда человек выйдет из поля (иначе у него пропадёт курсор).
      state.pendingRender = true;
      refreshIfIdle();
    }
    if (el.id === 'goal') {
      const v = el.value.trim() === '' ? 0 : parseAmount(el.value);
      if (v === null) { el.value = toInput(state.settings.goal.monthlyAmount); return; }
      await store.saveSettings({ ...state.settings, goal: { monthlyAmount: v } });
    }
  });
  document.getElementById('tabs').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (b) {
      state.tab = b.dataset.tab; render();
      if (state.tab === 'food') food.load().then(() => { if (state.tab === 'food') render(); }); // свежие данные «Продуктов»
      if (onDates()) dates.load().then(() => { if (onDates()) render(); }); // и «Вдвоём»
    }
  });

  // ---------- Окно «Новая запись» ----------
  // Пока открыто любое окно, страница под ним закреплена: на iPhone свайп иначе прокручивает её и «дёргает» окно.
  let lockY = 0;
  const lockPage = () => { if (document.body.classList.contains('locked')) return; lockY = window.scrollY; document.body.style.top = `-${lockY}px`; document.body.classList.add('locked'); };
  const unlockPage = () => { if (!document.body.classList.contains('locked')) return; document.body.classList.remove('locked'); document.body.style.top = ''; window.scrollTo(0, lockY); };
  document.querySelectorAll('dialog').forEach((d) => {
    new MutationObserver(() => { if (document.querySelector('dialog[open]')) lockPage(); else unlockPage(); }).observe(d, { attributes: true, attributeFilter: ['open'] });
    // Если содержимое окна помещается целиком, свайп внутри окна вообще ничего не должен прокручивать
    d.addEventListener('touchmove', (ev) => { if (d.scrollHeight <= d.clientHeight + 1) ev.preventDefault(); }, { passive: false });
  });
  // Окно подробностей курса/бензина: «Закрыть» и «Изменить» (ведёт в Настройки)
  document.getElementById('info-dialog').addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); const d = ev.currentTarget;
    if (b?.hasAttribute('data-info-close')) d.close();
    if (b?.hasAttribute('data-info-edit')) { d.close(); state.tab = 'settings'; render(); }
    const r = d.getBoundingClientRect(); // закрываем, только если нажали за пределами самого окна (на тёмном фоне)
    if (ev.target === d && (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)) d.close();
  });
  const dlg = document.getElementById('add-dialog');
  const amountEl = document.getElementById('amount');
  const curEl = document.getElementById('amt-cur');
  const eqEl = document.getElementById('amount-eq');
  const errEl = document.getElementById('amount-error');
  const titleEl = document.getElementById('dlg-title');
  const delBtn = document.getElementById('delete-btn');
  let editingId = null; // id записи, которую правим; null — значит добавляем новую
  let editOrig = null; // как запись была сохранена (валюта, сумма, курс): чтобы правка категории не пересчитывала её по новому курсу
  // Заполняем списки «Категория» и «Кто». extraCat/extraWho — значения старой записи,
  // которых уже нет в настройках (иначе при правке они бы «потерялись»).
  function fillLists(extraCat, extraWho) {
    const cats = orderedCats(extraCat);
    const who = [...state.settings.who]; if (extraWho && !who.includes(extraWho)) who.push(extraWho);
    document.getElementById('category').innerHTML = cats.map((c) => `<option>${esc(c)}</option>`).join('');
    document.getElementById('who').innerHTML = who.map((w) => `<option>${esc(w)}</option>`).join('');
  }
  // Валюты суммы: основная валюта приложения, и доллар/евро, если задан курс
  function fillCurrencies(selected) {
    const list = [state.settings.currency]; const r = rates();
    if (r.USD > 0) list.push('USD'); if (r.EUR > 0) list.push('EUR');
    if (selected && !list.includes(selected)) list.push(selected);
    curEl.innerHTML = list.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    curEl.value = selected || state.settings.currency;
    curEl.hidden = list.length < 2;
  }
  // Под суммой показываем пересчёт: «≈ 98,10 PRB по курсу 16,35»
  function showEquivalent() {
    const cur = curEl.value; const base = state.settings.currency;
    const v = parseAmount(amountEl.value);
    if (cur === base || !(rates()[cur] > 0)) { eqEl.hidden = true; return; }
    eqEl.hidden = false;
    eqEl.textContent = v === null ? `Курс: 1 ${SYMBOL[cur] || cur} = ${rateText(rates()[cur])} ${base}` : `≈ ${money(toPrb(v, rates()[cur])).replace(/&nbsp;/g, ' ')} по курсу ${rateText(rates()[cur])}`;
  }
  amountEl.addEventListener('input', showEquivalent);
  curEl.addEventListener('change', showEquivalent);
  // Категория нужна только для трат; у дохода и накопления её прячем.
  const catField = document.getElementById('category').closest('label');
  const syncCat = () => { catField.hidden = document.querySelector('input[name=type]:checked').value !== 'expense'; };
  document.getElementById('type-seg').addEventListener('change', syncCat);
  // Переключение «Трата / Доход / Накопление» не закрывает клавиатуру: кнопка не забирает фокус у поля суммы,
  // а если забрала (на некоторых телефонах), после выбора фокус возвращается в сумму.
  const typeSeg = document.getElementById('type-seg'); let hadFocus = false;
  typeSeg.addEventListener('pointerdown', () => { hadFocus = document.activeElement === amountEl; });
  typeSeg.addEventListener('mousedown', (ev) => { if (document.activeElement === amountEl) ev.preventDefault(); });
  typeSeg.addEventListener('change', () => { if (hadFocus) amountEl.focus(); hadFocus = false; });
  // ---- Вставка СМС от банка (sms-logic.js разбирает текст) ----
  const smsBox = document.getElementById('sms-box'); const smsText = document.getElementById('sms-text'); const smsHint = document.getElementById('sms-hint');
  const say = (t, bad) => { smsHint.hidden = !t; smsHint.textContent = t || ''; smsHint.classList.toggle('error', !!bad); };
  // Показать/спрятать блок и очистить его
  function resetSms(show) { smsBox.hidden = !show; smsText.hidden = true; smsText.value = ''; say(''); }
  // Заполняет форму по первому понятному СМС. Возвращает true, если получилось.
  function applySms(text) {
    const list = parseSmsAll(text);
    if (!list.length) { say('Не понял это сообщение. Введите сумму вручную.', true); return false; }
    const s = list[0]; const base = state.settings.currency;
    const type = s.kind === 'income' ? 'income' : 'expense';
    document.querySelector(`input[name=type][value=${type}]`).checked = true; syncCat();
    let warn = '';
    const smsCur = s.cur === 'RUB' && base === 'PRB' ? 'PRB' : s.cur; // в СМС Агропромбанка «RUB» — это приднестровский рубль
    if (smsCur && smsCur !== base) {
      if ([...curEl.options].some((o) => o.value === smsCur)) curEl.value = smsCur; else warn = ` В СМС валюта ${smsCur}, а курса для неё нет: проверьте сумму.`;
    } else curEl.value = base;
    amountEl.value = toInput(s.amount); errEl.hidden = true; showEquivalent();
    document.getElementById('note').value = s.kind === 'cash' ? 'Снятие наличных' : s.kind === 'transfer' ? 'Перевод' : s.kind === 'income' ? (s.from ? `от ${s.from}` : 'Пополнение карты') : '';
    if (s.kind === 'cash' && [...document.getElementById('category').options].some((o) => o.value === 'другое')) document.getElementById('category').value = 'другое';
    // Банк иногда присылает два СМС на одно пополнение (перевод + «пополнение счёта»). Предупреждаем, если такая запись уже есть.
    const day = document.getElementById('date').value;
    const dup = warn === '' && state.entries.some((e) => e.type === type && e.date === day && e.amount === s.amount);
    const kindName = { expense: 'Трата', cash: 'Снятие наличных', transfer: 'Перевод с карты', income: 'Доход' }[s.kind];
    say(`${kindName}: ${money(s.amount).replace(/&nbsp;/g, ' ')}. ${s.kind === 'transfer' ? 'Если вы перевели деньги себе на другую карту, это не трата: не сохраняйте. Иначе выберите категорию.' : type === 'expense' ? 'Выберите категорию и сохраните.' : 'Проверьте и сохраните.'}${list.length > 1 ? ` В тексте было СМС: ${list.length}, взял первое, остальные вставьте по очереди.` : ''}${dup ? ' Похоже, такая запись за сегодня уже есть: не дубль ли?' : ''}${warn}`, dup || !!warn);
    return true;
  }
  // Кнопка: берём текст из буфера (iPhone спросит «Вставить»), если не вышло — показываем поле, куда можно вставить вручную
  document.getElementById('sms-btn').addEventListener('click', async () => {
    let t = '';
    try { t = await navigator.clipboard.readText(); } catch (e) { /* нет доступа к буферу */ }
    if (t && applySms(t)) { smsText.hidden = true; return; }
    smsText.hidden = false; smsText.focus();
    if (t) say('В буфере не СМС банка. Вставьте текст сюда.', true); else say('Вставьте текст СМС в поле ниже.');
  });
  smsText.addEventListener('input', () => { if (smsText.value.trim()) applySms(smsText.value); else say(''); });
  function openAdd() {
    if (!state.settings.currency) { state.tab = 'settings'; render(); return; }
    editingId = null; editOrig = null;
    titleEl.textContent = 'Новая запись'; delBtn.hidden = true;
    fillLists();
    document.getElementById('date').value = defaultDate();
    amountEl.value = ''; errEl.hidden = true; document.getElementById('note').value = '';
    fillCurrencies(); showEquivalent();
    resetSms(true);
    document.querySelector('input[name=type][value=expense]').checked = true; // каждый раз начинаем с «Трата»
    syncCat();
    dlg.showModal();
    amountEl.focus();
  }
  // Открываем ту же форму, но уже заполненную данными записи.
  function openEdit(id) {
    const e = state.entries.find((x) => x.id === id);
    if (!e) return;
    editingId = id;
    editOrig = { cur: e.origCur || '', typed: e.origCur ? e.origAmount : e.amount, rate: e.rate || 0, amount: e.amount };
    titleEl.textContent = 'Изменить запись'; delBtn.hidden = false;
    resetSms(false); // у старой записи вставка СМС не нужна
    fillLists(e.type === 'expense' ? e.category : undefined, e.who); // «Доход»/«Накопление» в список трат не добавляем
    document.getElementById('category').value = e.category;
    document.getElementById('who').value = e.who;
    document.getElementById('date').value = e.date;
    document.getElementById('note').value = e.note || '';
    fillCurrencies(e.origCur);
    amountEl.value = toInput(e.origCur ? e.origAmount : e.amount); errEl.hidden = true; showEquivalent();
    document.querySelector(`input[name=type][value=${e.type}]`).checked = true;
    syncCat();
    dlg.showModal();
  }
  // Клавиатура на телефоне закрывает нижнюю часть экрана. Следим за видимой областью (visualViewport):
  // поднимаем окно над клавиатурой, ограничиваем высоту и прячем заголовок, чтобы были видны сумма, категория и «Сохранить».
  const vv = window.visualViewport;
  function fitDialog() {
    if (!dlg.open) return;
    if (!vv) return;
    const covered = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); // сколько снизу закрыто клавиатурой
    const kb = covered > 80;
    dlg.classList.toggle('kb', kb);
    dlg.style.marginBottom = kb ? `${covered + 8}px` : '';
    dlg.style.maxHeight = kb ? `${Math.round(vv.height - 16)}px` : '';
  }
  if (vv) { vv.addEventListener('resize', fitDialog); vv.addEventListener('scroll', fitDialog); }
  dlg.addEventListener('close', () => { dlg.classList.remove('kb'); dlg.style.marginBottom = ''; dlg.style.maxHeight = ''; });
  // Поле, в которое нажали, прокручиваем в видимую часть
  dlg.addEventListener('focusin', (ev) => { setTimeout(() => { fitDialog(); ev.target.scrollIntoView?.({ block: 'nearest' }); }, 300); });
  const addBtn = document.getElementById('add-btn');
  // Нажатие: плюс увеличивается и делает оборот, и сразу открывается окно (задержка полторы десятых секунды, чтобы анимацию было видно)
  addBtn.addEventListener('click', () => { addBtn.classList.add('go'); openAdd(); setTimeout(() => addBtn.classList.remove('go'), 420); });
  document.getElementById('cancel-btn').addEventListener('click', () => dlg.close());
  delBtn.addEventListener('click', async () => {
    const e = state.entries.find((x) => x.id === editingId);
    if (e && confirm(`Удалить запись «${e.category}» на ${money(e.amount).replace(/&nbsp;/g, ' ')}?`)) { await store.deleteEntry(e.id); dlg.close(); }
  });
  document.getElementById('add-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    errEl.textContent = 'Введите сумму больше нуля';
    const typed = parseAmount(amountEl.value); // то, что ввели (в выбранной валюте)
    if (typed === null) { errEl.hidden = false; amountEl.focus(); return; }
    const cur = curEl.value;
    // Если валюту и сумму в старой записи не трогали, оставляем как было (сумму и курс на день записи)
    const same = !!(editingId && editOrig && editOrig.cur && cur === editOrig.cur && typed === editOrig.typed && editOrig.rate > 0);
    const rateUsed = same ? editOrig.rate : (rates()[cur] > 0 ? rates()[cur] : (editOrig && cur === editOrig.cur ? editOrig.rate : 0));
    const foreign = cur !== state.settings.currency && rateUsed > 0;
    if (cur !== state.settings.currency && !foreign) { errEl.textContent = 'Для этой валюты нет курса. Выберите основную валюту'; errEl.hidden = false; return; }
    const amount = same ? editOrig.amount : foreign ? toPrb(typed, rateUsed) : typed; // в базе всегда храним в основной валюте
    if (amount <= 0) { errEl.hidden = false; amountEl.focus(); return; }
    const saveBtn = document.getElementById('save-btn');
    if (saveBtn.disabled) return; // защита от двойного нажатия
    saveBtn.disabled = true;
    try {
    const fields = {
      type: document.querySelector('input[name=type]:checked').value,
      amount, category: document.querySelector('input[name=type]:checked').value === 'expense' ? document.getElementById('category').value : TYPE_NAMES[document.querySelector('input[name=type]:checked').value],
      who: document.getElementById('who').value, date: document.getElementById('date').value || defaultDate(),
      note: document.getElementById('note').value.trim(),
    };
    // Предупреждение, если категория подошла к лимиту или превысила его
    let alerts = [];
    if (fields.type === 'expense') {
      const month = fields.date.slice(0, 7); const others = state.entries.filter((x) => x.id !== editingId);
      const before = categoryStatus(others, month, state.settings.limits, mandatory());
      const after = categoryStatus([...others, { ...fields, id: 'tmp' }], month, state.settings.limits, mandatory());
      alerts = newLimitAlerts(before, after);
    }
    if (foreign) Object.assign(fields, { origCur: cur, origAmount: typed, rate: rateUsed });
    if (editingId) await store.updateEntry(editingId, foreign ? fields : { ...fields, origCur: null, origAmount: null, rate: null }); // правим существующую запись
    else await store.addEntry(fields);
    if (alerts.length) showAlert(alerts.map((a) => (a.state === 'over' ? `«${a.category}»: ${a.mandatory ? 'записано больше заложенного' : 'лимит превышен на ' + money(a.spent - a.limit).replace(/&nbsp;/g, ' ')}` : `«${a.category}»: почти весь лимит (${Math.round(a.ratio * 100)}%), осталось ${money(a.limit - a.spent).replace(/&nbsp;/g, ' ')}`)));
    dlg.close();
    } finally { saveBtn.disabled = false; } // кнопка не должна остаться «мёртвой», даже если что-то пошло не так
  });

  store.subscribe(reload); // любое изменение данных — перерисовать экран
  await reload();
  // Ссылка из «Команд» iPhone: ...?sms=текст СМС. Открываем «Новую запись» уже заполненной (сохраняете вы сами, само ничего не пишется).
  const smsParam = new URLSearchParams(location.search).get('sms');
  if (smsParam) {
    history.replaceState(null, '', location.pathname); // убираем текст из адреса, чтобы при обновлении страницы он не открылся снова
    if (state.settings.currency) { openAdd(); applySms(smsParam); }
  }
  // Курс и бензин перечитываем раз в час и когда приложение снова открыли (если прошло больше часа)
  let autoAt = Date.now();
  const autoTick = () => { autoAt = Date.now(); loadAuto(); };
  setInterval(autoTick, 60 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - autoAt > 60 * 60 * 1000) autoTick(); });
  loadAuto(); // курс и бензин с сайта (без ожидания: если сети нет, останутся ручные)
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
