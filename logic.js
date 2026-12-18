// logic.js — чистые функции расчётов. Тут нет кнопок и сети, только цифры.
// Все суммы — целые числа в минимальных единицах (копейки), чтобы не было ошибок округления.

// Превращает текст «1250,50» в 125050. Если ввод плохой или сумма <= 0 — возвращает null.
export function parseAmount(text) {
  const clean = String(text ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(parseFloat(clean) * 100);
  return cents > 0 ? cents : null;
}

// Ключ месяца по местному времени: "2026-12".
export function monthKey(date) {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${m}`;
}

// Берёт записи только нужного месяца (дата записи хранится как "YYYY-MM-DD").
function inMonth(entries, month) {
  return entries.filter((e) => e.date.startsWith(month));
}

// Доходы, расходы и «осталось» за месяц. Накопления в расходы не входят.
export function monthTotals(entries, month) {
  let income = 0;
  let expense = 0;
  for (const e of inMonth(entries, month)) {
    if (e.type === 'income') income += e.amount;
    if (e.type === 'expense') expense += e.amount;
  }
  return { income, expense, left: income - expense };
}

// Сколько потрачено по каждой категории с лимитом и цветом состояния.
export function categoryStatus(entries, month, limits) {
  const spent = {};
  for (const e of inMonth(entries, month)) {
    if (e.type === 'expense') spent[e.category] = (spent[e.category] || 0) + e.amount;
  }
  const names = new Set([...Object.keys(spent), ...Object.keys(limits)]);
  return [...names].map((category) => {
    const s = spent[category] || 0;
    const limit = limits[category] || 0;
    const ratio = limit > 0 ? s / limit : 0;
    const state = ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok';
    return { category, spent: s, limit, ratio, state };
  });
}

// Сколько отложено за месяц относительно цели. ratio не больше 1 (для полосы).
export function savingsProgress(entries, month, goal) {
  const saved = inMonth(entries, month)
    .filter((e) => e.type === 'saving')
    .reduce((sum, e) => sum + e.amount, 0);
  const target = goal.monthlyAmount || 0;
  const ratio = target > 0 ? Math.min(saved / target, 1) : 0;
  return { saved, target, ratio, onTrack: target > 0 && saved >= target };
}

// Сортировка для списка «последние записи»: сначала новая дата, в один день — позже созданные выше.
export function sortEntries(entries) {
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

// Большая цель («накопить X к дате»). Считаем все накопления за всё время.
// goal = { name, target (в копейках), date ('ГГГГ-ММ-ДД' или '') }.
export function bigGoalProgress(entries, goal, today = new Date()) {
  const target = goal?.target || 0;
  const saved = entries.filter((e) => e.type === 'saving').reduce((sum, e) => sum + e.amount, 0);
  const left = Math.max(0, target - saved);
  let monthsLeft = null; // сколько месяцев осталось, считая текущий
  let perMonth = null; // сколько нужно откладывать в месяц, чтобы успеть
  if (target > 0 && goal.date) {
    const [y, m] = goal.date.split('-').map(Number);
    monthsLeft = (y - today.getFullYear()) * 12 + (m - 1 - today.getMonth()) + 1;
    perMonth = monthsLeft > 0 && left > 0 ? Math.ceil(left / monthsLeft) : null;
  }
  return { target, saved, left, ratio: target > 0 ? Math.min(1, saved / target) : 0, done: target > 0 && saved >= target, monthsLeft, perMonth };
}

// Превращает записи в текст CSV для Excel / Google Таблиц (разделитель «;», сумма с запятой).
const CSV_TYPES = { expense: 'Трата', income: 'Доход', saving: 'Накопление' };
export function entriesToCsv(entries) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`; // кавычки внутри текста удваиваем
  const rows = [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0)));
  const lines = rows.map((e) => [e.date, CSV_TYPES[e.type] || e.type, e.category, e.who, (e.amount / 100).toFixed(2).replace('.', ',')].map(cell).join(';'));
  return ['Дата;Тип;Категория;Кто;Сумма', ...lines].join('\r\n');
}

// ===================== Вкладка «Продукты» =====================
// Правила: деньги — целые копейки; количества — целые числа:
// граммы, миллилитры или штуки (кг и л заранее умножаем на 1000).

