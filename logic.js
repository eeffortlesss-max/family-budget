// logic.js — чистые функции расчётов. Тут нет кнопок и сети, только цифры.
// Все суммы — целые числа в минимальных единицах (копейки), чтобы не было ошибок округления.

// Превращает текст «1250,50» в 125050. Если ввод плохой или сумма <= 0 — возвращает null.
export function parseAmount(text) {
  const clean = String(text ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(parseFloat(clean) * 100);
  return cents > 0 ? cents : null;
}

// Настройки по умолчанию (общие для локального и облачного хранилища).
// mandatory — обязательные траты: каждый месяц резервируются автоматически (сумма в копейках ПМР рублей).
//   from/to — необязательные границы действия, 'ГГГГ-ММ' (для рассрочки).
// rates — курс: сколько копеек PRB стоит 1 единица валюты (USD 16,35 -> 1635). 0 — курс не задан.
// fuel — цена бензина за литр в копейках PRB, updated — когда обновляли.
export const DEFAULT_SETTINGS = {
  currency: null, // выбирается при первом запуске
  limits: {}, // лимиты по категориям в копейках
  goal: { monthlyAmount: 0 }, // сколько откладываем в месяц
  bigGoal: { name: '', target: 0, date: '' }, // одна большая цель
  who: ['Я', 'Вторая половинка'],
  categories: ['аренда квартиры', 'оплата учебы', 'оплата связи', 'коммуналка', 'мия (кошка)', 'рассрочка микроволновка', 'продукты', 'транспорт', 'здоровье', 'одежда', 'развлечения', 'другое'],
  mandatory: {
    'аренда квартиры': { amount: 0 }, 'оплата учебы': { amount: 0 }, 'оплата связи': { amount: 0 }, 'мия (кошка)': { amount: 0 },
    // Рассрочка на микроволновку: 399,84 каждый месяц, платежи с 28.11.2026 по 28.04.2027 (6 платежей)
    'рассрочка микроволновка': { amount: 39984, from: '2026-11', to: '2027-04' },
  },
  // markup — надбавка к официальному курсу (курс обмена выше официального): 25 коп = 0,25 руб, тогда 16,10 -> 16,35
  rates: { USD: 1635, EUR: 0, updated: '2026-12-19', markup: 25 },
  fuel: { a95: 0, updated: '' },
};

// Ключ месяца по местному времени: "2026-12".
export function monthKey(date) {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${m}`;
}

// Берёт записи только нужного месяца (дата записи хранится как "YYYY-MM-DD").
function inMonth(entries, month) {
  return entries.filter((e) => e.date.startsWith(month));
}

// Какие обязательные траты действуют в этом месяце: { категория: сумма }.
// Платёж без суммы (0) и вне границ from/to пропускается.
export function mandatoryDue(mandatory, month) {
  const due = {};
  for (const [name, m] of Object.entries(mandatory || {})) {
    if (!(m?.amount > 0)) continue;
    if (m.from && month < m.from) continue;
    if (m.to && month > m.to) continue;
    due[name] = m.amount;
  }
  return due;
}

// Доходы, расходы и «осталось» за месяц. Накопления в расходы не входят.
// Обязательные траты вычитаются автоматически: по такой категории считаем бóльшее из «заложено» и «записано»
// (если вы уже записали оплату аренды, она не вычтется второй раз).
export function monthTotals(entries, month, mandatory = {}) {
  let income = 0;
  const spent = {};
  for (const e of inMonth(entries, month)) {
    if (e.type === 'income') income += e.amount;
    if (e.type === 'expense') spent[e.category] = (spent[e.category] || 0) + e.amount;
  }
  const due = mandatoryDue(mandatory, month);
  let expense = 0;
  for (const name of new Set([...Object.keys(spent), ...Object.keys(due)])) expense += Math.max(spent[name] || 0, due[name] || 0);
  return { income, expense, left: income - expense };
}

// Сколько потрачено по каждой категории с лимитом и цветом состояния.
// У обязательной категории «лимит» — это заложенная сумма; тревога только если записали больше неё.
export function categoryStatus(entries, month, limits, mandatory = {}) {
  const spent = {};
  for (const e of inMonth(entries, month)) {
    if (e.type === 'expense') spent[e.category] = (spent[e.category] || 0) + e.amount;
  }
  const due = mandatoryDue(mandatory, month);
  const names = new Set([...Object.keys(spent), ...Object.keys(limits), ...Object.keys(due)]);
  return [...names].map((category) => {
    const s = spent[category] || 0;
    const isMandatory = category in due;
    const limit = isMandatory ? due[category] : (limits[category] || 0);
    const ratio = limit > 0 ? s / limit : 0;
    const state = ratio > 1 ? 'over' : !isMandatory && ratio >= 0.8 ? 'warn' : 'ok';
    return { category, spent: s, limit, ratio, state, mandatory: isMandatory };
  });
}

// Какие категории ПОСЛЕ новой траты стали хуже (ok -> warn/over или warn -> over): о них предупреждаем.
export function newLimitAlerts(before, after) {
  const rank = { ok: 0, warn: 1, over: 2 };
  return after.filter((a) => {
    const b = before.find((x) => x.category === a.category);
    return rank[a.state] > rank[b ? b.state : 'ok'];
  });
}

// Перевод суммы в валюте (в центах) в рубли ПМР (в копейках). rate — копеек PRB за 1 единицу валюты.
export function toPrb(foreignCents, rate) {
  return Math.round((foreignCents * rate) / 100);
}
// Обратно: сколько это в валюте (в центах). 0, если курс не задан.
export function fromPrb(prbKop, rate) {
  return rate > 0 ? Math.round((prbKop * 100) / rate) : 0;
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

// Примерная цена рецепта в копейках: считаем по доле упаковки (без округления до целых упаковок), с отходами.
// products — каталог { id: { kind, price, packSize, waste } }. Продукт без цены или без размера упаковки пропускаем.
// stock — что уже есть дома ({ id: количество }): эта часть блюда ничего не стоит.
export function recipeCostKop(recipe, products, stock = {}) {
  let sum = 0;
  for (const ing of recipe?.ingredients || []) {
    const p = products?.[ing.productId]; if (!p) continue;
    const gross = Math.max(0, grossNeed(ing.amount, p.waste || 0) - (stock[ing.productId] || 0));
    if (p.kind === 'weight') sum += (p.price * gross) / 1000;
    else if (p.kind === 'piece') sum += p.price * gross;
    else if (p.packSize > 0) sum += (p.price * gross) / p.packSize;
  }
  return Math.round(sum);
}
// Цена на один день: завтрак считается на день, а готовка на несколько дней делится на число дней хранения.
export function recipeDayKop(recipe, products, stock = {}) {
  const total = recipeCostKop(recipe, products, stock);
  return recipe?.type === 'cook' ? Math.round(total / Math.max(1, recipe.keepDays || 1)) : total;
}

// Продукты блюда, на которые ещё не введена цена (цена 0 или нет размера упаковки): ['Лук репчатый', ...].
export function recipeMissing(recipe, products) {
  const out = [];
  for (const ing of recipe?.ingredients || []) {
    const p = products?.[ing.productId];
    if (p && (!(p.price > 0) || (p.kind === 'pack' && !(p.packSize > 0))) && !out.includes(p.name)) out.push(p.name);
  }
  return out;
}

// Главный продукт блюда: тот, которого по весу больше всего (чтобы не ставить рядом два блюда на одной основе).
function mainProduct(recipe) {
  let best = null;
  for (const i of recipe.ingredients || []) if (!best || i.amount > best.amount) best = i;
  return best ? best.productId : '';
}

// Собирает меню на N дней из самых дешёвых блюд, без одинаковой основы подряд.
// recipes и products — как в хранилище. Блюда с флагом treat (праздничные) и hidden не берём.
// Возвращает { days: { '1': { breakfast, dinner } }, avgDayKop } (цены — приблизительные, в копейках за день).
// Ничего случайного: один и тот же набор рецептов всегда даёт одно и то же меню (так проще проверять).
export function buildCheapMenu(recipes, products, { days = 30, dinnerPool = 12, breakfastPool = 14, maxRun = 4, stock = {} } = {}) {
  const priced = (slot) => Object.entries(recipes || {})
    .filter(([, r]) => (r.slot || (r.type === 'day' ? 'breakfast' : 'dinner')) === slot && !r.hidden && !r.treat && (r.ingredients || []).length && !recipeMissing(r, products).length) // блюда без цены на продукты не берём
    .map(([id, r]) => ({ id, r, kop: recipeDayKop(r, products, stock), main: mainProduct(r) }))
    .filter((x) => x.kop >= 0)
    .sort((a, b) => a.kop - b.kop || a.id.localeCompare(b.id));
  // Ставит блюда по очереди, пропуская те, у которых та же основа, что у предыдущего
  const order = (pool) => {
    const left = [...pool]; const out = [];
    while (left.length) {
      const prev = out[out.length - 1];
      let k = left.findIndex((x) => !prev || x.main !== prev.main);
      if (k < 0) k = 0;
      out.push(left.splice(k, 1)[0]);
    }
    return out;
  };
  const dinners = order(priced('dinner').slice(0, dinnerPool));
  // Завтраки: самые дешёвые, но обязательно несколько с яйцом (чтобы не жить на одних кашах)
  const allB = priced('breakfast'); const withEgg = (x) => (x.r.ingredients || []).some((i) => i.productId === 'p-egg' && i.amount >= 2);
  const cheapB = allB.slice(0, breakfastPool - 5);
  const eggB = allB.filter((x) => !cheapB.includes(x) && withEgg(x)).slice(0, 5);
  const breakfasts = order([...cheapB, ...eggB].sort((a, b) => a.kop - b.kop || a.id.localeCompare(b.id)));
  const plan = {}; for (let n = 1; n <= days; n++) plan[String(n)] = {};
  // Ужины: каждое блюдо варим на несколько дней подряд (не дольше, чем оно хранится, и не больше maxRun)
  let day = 1; let i = 0;
  while (day <= days && dinners.length) {
    const d = dinners[i % dinners.length]; i++;
    const run = Math.max(2, Math.min(maxRun, d.r.keepDays || 3));
    for (let n = day; n < day + run && n <= days; n++) plan[String(n)].dinner = d.id;
    day += run;
  }
  // Завтраки: каждый день новое, один и тот же — не чаще раза в круг
  for (let n = 1; n <= days && breakfasts.length; n++) plan[String(n)].breakfast = breakfasts[(n - 1) % breakfasts.length].id;
  let total = 0;
  for (let n = 1; n <= days; n++) {
    total += (recipes[plan[String(n)].breakfast] ? recipeDayKop(recipes[plan[String(n)].breakfast], products) : 0)
      + (recipes[plan[String(n)].dinner] ? recipeDayKop(recipes[plan[String(n)].dinner], products) : 0);
  }
  return { days: plan, avgDayKop: Math.round(total / days) };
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
  for (const slot of ['breakfast', 'lunch', 'salad', 'dinner']) {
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

// ---------- Меню по дням и список покупок ----------

// Номер дня меню: 1 — это startDate. Даты текстом «ГГГГ-ММ-ДД».
// Меньше 1 — меню ещё не началось, больше 30 — закончилось.
export function dayNumber(startDate, today) {
  const utc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(today) - utc(startDate)) / 86400000) + 1;
}

// Серия одинаковых ужинов, в которую входит день n: { id, from, to }.
// Суп на 4 дня — это одна серия из 4 дней.
export function dinnerRun(days, n) {
  const id = days[String(n)]?.dinner;
  if (!id) return null;
  let from = n; let to = n;
  while (days[String(from - 1)]?.dinner === id) from--;
  while (days[String(to + 1)]?.dinner === id) to++;
  return { id, from, to };
}

// Собирает список покупок из меню. Что покупать, считается само; ручные правки и отметки лежат в shopping:
//   shopping['p-milk']  = { qty: 7 }                       — своё количество (упаковки / граммы / штуки)
//   shopping['p-peas']  = { checked, boughtQty, boughtKop, factKop } — куплено (цена и количество «замораживаются»)
//   shopping['x-abc']   = { name, planKop, checked, factKop, removed } — позиция вне каталога (вводится вручную)
// Возвращает список строк. Купленное хранит цену чека и не пересчитывается при смене цен.
//   stock = { 'p-rice': 300 } — что осталось с прошлого месяца (г / мл / шт): это вычитается из того, что надо купить.
export function buildShoppingList(days, recipes, products, shopping = {}, stock = {}) {
  const used = menuUsage(days, recipes);
  const ids = new Set(Object.keys(used));
  // продукты из каталога, добавленные в список вручную или уже купленные
  for (const [key, m] of Object.entries(shopping)) if (products[key] && (m.qty > 0 || m.checked)) ids.add(key);
  for (const [key, v] of Object.entries(stock)) if (products[key] && v > 0 && used[key]) ids.add(key);
  const lines = [];
  for (const id of ids) {
    const p = products[id];
    if (!p) continue; // продукта нет в каталоге
    const m = shopping[id] || {};
    const need = grossNeed(used[id] || 0, p.waste || 0); // сколько нужно с учётом отходов
    const have = stock[id] > 0 ? stock[id] : 0; // уже есть дома с прошлого месяца
    const auto = p.kind === 'pack' ? packsNeeded(need, p.packSize, have) : Math.max(0, need - have); // что посоветует программа
    const checked = !!m.checked;
    const qty = checked && m.boughtQty != null ? m.boughtQty : (m.qty ?? auto);
    const nowKop = lineKop({ kind: p.kind, price: p.price, qty });
    const planKop = checked && m.boughtKop != null ? m.boughtKop : nowKop;
    const bought = p.kind === 'pack' ? qty * p.packSize : qty; // сколько всего принесём (г / мл / шт)
    const left = have + bought - need;
    lines.push({
      key: id, name: p.name, store: p.store || 'sheriff', aisle: p.aisle || 'другое', kind: p.kind, unit: p.unit, packSize: p.packSize || 0,
      qty, auto, need, bought, have, left, state: stockState(left, have + bought), planKop,
      factKop: checked ? (m.factKop ?? planKop) : null, checked, outside: false,
      // «Изменилось после покупки»: цену в каталоге поменяли, либо меню/рецепт теперь требует другого количества
      // (если количество правили вручную, не считаем: это выбор человека)
      priceChanged: checked && ((m.boughtKop != null && nowKop !== m.boughtKop) || (m.boughtQty != null && m.qty === undefined && auto !== m.boughtQty)),
      noPack: p.kind === 'pack' && !(p.packSize > 0), // не указан размер упаковки
    });
  }
  // позиции вне каталога
  for (const [key, m] of Object.entries(shopping)) {
    if (!key.startsWith('x-') || m.removed) continue;
    lines.push({ key, name: m.name || 'Без названия', aisle: 'вне каталога', kind: 'extra', unit: '', packSize: 0, qty: 1, auto: 1, need: 0, bought: 0, left: 0,
      state: 'ok', planKop: m.planKop || 0, factKop: m.checked ? (m.factKop ?? m.planKop ?? 0) : null, checked: !!m.checked, outside: true, priceChanged: false, noPack: false });
  }
  return lines.sort((a, b) => (a.aisle === b.aisle ? a.name.localeCompare(b.name, 'ru') : a.aisle.localeCompare(b.aisle, 'ru')));
}

// Итоги списка: сколько куплено, план, факт, разница, расход в день (с позициями вне каталога и без них).
export function shoppingTotals(lines, days = 30) {
  const active = lines.filter((l) => l.qty > 0 || l.checked); // позиции с нулевым количеством («не покупаем») не считаем
  const catalog = active.filter((l) => !l.outside);
  const plan = planTotal(active);
  const fact = factTotal(active);
  return {
    count: active.length, done: active.filter((l) => l.checked).length,
    plan, fact, diff: fact - plan,
    perDay: perDayKop(fact, days), perDayCatalog: perDayKop(factTotal(catalog), days),
  };
}

// ---------- Динамика по месяцам ----------

// Последние count месяцев, заканчивая endMonth: ["2026-07", ..., "2026-12"].
export function lastMonths(endMonth, count) {
  let [y, m] = endMonth.split('-').map(Number);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.unshift(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1; if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

// Итоги одного месяца. hasData=false, если записей за месяц нет (тогда «обязательные» не выдумывают расходы).
export function monthSummary(entries, month, mandatory = {}) {
  const has = inMonth(entries, month).length > 0;
  if (!has) return { month, income: 0, expense: 0, left: 0, saving: 0, hasData: false };
  const t = monthTotals(entries, month, mandatory);
  const saving = inMonth(entries, month).filter((e) => e.type === 'saving').reduce((s, e) => s + e.amount, 0);
  return { month, income: t.income, expense: t.expense, left: t.left, saving, hasData: true };
}

// Ряд помесячных итогов для графика.
export function seriesFor(entries, months, mandatory = {}) {
  return months.map((m) => monthSummary(entries, m, mandatory));
}

// Расходы по категориям за период (по записям), от большего к меньшему.
export function categoryTotalsFor(entries, months) {
  const set = new Set(months); const by = {};
  for (const e of entries) {
    if (e.type === 'expense' && set.has(e.date.slice(0, 7))) by[e.category] = (by[e.category] || 0) + e.amount;
  }
  return Object.entries(by).map(([category, spent]) => ({ category, spent })).sort((a, b) => b.spent - a.spent);
}

// Анализ периода: суммы, средние, разброс зарплат, лучший/худший месяц, тренд расходов, топ категорий.
export function analyzePeriod(series, cats = []) {
  const act = series.filter((s) => s.hasData);
  const sum = (k) => act.reduce((a, s) => a + s[k], 0);
  const n = act.length;
  const out = { months: series.length, active: n, income: sum('income'), expense: sum('expense'), left: sum('left'), saving: sum('saving') };
  out.avgIncome = n ? Math.round(out.income / n) : 0;
  out.avgExpense = n ? Math.round(out.expense / n) : 0;
  out.expenseShare = out.income > 0 ? out.expense / out.income : 0;
  out.savingRate = out.income > 0 ? out.saving / out.income : 0;
  const withIncome = act.filter((s) => s.income > 0);
  out.minIncome = withIncome.length ? withIncome.reduce((a, s) => (s.income < a.income ? s : a)) : null;
  out.maxIncome = withIncome.length ? withIncome.reduce((a, s) => (s.income > a.income ? s : a)) : null;
  out.best = n ? act.reduce((a, s) => (s.left > a.left ? s : a)) : null;
  out.worst = n ? act.reduce((a, s) => (s.left < a.left ? s : a)) : null;
  out.negMonths = act.filter((s) => s.left < 0).length;
  // тренд расходов: вторая половина периода против первой (нужно хотя бы 4 месяца с данными)
  out.trend = null;
  if (n >= 4) {
    const h = Math.floor(n / 2);
    const first = act.slice(0, h); const second = act.slice(n - h);
    const a = first.reduce((s, x) => s + x.expense, 0) / h; const b = second.reduce((s, x) => s + x.expense, 0) / h;
    if (a > 0) out.trend = (b - a) / a;
  }
  const total = cats.reduce((s, c) => s + c.spent, 0);
  out.top = cats.slice(0, 3).map((c) => ({ ...c, share: total ? c.spent / total : 0 })).filter((c) => c.share >= 0.01); // совсем мелкие (<1%) не показываем
  return out;
}

// Готовые фразы анализа. fmt — функция показа денег, name — короткое имя месяца ("2026-07" -> "июль 2026").
export function insightLines(a, fmt, name) {
  const L = [];
  if (a.active < 2) return L;
  if (a.minIncome && a.maxIncome && a.minIncome.income !== a.maxIncome.income) {
    L.push(`Доход меняется: от ${fmt(a.minIncome.income)} (${name(a.minIncome.month)}) до ${fmt(a.maxIncome.income)} (${name(a.maxIncome.month)}), в среднем ${fmt(a.avgIncome)} в месяц.`);
  } else L.push(`Доход стабильный: около ${fmt(a.avgIncome)} в месяц.`);
  if (a.income > 0) L.push(`На расходы уходит в среднем ${Math.round(a.expenseShare * 100)}% дохода (${fmt(a.avgExpense)} в месяц).`);
  L.push(`${a.left >= 0 ? 'Остаток за период' : 'Перерасход за период'}: ${fmt(Math.abs(a.left))}. Лучший месяц — ${name(a.best.month)} (${fmt(a.best.left)}), самый тяжёлый — ${name(a.worst.month)} (${fmt(a.worst.left)}).`);
  if (a.negMonths) L.push(`В минус ушли месяцев: ${a.negMonths} из ${a.active}.`);
  if (a.trend !== null) {
    const p = Math.round(Math.abs(a.trend) * 100);
    L.push(p < 5 ? 'Расходы держатся примерно на одном уровне.' : a.trend > 0 ? `Расходы растут: во второй половине периода на ${p}% больше, чем в первой.` : `Расходы снижаются: во второй половине периода на ${p}% меньше, чем в первой.`);
  }
  if (a.top.length) L.push(`Больше всего уходит на: ${a.top.map((c) => `${c.category} (${Math.round(c.share * 100)}%)`).join(', ')}.`);
  if (a.saving > 0) L.push(`Отложено ${fmt(a.saving)} — это ${a.savingRate < 0.01 ? 'меньше 1' : Math.round(a.savingRate * 100)}% дохода.`);
  return L;
}

// Что останется дома после месяца: по купленным (отмеченным) позициям каталога. Нужно, чтобы в новом месяце не покупать это снова.
// Возвращает { 'p-rice': 300, ... } (г / мл / шт).
export function leftoverStock(lines) {
  const out = {};
  for (const l of lines) if (!l.outside && l.checked && l.left > 0) out[l.key] = l.left;
  return out;
}

// ---------- Меню «как мы привыкли»: бутерброды на завтрак, на обед и ужин разные блюда, к ним салат ----------
// Суп это или «сухое» блюдо (каша, плов, макароны, жаркое). Определяем по названию.
export function dishKind(recipe) {
  return /суп|борщ|щи\b/i.test(recipe?.name || '') ? 'soup' : 'dry';
}

// Завтрак: бутерброды по кругу (чаще Янтарь и колбаса, икра раз в неделю).
// Обед и ужин: блоки по 2–3 дня; если на обед суп, то на ужин «сухое», и наоборот. Салат меняется раз в два дня.
// Блюда с ценой ставим первыми, но без цены тоже берём: цену человек введёт сам. Ничего случайного.
export function buildHabitMenu(recipes, products, { days = 30, stock = {} } = {}) {
  const list = (slot) => Object.entries(recipes || {})
    .filter(([, r]) => (r.slot || (r.type === 'day' ? 'breakfast' : 'dinner')) === slot && !r.hidden && !r.treat && (r.ingredients || []).length)
    .map(([id, r]) => ({ id, r, kind: dishKind(r), miss: recipeMissing(r, products).length > 0, kop: recipeDayKop(r, products, stock) }))
    .sort((a, b) => Number(a.miss) - Number(b.miss) || a.kop - b.kop || a.id.localeCompare(b.id));
  const sandwiches = ['b-sw-yantar', 'b-sw-venger', 'b-sw-nevskaya', 'b-sw-yantar', 'b-sw-caviar', 'b-sw-venger', 'b-sw-nevskaya'].filter((id) => recipes?.[id] && !recipes[id].hidden);
  const bAll = list('breakfast').map((x) => x.id);
  const breakfasts = sandwiches.length ? sandwiches : bAll.slice(0, 7);
  const lunch = { soup: list('lunch').filter((x) => x.kind === 'soup'), dry: list('lunch').filter((x) => x.kind === 'dry') };
  const dinner = { soup: list('dinner').filter((x) => x.kind === 'soup'), dry: list('dinner').filter((x) => x.kind === 'dry') };
  const salads = list('salad');
  const used = { 'lunch.soup': 0, 'lunch.dry': 0, 'dinner.soup': 0, 'dinner.dry': 0 };
  const take = (slot, kind) => { // следующее блюдо этого вида (по кругу); если такого вида нет, берём другой
    const pool = (slot === 'lunch' ? lunch : dinner)[kind].length ? (slot === 'lunch' ? lunch : dinner)[kind] : (slot === 'lunch' ? lunch : dinner)[kind === 'soup' ? 'dry' : 'soup'];
    if (!pool.length) return null;
    const key = `${slot}.${kind}`; const pick = pool[used[key] % pool.length]; used[key]++;
    return pick;
  };
  const plan = {}; for (let n = 1; n <= days; n++) plan[String(n)] = {};
  let n = 1; let block = 0;
  while (n <= days) {
    const lunchKind = block % 2 === 0 ? 'soup' : 'dry';
    const d = take('dinner', lunchKind === 'soup' ? 'dry' : 'soup'); const l = take('lunch', lunchKind);
    const len = Math.max(2, Math.min(3, d?.r.keepDays || 3));
    for (let k = n; k < n + len && k <= days; k++) { if (d) plan[String(k)].dinner = d.id; if (l) plan[String(k)].lunch = l.id; }
    n += len; block++;
  }
  for (let k = 1; k <= days; k++) {
    if (breakfasts.length) plan[String(k)].breakfast = breakfasts[(k - 1) % breakfasts.length];
    if (salads.length) plan[String(k)].salad = salads[Math.floor((k - 1) / 2) % salads.length].id;
  }
  let sum = 0;
  for (const d of Object.values(plan)) for (const id of Object.values(d)) sum += recipeDayKop(recipes[id], products, stock);
  return { days: plan, avgDayKop: Math.round(sum / Math.max(1, days)) };
}

// Сколько порций выходит из рецепта. Количества в рецептах даны на двоих: день = 2 порции (по одной на человека),
// готовка на несколько дней = 2 порции на каждый день. Своё число можно записать в recipe.servings.
export function servingsOf(recipe) {
  if (recipe?.servings > 0) return Math.round(recipe.servings);
  return 2 * (recipe?.type === 'cook' ? Math.max(1, recipe.keepDays || 1) : 1);
}
// Текст для экрана: «6 порций — по 3 на человека (на двоих)».
export function servingsText(recipe) {
  const n = servingsOf(recipe); const per = n / 2;
  const word = (k) => (k % 10 === 1 && k % 100 !== 11 ? 'порция' : [2, 3, 4].includes(k % 10) && ![12, 13, 14].includes(k % 100) ? 'порции' : 'порций');
  return `${n} ${word(n)} — по ${Number.isInteger(per) ? per : String(per).replace('.', ',')} на человека (на двоих)`;
}