// Цена весового товара за нужные граммы. pricePerKgKop — копейки за 1 кг.
// +500 перед делением на 1000 = округление до ближайшей копейки.
// Для колбас цена хранится за УПАКОВКУ — их через эту функцию не считаем.
export function weightLineKop(pricePerKgKop, grams) {
  return Math.floor((pricePerKgKop * grams + 500) / 1000);
}

// Сколько упаковок нужно купить. need и packSize — в одних единицах (г, мл, шт).
// stock — остаток с прошлого месяца: он вычитается из потребности.
// Если нужно 0 (или остатка хватает) — 0 упаковок.
export function packsNeeded(need, packSize, stock = 0) {
  const toBuy = Math.max(0, need - stock);
  if (toBuy === 0 || packSize <= 0) return 0;
  return Math.ceil(toBuy / packSize);
}

// Сколько продукта нужно купить с учётом отходов (очистки).
// netGrams — вес «чистого» продукта по рецепту, wastePct — отходы в процентах.
// Округляем вверх. Пример: 14200 г нетто и 15% отходов → 16706 г.
export function grossNeed(netGrams, wastePct = 0) {
  if (wastePct <= 0) return netGrams;
  if (wastePct >= 100) return netGrams; // защита от деления на ноль
  return Math.ceil((netGrams * 100) / (100 - wastePct));
}

// Остаток = было (остаток прошлого месяца + куплено) − израсходовано.
// Минус значит «не хватает».
export function stockLeft(bought, used, previousStock = 0) {
  return previousStock + bought - used;
}

// Состояние остатка для цвета:
//  'short' — не хватает (красный), 'tight' — впритык (меньше 5% от купленного), 'ok' — всё хорошо.
export function stockState(left, bought) {
  if (left < 0) return 'short';
  if (left * 20 < bought) return 'tight'; // left < 5% от bought (без дробей)
  return 'ok';
}

// Стоимость одной позиции списка в копейках. item = { kind, price, qty }:
//  kind 'pack'   — price за упаковку, qty = число упаковок
//  kind 'piece'  — price за штуку,    qty = число штук
//  kind 'weight' — price за кг,       qty = граммы
export function lineKop(item) {
  if (item.kind === 'weight') return weightLineKop(item.price, item.qty);
  return item.price * item.qty;
}

// Плановая сумма списка: у каждой позиции есть planKop.
export function planTotal(lines) {
  return lines.reduce((sum, l) => sum + l.planKop, 0);
}

// Фактическая сумма: если по чеку цена известна (factKop) — берём её, иначе плановую.
export function factTotal(lines) {
  return lines.reduce((sum, l) => sum + (l.factKop ?? l.planKop), 0);
}

// Разница «факт − план». Плюс = потратили больше плана.
export function planDiff(lines) {
  return factTotal(lines) - planTotal(lines);
}

// Расход в день в копейках, округлённый до копейки.
export function perDayKop(totalKop, days) {
  return days > 0 ? Math.round(totalKop / days) : 0;
}

// Сколько каждого продукта уйдёт по меню (чистый вес/объём/штуки, без отходов).
// days = { '1': { breakfast: 'id рецепта', dinner: 'id рецепта' }, ... }
// recipes = { id: { type: 'cook' | 'day', ingredients: [{ productId, amount }] } }
// 'cook' — готовится один раз на подряд идущие дни (суп на 4 дня): считаем один раз на серию.
// 'day'  — считаем на каждый день (завтрак).
// Возвращает { productId: количество }.
export function menuUsage(days, recipes) {
  const used = {};
  const numbers = Object.keys(days).map(Number).sort((a, b) => a - b);
  for (const slot of ['breakfast', 'dinner']) {
    let prev = null; // что было накануне в этом приёме пищи
    for (const n of numbers) {
      const id = days[String(n)]?.[slot];
      const recipe = id ? recipes[id] : null;
      const newRun = id !== prev; // начало новой серии одинаковых блюд
      if (recipe && (recipe.type !== 'cook' || newRun)) {
        for (const ing of recipe.ingredients) used[ing.productId] = (used[ing.productId] || 0) + ing.amount;
      }
      prev = id || null;
    }
  }
  return used;
}
