// food-ui.js — вкладка «Продукты»: экраны, окна редактирования и нажатия.
// Расчёты берём из logic.js, данные — из хранилища (store.getMeta / patchMeta).
// app.js создаёт эту вкладку одной строкой (createFoodUI) и передаёт нужные помощники.
import { parseAmount, dayNumber, dinnerRun, buildShoppingList, leftoverStock, recipeMissing, buildHabitMenu, servingsOf, servingsText, shoppingTotals, grossNeed, recipeDayKop, buildCheapMenu } from './logic.js';
import { loadStarterSet, menuDocId, starterSet } from './food-data.js';
import { HOWTO } from './food-howto.js';

const SLOT_NAMES = { breakfast: 'Завтрак', lunch: 'Обед', salad: 'Салат', dinner: 'Ужин' };
const KIND_NAMES = { pack: 'Упаковка', weight: 'На вес', piece: 'Штуки' };
const AISLES = ['мясное', 'молочное', 'овощи', 'фрукты', 'крупы', 'бакалея', 'напитки', 'другое'];
const UNIT_NAMES = { g: 'г', kg: 'кг', ml: 'мл', l: 'л', pcs: 'шт' };

export function createFoodUI(ctx) {
  // ctx: { store, esc, money, icon, toInput, todayStr, niceDate, settings(), entries() }
  const { store, esc, money, toInput, todayStr, niceDate } = ctx;
  // Значок магазина слева от названия: «Шериф» — логотип, «Рынок» — иконка. Без поля store = Шериф.
  const storeBadge = (st) => (st === 'market'
    ? `<span class="ico store-badge" role="img" aria-label="Рынок" title="Рынок">${ctx.icon('market', 14)}</span>`
    : st === 'extra' ? '' : '<img class="store-badge" src="icons/sheriff.png" alt="Шериф" title="Шериф">');

  // Всё, что вкладка помнит: какой раздел открыт и последние загруженные данные.
  const ui = { open: {}, q: '', sort: 'name', seg: 'today', cat: 'products', showMonth: false, loaded: false, error: false, menuId: null, food: { products: {}, recipes: {}, menu: {} } };
  let sheet = null; // что открыто в окне: { type, id, draft, returnTo }

  // ---------- Помощники ----------
  // «Как готовить»: свой текст рецепта или готовый из набора. Раскрывается только по нажатию.
  const howtoOf = (id, r) => (r && r.howto) || HOWTO[id] || '';
  const stepsHtml = (text) => esc(text).replace(/\s*(\d+)\)\s/g, '<br>$1) ').replace(/^<br>/, '');
  function howtoBlock(id, r) {
    const text = howtoOf(id, r);
    const items = (r.ingredients || []).map((i) => `<li>${esc(productName(i.productId))} <b>${esc(fmtQty(i.amount, ui.food.products[i.productId]?.unit || 'g'))}</b></li>`).join('');
    if (!text && !items) return '';
    return `<details class="howto"><summary>Как готовить</summary><div class="howto-body"><div class="muted">Что нужно · ${esc(servingsText(r))}</div><ul class="takeout">${items}</ul>${text ? `<div class="muted">Как делать</div><p>${stepsHtml(text)}</p>` : '<p class="muted">Описания пока нет. Его можно добавить в «Мои блюда».</p>'}</div></details>`;
  }
  const trim = (x) => String(Math.round(x * 100) / 100).replace('.', ','); // 1.5 -> "1,5"
  // 1250, 'g' -> "1,25 кг"; 300, 'ml' -> "300 мл"; 4, 'pcs' -> "4 шт"
  function fmtQty(n, unit) {
    if (unit === 'pcs') return `${n} шт`;
    const big = n >= 1000;
    if (unit === 'ml') return big ? `${trim(n / 1000)} л` : `${n} мл`;
    return big ? `${trim(n / 1000)} кг` : `${n} г`;
  }
  const entryId = (key) => `food-${ui.menuId.slice(5)}-${key}`; // номер траты привязан к позиции: с двух телефонов не задвоится
  const who = () => localStorage.getItem('food-who') || ctx.settings().who[0];
  const productName = (id) => ui.food.products[id]?.name || '—';
  const menuPatch = (changes) => store.patchMeta(ui.menuId, changes);
  const today = () => todayStr();

  // ---------- Загрузка данных ----------
  // Читаем каталог, рецепты и меню. Меню могло начаться в прошлом месяце, поэтому смотрим и туда.
  async function load() {
    try {
      let products = await store.getMeta('products');
      let recipes = await store.getMeta('recipes');
      let id = menuDocId(today());
      let menu = await store.getMeta(id);
      if (!menu.startDate) {
        // Меню могло начаться в прошлом месяце (например 18-го): тогда день 30 уже в следующем. Берём его, пока не прошло 31 день.
        const [y, m] = today().split('-').map(Number);
        const prevId = menuDocId(m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`);
        const prev = await store.getMeta(prevId);
        if (prev.startDate && dayNumber(prev.startDate, today()) <= 31) { id = prevId; menu = prev; }
      }
      // Новые продукты и рецепты из готового набора добавляем сами (меню, цены и всё своё не трогаем)
      if (Object.keys(products.items || {}).length && !ui.autoAdded) {
        ui.autoAdded = true;
        const set = starterSet();
        const miss = Object.keys(set.products).some((k) => !products.items[k]) || Object.keys(set.recipes).some((k) => !(recipes.items || {})[k]);
        if (miss) { try { await loadStarterSet(store, today(), { menu: false }); products = await store.getMeta('products'); recipes = await store.getMeta('recipes'); } catch (e) { /* нет связи: попробуем в следующий раз */ ui.autoAdded = false; } }
      }
      ui.food = { products: products.items || {}, recipes: recipes.items || {}, menu };
      ui.menuId = id;
      ui.error = false;
    } catch (e) {
      console.error('Продукты:', e);
      ui.error = true; // чаще всего нет связи
    }
    ui.loaded = true;
  }

  // Всё, что считается из данных: список покупок, итоги, номер дня.
  function derived() {
    const { products, recipes, menu } = ui.food;
    const days = menu.days || {};
    const lines = buildShoppingList(days, recipes, products, menu.shopping || {}, menu.stock || {});
    return { lines, totals: shoppingTotals(lines), days, n: menu.startDate ? dayNumber(menu.startDate, today()) : 0 };
  }

  // ---------- Экран ----------
  function render() {
    const head = '<header class="top"><h1>Продукты</h1><p class="hello">Что едим сегодня и что купить</p></header>';
    if (!ui.loaded) return `${head}<div class="empty muted">Загрузка…</div>`;
    if (ui.error) return `${head}<div class="card"><p>Не получилось загрузить данные. Проверьте интернет и повторите.</p><button data-food="retry">Повторить</button></div>`;
    const seg = (v, text) => `<button class="${ui.seg === v ? 'on' : ''}" data-food="seg" data-v="${v}">${text}</button>`;
    const bar = `<div class="segbar">${seg('today', 'Сегодня')}${seg('shop', 'Купить')}${seg('catalog', 'Мои блюда')}</div>`;
    const body = ui.seg === 'today' ? todayView() : ui.seg === 'shop' ? shopView() : catalogView();
    return head + bar + body;
  }

  // Пока меню нет: предлагаем загрузить готовый набор
  const starterCard = (text) => `<div class="card empty"><b>${text}</b>
    <p class="muted">Загрузим готовое меню на 30 дней, продукты и рецепты. День 1 — сегодня. Потом всё можно менять. Всё, что у вас уже есть, останется как есть.</p>
    <button data-food="starter">Загрузить готовое меню</button></div>`;

  // ----- «Сегодня» -----
  function todayView() {
    const { menu, recipes } = ui.food;
    if (!menu.startDate || !Object.keys(menu.days || {}).length) return starterCard('Меню ещё нет');
    const { days, n, totals: tot } = derived();
    if (n < 1) return `<div class="card"><b>Меню начнётся ${esc(niceDate(menu.startDate))}</b></div>`;
    if (n > 30) {
      // Меню лежит в документе своего месяца. Если оно началось 1-го числа, а сегодня 31-е, новое меню того же месяца записать некуда: ждём следующий месяц.
      const sameMonth = ui.menuId === menuDocId(today());
      return `<div class="card empty"><b>Месяц закончился</b>${sameMonth ? '<p class="muted">Меню на 30 дней прошло. Новое можно начать завтра, с нового месяца.</p>'
        : '<p class="muted">Меню на 30 дней прошло. Можно начать новое.</p><button data-food="starter">Начать новый месяц</button>'}</div>`;
    }
    const day = days[String(n)] || {};
    const eaten = menu.eaten?.[String(n)] || {};
    const meal = (slot) => {
      const r = recipes[day[slot]];
      if (!r) return `<div class="card meal"><div class="muted">${SLOT_NAMES[slot]}</div><b>Не выбрано</b><div class="row"><button class="secondary" data-food="swap" data-slot="${slot}">Выбрать блюдо</button></div></div>`;
      let sub = ''; let warn = '';
      if (slot === 'dinner') {
        const run = dinnerRun(days, n); const len = run.to - run.from + 1;
        if (len > 1) sub = `Готовим один раз на ${len} дн. Сегодня ${n - run.from + 1}-й день`;
        if (r.keepDays && len > r.keepDays) warn = `Варим на ${len} дн., а хранится около ${r.keepDays}. Следите за свежестью`;
      }
      return `<div class="card meal ${eaten[slot] ? 'is-eaten' : ''}">
        <div class="meal-top"><span class="muted">${SLOT_NAMES[slot]}</span>${missingOf(r).length ? '<span class="price-chip warn-text">нужна цена</span>' : `<span class="price-chip">≈ ${money(recipeDayKop(r, ui.food.products))} в день</span>`}</div><div class="mid">${esc(r.name)}</div>
        ${sub ? `<div class="muted">${esc(sub)}</div>` : ''}${warn ? `<div class="note warn-text">${esc(warn)}</div>` : ''}
        ${r.note && slot === 'dinner' && !warn ? `<div class="muted">${esc(r.note)}</div>` : ''}
        ${missingOf(r).length ? `<div class="note warn-text">Нет цены: ${esc(missingOf(r).join(', '))}. Введите её в «Мои блюда».</div>` : ''}
        ${howtoBlock(day[slot], r)}
        <div class="row"><button class="${eaten[slot] ? 'secondary' : ''}" data-food="eat" data-slot="${slot}" aria-pressed="${!!eaten[slot]}">${eaten[slot] ? '✓ Съели' : 'Съели'}</button>
        <button class="secondary" data-food="swap" data-slot="${slot}">Заменить</button></div></div>`;
    };
    return `<div class="card hero-day"><div class="muted">${esc(niceDate(today()))}</div><div class="mid">День ${n} из 30</div>
      <div class="bar"><i style="width:${Math.round((n / 30) * 100)}%"></i></div>
      <div class="muted">Закупка на месяц по плану: ${money(tot.plan)}</div><div class="muted">≈ ${money(tot.perDay)} в день</div></div>
      ${meal('breakfast')}${meal('lunch')}${meal('salad')}${meal('dinner')}${habitCard(day)}${takeOutCard(n, day, days)}
      <button class="secondary wide" data-food="month">${ui.showMonth ? 'Скрыть месяц' : 'Меню на 30 дней'}</button>${ui.showMonth ? `<button class="secondary wide" data-food="cheap">Собрать самое дешёвое меню</button><button class="secondary wide" data-food="habit">Составить меню: бутерброды, суп и второе, салат</button>${monthView(days, n, menu.eaten || {})}` : ''}`;
  }
  // Если обедов и салатов в меню ещё нет, предлагаем собрать меню «как мы привыкли»
  const habitCard = (day) => (day.lunch || day.salad ? '' : `<div class="card habit-card"><b>Меню под ваши привычки</b><p class="muted">Завтрак — бутерброды (Янтарь, колбаса, иногда икра). На обед и ужин разные блюда: суп и «сухое» по очереди. К столу салат.</p><button data-food="habit">Составить такое меню</button></div>`);
  const missingOf = (r) => recipeMissing(r, ui.food.products);
  // «Что достать»: продукты на сегодня. Ужин, приготовленный раньше, повторно не достаём.
  function takeOutCard(n, day, days) {
    const rows = [];
    const add = (id) => (ui.food.recipes[id]?.ingredients || []).forEach((i) => {
      const p = ui.food.products[i.productId];
      rows.push(`<li>${esc(productName(i.productId))} <b>${esc(fmtQty(i.amount, p?.unit || 'g'))}</b></li>`);
    });
    if (day.breakfast) add(day.breakfast);
    if (day.lunch) add(day.lunch);
    if (day.salad) add(day.salad);
    let dinnerNote = '';
    if (day.dinner) {
      const run = dinnerRun(days, n);
      if (run.from === n) add(day.dinner); else dinnerNote = '<p class="muted">Ужин уже приготовлен раньше, достаём только завтрак.</p>';
    }
    return `<div class="card"><div class="muted">Что достать</div><ul class="takeout">${rows.join('') || '<li class="muted">Ничего</li>'}</ul>${dinnerNote}</div>`;
  }
  function monthView(days, n, eaten) {
    const rows = Object.keys(days).map(Number).sort((a, b) => a - b).map((k) => {
      const d = days[String(k)]; const e = eaten[String(k)] || {};
      return `<div class="month-row ${k === n ? 'now' : ''}"><b>${k}</b><div class="grow"><div>${e.breakfast ? '✓ ' : ''}${esc(ui.food.recipes[d.breakfast]?.name || '—')}</div>${d.lunch ? `<div class="muted">${e.lunch ? '✓ ' : ''}${esc(ui.food.recipes[d.lunch]?.name || '—')}</div>` : ''}${d.salad ? `<div class="muted">${e.salad ? '✓ ' : ''}${esc(ui.food.recipes[d.salad]?.name || '—')}</div>` : ''}<div class="muted">${e.dinner ? '✓ ' : ''}${esc(ui.food.recipes[d.dinner]?.name || '—')}</div></div></div>`;
    }).join('');
    return `<div class="card list">${rows}</div>`;
  }

  // ----- «Покупки» -----
  function shopView() {
    const { menu } = ui.food;
    if (!menu.startDate) return starterCard('Списка покупок пока нет');
    const { lines, totals: t } = derived();
    const active = lines.filter((l) => l.qty > 0 || l.checked);
    const skipped = lines.filter((l) => l.qty === 0 && !l.checked);
    const todo = active.filter((l) => !l.checked);
    const bought = active.filter((l) => l.checked);
    const pct = t.count ? Math.round((t.done / t.count) * 100) : 0;
    const diff = t.done && t.diff !== 0 ? ` <span class="${t.diff > 0 ? 'error' : ''}">(${t.diff > 0 ? '+' : t.diff < 0 ? '−' : ''}${money(Math.abs(t.diff))})</span>` : '';
    const whoOpts = ctx.settings().who.map((w) => `<option ${w === who() ? 'selected' : ''}>${esc(w)}</option>`).join('');
    const left = todo.reduce((sum, l) => sum + l.planKop, 0); // сколько ещё осталось купить (по плану)
    // «Расход в день»: если есть позиции вне каталога, показываем сразу (там важна разница), иначе прячем в «Ещё»
    const out = lines.some((l) => l.outside);
    const perDay = { out, text: `Расход в день ≈ ${money(t.perDay)}${out ? ` (по каталогу ${money(t.perDayCatalog)})` : ''}` };
    const hint = t.done === 0 ? '<p class="muted shop-hint">Отмечайте купленное галочкой слева. Чтобы поменять количество или цену — нажмите на строку.</p>' : '';
    const head = `<div class="card shop-sticky">
      <div class="shop-head"><b>Куплено ${t.done} из ${t.count}</b><span class="muted">по плану ${money(t.plan)}</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="muted shop-left">Осталось ${todo.length} поз. ≈ ${money(left)} · факт ${money(t.fact)}${diff}</div>
      ${perDay.out ? `<div class="muted">${perDay.text}</div>` : ''}
      <details class="shop-more"><summary>Кто покупает и расход в день</summary>
        ${perDay.out ? '' : `<div class="muted">${perDay.text}</div>`}
        <label class="field">Кто покупает<select id="food-who">${whoOpts}</select></label></details></div>${hint}`;
    // Непокупленное: сначала по магазинам (идёшь по одному), внутри по отделам
    const rank = (a) => (AISLES.includes(a) ? AISLES.indexOf(a) : 99); // знакомые отделы по порядку, остальные в конце
    const storeOf = (l) => (l.outside ? 'other' : l.store === 'market' ? 'market' : l.store === 'extra' ? 'other' : 'sheriff');
    const STORES = [['sheriff', 'Шериф'], ['market', 'Рынок'], ['other', 'Другое']];
    const groups = STORES.map(([id, title]) => {
      const part = todo.filter((l) => storeOf(l) === id); if (!part.length) return '';
      const sum = part.reduce((acc, l) => acc + l.planKop, 0);
      const aisles = [...new Set(part.map((l) => l.aisle))].sort((x, y) => rank(x) - rank(y) || x.localeCompare(y, 'ru'));
      return `<h3 class="store-h"><span>${title}</span><span>${money(sum)}</span></h3>` + aisles.map((a) => `<h4 class="aisle-h">${esc(a)}</h4><div class="card list">${part.filter((l) => l.aisle === a).map(lineRow).join('')}</div>`).join('');
    }).join('');
    const doneBlock = bought.length ? `<h3 class="aisle">Куплено</h3><div class="card list">${bought.map(lineRow).join('')}</div>` : '';
    const skippedBlock = skipped.length ? `<details class="card"><summary>Не нужно покупать (${skipped.length})</summary><div class="list">${skipped.map(lineRow).join('')}</div></details>` : '';
    // остатки: одна строка, только чтение
    const rest = active.filter((l) => !l.outside && l.left > 0);
    const restBlock = `<details class="card"><summary>Что останется после месяца (${rest.length})</summary>
      ${rest.map((l) => `<div class="rest-row"><span>${esc(l.name)}</span><b>${esc(fmtQty(l.left, l.unit))}</b></div>`).join('') || '<p class="muted">Ничего не останется.</p>'}</details>`;
    return `${head}${todo.length ? groups : '<div class="card empty"><b>Всё куплено</b></div>'}${doneBlock}
      <div class="card shop-total"><div><span class="muted">Всего по плану</span><b>${money(t.plan)}</b></div><div><span class="muted">Потрачено</span><b>${money(t.fact)}</b></div></div>
      <button class="secondary wide" data-food="add">Добавить покупку</button>${skippedBlock}${restBlock}`;
  }
  // Одна строка списка: галочка, название с количеством, цена
  function lineRow(l) {
    const qtyText = l.outside ? 'вне каталога' : l.kind === 'pack' ? (l.packSize ? `${l.qty} × ${fmtQty(l.packSize, l.unit)}` : `${l.qty} уп.`) : l.kind === 'weight' ? fmtQty(l.qty, 'g') : `${l.qty} шт`;
    const flags = [];
    if (l.noPack) flags.push('<span class="error">укажи размер упаковки</span>');
    if (l.have > 0) flags.push(`<span class="ok-text">дома есть ${esc(fmtQty(l.have, l.kind === 'weight' ? 'g' : l.unit))}</span>`);
    if (!l.outside && l.state === 'short') flags.push(`<span class="error">не хватает ${esc(fmtQty(-l.left, l.unit))}</span>`);
    else if (!l.outside && l.state === 'tight') flags.push('<span class="warn-text">хватит впритык</span>');
    if (l.priceChanged) flags.push('<span class="warn-text">Изменилось после покупки</span>');
    const k = esc(l.key);
    return `<div class="shop-row ${l.checked ? 'done' : ''}">
      <button class="check ${l.checked ? 'on' : ''}" data-food="check" data-key="${k}" aria-pressed="${l.checked}" aria-label="Куплено: ${esc(l.name)}">${l.checked ? '✓' : ''}</button>
      <div class="grow" data-food="qty" data-key="${k}" role="button" tabindex="0"><div class="title"><span>${esc(l.name)}</span></div><div class="muted">${esc(qtyText)}${flags.length ? ' · ' + flags.join(' · ') : ''}</div></div>
      ${l.checked ? `<div class="price tap" data-food="price" data-key="${k}" role="button" tabindex="0">${money(l.factKop)}</div>` : `<div class="price">${money(l.planKop)}</div>`}</div>`;
  }

  // ----- «Каталог» -----
  // Поиск и сортировка живут в ui.q и ui.sort. Список перерисовываем отдельно (catalogList), чтобы при вводе не терялся фокус.
  function catalogList() {
    const { products, recipes } = ui.food;
    const q = (ui.q || '').trim().toLowerCase();
    if (ui.cat === 'products') {
      const all = Object.entries(products).map(([id, p]) => ({ id, ...p }))
        .filter((p) => !q || p.name.toLowerCase().includes(q))
        .sort((a, b) => Number(!!a.hidden) - Number(!!b.hidden) || a.name.localeCompare(b.name, 'ru'));
      const row = (p) => {
        const price = !(p.price > 0) ? '<span class="warn-text">цена не указана</span>' : p.kind === 'weight' ? `${money(p.price)} за кг` : p.kind === 'piece' ? `${money(p.price)} за шт` : `${money(p.price)} за ${p.packSize ? esc(fmtQty(p.packSize, p.unit)) : '?'}`;
        return `<div class="food-row ${p.hidden ? 'dim' : ''}" data-food="edit-product" data-id="${esc(p.id)}" role="button" tabindex="0"><div class="grow"><div class="title">${storeBadge(p.store)}<span>${esc(p.name)}</span></div><div class="muted">${price}${p.hidden ? ' · скрыт' : ''}</div></div><span class="chev">›</span></div>`;
      };
      if (!Object.keys(products).length) return starterCard('Пока нет продуктов');
      if (!all.length) return noResults();
      // Продукты без цены — отдельным списком ниже. Как только введёшь цену, продукт переедет в основной список.
      const noPrice = all.filter((p) => !(p.price > 0)); const withPrice = all.filter((p) => p.price > 0);
      return (withPrice.length ? `<div class="card list">${withPrice.map(row).join('')}</div>` : '')
        + (noPrice.length ? `<h3 class="aisle">Без цены · ${noPrice.length}</h3><p class="muted">Введите цену, и продукт попадёт в основной список. Блюда с такими продуктами пока не считаются.</p><div class="card list">${noPrice.map(row).join('')}</div>` : '');
    }
    // Рецепты: поиск по названию и по продуктам внутри
    let all = Object.entries(recipes).map(([id, r]) => ({ id, ...r, dayKop: recipeDayKop(r, ui.food.products) }))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || (r.ingredients || []).some((i) => productName(i.productId).toLowerCase().includes(q)));
    all = ui.sort === 'cheap' ? all.sort((a, b) => (Number(missingOf(a).length > 0) - Number(missingOf(b).length > 0)) || a.dayKop - b.dayKop || a.name.localeCompare(b.name, 'ru')) : all.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const saladRow = (r) => `<div class="food-row ${r.hidden ? 'dim' : ''}" data-food="edit-recipe" data-id="${esc(r.id)}" role="button" tabindex="0"><div class="grow"><div class="title">${esc(r.name)}</div><div class="muted">${missingOf(r).length ? `<span class="warn-text">нужна цена: ${esc(missingOf(r).slice(0, 2).join(', '))}</span>` : `≈ ${money(r.dayKop)} на день`} · ${(r.ingredients || []).length} продуктов · ${servingsOf(r)} порц.${r.hidden ? ' · скрыт' : ''}</div></div><span class="chev">›</span></div>`;
    if (ui.cat === 'salads') { // отдельная вкладка «Салаты»: простой список без папок
      const sal = all.filter((r) => r.slot === 'salad');
      if (!sal.length) return starterCard('Салатов пока нет');
      return `<div class="card list">${sal.map(saladRow).join('')}</div>`;
    }
    // Серии ужинов считаем один раз за отрисовку, а не для каждой строки
    const runs = new Map(); const days = ui.food.menu.days || {};
    for (const k of Object.keys(days).map(Number)) { const run = dinnerRun(days, k); if (run?.id) runs.set(run.id, Math.max(runs.get(run.id) || 0, run.to - run.from + 1)); }
    const row = (r) => {
      const len = r.slot === 'dinner' ? runs.get(r.id) || 0 : 0;
      const warn = len > 1 && r.keepDays && len > r.keepDays ? `<div class="warn-text">Варим на ${len} дн., хранится ${r.keepDays}</div>` : '';
      return `<div class="food-row ${r.hidden ? 'dim' : ''}" data-food="edit-recipe" data-id="${esc(r.id)}" role="button" tabindex="0"><div class="grow"><div class="title">${esc(r.name)}</div><div class="muted">${missingOf(r).length ? `<span class="warn-text">нужна цена: ${esc(missingOf(r).slice(0, 2).join(', '))}${missingOf(r).length > 2 ? ' и ещё ' + (missingOf(r).length - 2) : ''}</span>` : `≈ ${money(r.dayKop)} в день`} · ${(r.ingredients || []).length} продуктов · ${servingsOf(r)} порц.${r.hidden ? ' · скрыт' : ''}${r.treat ? ' · праздничное' : ''}</div>${warn}</div><span class="chev">›</span></div>`;
    };
    // Каждая группа — раскрывающийся блок. Что раскрыто, запоминаем (ui.open); при поиске раскрываем всё.
    const group = (slot, title) => {
      const rs = all.filter((r) => r.slot === slot);
      return rs.length ? `<details class="card fold" data-fold="${slot}" ${ui.open[slot] || q ? 'open' : ''}><summary data-food="fold">${title} <span class="muted">· ${rs.length}</span></summary><div class="list">${rs.map(row).join('')}</div></details>` : '';
    };
    if (!Object.keys(recipes).length) return starterCard('Рецептов пока нет');
    return all.length ? group('breakfast', 'Завтраки') + group('lunch', 'Обеды') + group('dinner', 'Ужины') : noResults();
  }
  const noResults = () => `<div class="card empty"><b>Ничего не найдено</b><p class="muted">Попробуйте другое слово.</p><button class="secondary" data-food="clear-q">Сбросить поиск</button></div>`;
  function catalogView() {
    const { products, recipes } = ui.food;
    const seg = (v, text) => `<button class="${ui.cat === v ? 'on' : ''}" data-food="cat" data-v="${v}">${text}</button>`;
    const bar = `<div class="segbar small">${seg('products', 'Продукты')}${seg('recipes', 'Рецепты')}${seg('salads', 'Салаты')}</div>`;
    const set = starterSet(); // сколько продуктов и рецептов из готового набора ещё не добавлено
    const missing = Object.keys(set.products).filter((id) => !products[id]).length + Object.keys(set.recipes).filter((id) => !recipes[id]).length;
    const more = Object.keys(products).length && missing ? `<button class="secondary wide" data-food="starter-new">Добавить новое из готового набора (${missing})</button>` : '';
    const chip = (v, text) => `<button class="chip-btn ${ui.sort === v ? 'on' : ''}" data-food="sort" data-v="${v}" aria-pressed="${ui.sort === v}">${text}</button>`;
    const tools = `<div class="food-tools"><label class="food-search"><input id="food-q" aria-label="Поиск по каталогу" type="search" enterkeyhint="search" autocomplete="off" placeholder="${ui.cat === 'products' ? 'Найти продукт' : ui.cat === 'salads' ? 'Найти салат' : 'Найти блюдо или продукт'}" value="${esc(ui.q || '')}"></label>${ui.cat !== 'products' ? `<div class="chips-row">${chip('name', 'По названию')}${chip('cheap', 'Дешёвые первыми')}</div>` : ''}</div>`;
    const add = ui.cat === 'products' ? '<button class="secondary wide" data-food="new-product">Новый продукт</button>' : '<button class="secondary wide" data-food="new-recipe">' + (ui.cat === 'salads' ? 'Новый салат' : 'Новое блюдо') + '</button>';
    return `${bar}${tools}<div id="food-list">${catalogList()}</div>${add}${more}`;
  }

  // ---------- Окно (шторка) ----------
  const dlg = document.getElementById('food-dialog');
  const sheetEl = document.getElementById('food-sheet');
  function showSheet() {
    const prev = document.activeElement && sheetEl.contains(document.activeElement) ? document.activeElement : null;
    sheetEl.innerHTML = sheet.type === 'product' ? productSheet() : sheet.type === 'recipe' ? recipeSheet() : sheet.type === 'swap' ? swapSheet() : addSheet();
    if (!dlg.open) {
      dlg.showModal();
      // Браузер сам ставит фокус на первое поле: на телефоне тогда сразу выскакивает клавиатура, а в списке замены
      // первый вариант выглядит выбранным. Уводим фокус на невидимую метку: поле выбирается нажатием.
      document.getElementById('food-top')?.focus({ preventScroll: true });
    }
    // Фокус возвращаем туда, где он был (по id или по кнопке окна), чтобы с клавиатуры не терялось место
    if (prev) (prev.id ? document.getElementById(prev.id) : prev.dataset.sheet ? sheetEl.querySelector(`[data-sheet="${prev.dataset.sheet}"]`) : null)?.focus();
  }
  const closeSheet = () => { sheet = null; if (dlg.open) dlg.close(); };
  const errLine = '<p class="error" id="f-error" hidden></p>';
  const showErr = (text) => { const e = document.getElementById('f-error'); e.textContent = text; e.hidden = false; };
  const val = (id, fallback = '') => { const el = document.getElementById(id); return el ? el.value : fallback; };

  // --- Продукт ---
  function openProduct(id, returnTo = null) {
    const p = id ? ui.food.products[id] : null;
    const unitBack = { g: 'g', ml: 'ml', pcs: 'pcs' };
    sheet = { type: 'product', id, returnTo, draft: p
      ? { store: p.store || 'sheriff', name: p.name, kind: p.kind, price: toInput(p.price), pack: p.packSize ? String(p.packSize) : '', unit: unitBack[p.unit] || 'g', waste: p.waste ? String(p.waste) : '', aisle: p.aisle || '' }
      : { store: 'sheriff', name: '', kind: 'pack', price: '', pack: '', unit: 'g', waste: '', aisle: '' } };
    showSheet();
  }
  function readProduct() {
    const d = sheet.draft;
    Object.assign(d, { store: val('f-store', d.store), name: val('f-name', d.name), kind: val('f-kind', d.kind), price: val('f-price', d.price), pack: val('f-pack', d.pack), unit: val('f-unit', d.unit), waste: val('f-waste', d.waste), aisle: val('f-aisle', d.aisle) });
  }
  function productSheet() {
    const d = sheet.draft; const p = sheet.id ? ui.food.products[sheet.id] : null;
    const priceLabel = d.kind === 'weight' ? 'Цена за 1 кг' : d.kind === 'piece' ? 'Цена за штуку' : 'Цена за упаковку';
    const opt = (v, text, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${text}</option>`;
    return `<h2>${sheet.id ? 'Продукт' : 'Новый продукт'}</h2>
      <label class="field">Название<input id="f-name" value="${esc(d.name)}" maxlength="60"></label>
      <label class="field">Магазин<select id="f-store">${opt('sheriff', 'Шериф', d.store)}${opt('market', 'Рынок', d.store)}</select></label>
      <label class="field">Как покупаем<select id="f-kind">${Object.entries(KIND_NAMES).map(([v, t]) => opt(v, t, d.kind)).join('')}</select></label>
      <label class="field">${priceLabel}<input id="f-price" inputmode="decimal" value="${esc(d.price)}" placeholder="например 15,40"></label>
      ${d.kind === 'pack' ? `<div class="row2"><label class="field">Размер упаковки<input id="f-pack" inputmode="decimal" value="${esc(d.pack)}" placeholder="например 1000"></label>
        <label class="field">Единица<select id="f-unit">${['g', 'kg', 'ml', 'l', 'pcs'].map((u) => opt(u, UNIT_NAMES[u], d.unit)).join('')}</select></label></div>` : ''}
      <label class="field">Сколько уходит в отходы, % (необязательно)<input id="f-waste" inputmode="numeric" value="${esc(d.waste)}" placeholder="например 15 для картошки"></label>
      <label class="field">Отдел магазина (необязательно)<input id="f-aisle" list="aisle-list" value="${esc(d.aisle)}"><datalist id="aisle-list">${AISLES.map((a) => `<option value="${a}">`).join('')}</datalist></label>
      ${errLine}
      <div class="row sticky-actions"><button type="button" class="secondary" data-sheet="cancel">Отмена</button><button type="button" data-sheet="save-product">Сохранить</button></div>
      ${sheet.id ? `<button type="button" class="danger" data-sheet="toggle-hide">${p?.hidden ? 'Вернуть в список' : 'Убрать из списка'}</button><p class="muted center">Удалить продукт нельзя: он может быть в рецептах и в списке. Его можно скрыть.</p>` : ''}`;
  }
  async function saveProduct() {
    readProduct();
    const d = sheet.draft;
    const name = d.name.trim();
    if (!name) return showErr('Введите название');
    const price = parseAmount(d.price);
    if (price === null) return showErr('Введите цену больше нуля');
    let packSize = 0; let unit = 'g';
    if (d.kind === 'pack') {
      const n = parseFloat(String(d.pack).replace(',', '.'));
      if (!(n > 0)) return showErr('Укажите размер упаковки');
      const big = d.unit === 'kg' || d.unit === 'l';
      packSize = Math.round(n * (big ? 1000 : 1));
      unit = d.unit === 'kg' ? 'g' : d.unit === 'l' ? 'ml' : d.unit;
    } else if (d.kind === 'piece') { packSize = 1; unit = 'pcs'; }
    const waste = d.waste.trim() === '' ? 0 : Number(d.waste.replace(',', '.'));
    if (!Number.isInteger(waste) || waste < 0 || waste > 99) return showErr('Отходы: целое число от 0 до 99');
    const id = sheet.id || `p-${Date.now().toString(36)}`;
    const existing = ui.food.products[id] || {};
    await store.patchMeta('products', { items: { [id]: { ...existing, name, kind: d.kind, store: d.store === 'market' ? 'market' : 'sheriff', price, packSize, unit, waste, aisle: d.aisle.trim(), hidden: !!existing.hidden } } });
    // Если продукт создавали из рецепта — возвращаемся в рецепт с новым продуктом
    if (sheet.returnTo) {
      const back = sheet.returnTo; back.draft.ingredients.push({ productId: id, amount: '' });
      sheet = { type: 'recipe', id: back.id, draft: back.draft }; ui.food.products[id] = { name, kind: d.kind, store: d.store === 'market' ? 'market' : 'sheriff', price, packSize, unit, waste, aisle: d.aisle.trim(), hidden: false };
      showSheet();
    } else closeSheet();
  }

  // --- Рецепт ---
  function openRecipe(id, newSlot) {
    const r = id ? ui.food.recipes[id] : null;
    sheet = { type: 'recipe', id, draft: r
      ? { name: r.name, slot: r.slot || (r.type === 'day' ? 'breakfast' : 'dinner'), keepDays: String(r.keepDays ?? ''), note: r.note || '', servings: r.servings ? String(r.servings) : '', howto: howtoOf(id, r), ingredients: (r.ingredients || []).map((i) => ({ productId: i.productId, amount: String(i.amount) })) }
      : { name: '', slot: newSlot || 'dinner', keepDays: newSlot ? '1' : '3', note: '', servings: '', howto: '', ingredients: [{ productId: '', amount: '' }] } };
    showSheet();
  }
  function readRecipe() {
    const d = sheet.draft;
    d.name = val('f-name', d.name); d.slot = val('f-slot', d.slot); d.keepDays = val('f-keep', d.keepDays); d.note = val('f-note', d.note); d.howto = val('f-howto', d.howto); d.servings = val('f-serv', d.servings);
    d.ingredients = [...sheetEl.querySelectorAll('.ing')].map((row) => ({ productId: row.querySelector('[data-ing=p]').value, amount: row.querySelector('[data-ing=a]').value }));
  }
  function recipeSheet() {
    const d = sheet.draft; const r = sheet.id ? ui.food.recipes[sheet.id] : null;
    const prods = Object.entries(ui.food.products).map(([id, p]) => ({ id, ...p })).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const rows = d.ingredients.map((ing, i) => {
      const opts = prods.filter((p) => !p.hidden || p.id === ing.productId).map((p) => `<option value="${esc(p.id)}" ${p.id === ing.productId ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
      const unit = UNIT_NAMES[ui.food.products[ing.productId]?.unit] || '';
      return `<div class="ing"><select data-ing="p" aria-label="Продукт">${ing.productId ? '' : '<option value="">— выберите продукт —</option>'}${opts}<option value="__new__">＋ Новый продукт…</option></select>
        <input data-ing="a" inputmode="numeric" value="${esc(ing.amount)}" placeholder="кол-во" aria-label="Количество"><span class="muted unit">${unit}</span>
        <button type="button" class="ghost" data-sheet="del-ing" data-i="${i}" aria-label="Убрать ингредиент">✕</button></div>`;
    }).join('');
    return `<h2>${sheet.id ? 'Рецепт' : 'Новый рецепт'}</h2>
      <label class="field">Название<input id="f-name" value="${esc(d.name)}" maxlength="80"></label>
      <div class="row2"><label class="field">Когда едим<select id="f-slot"><option value="breakfast" ${d.slot === 'breakfast' ? 'selected' : ''}>Завтрак</option><option value="lunch" ${d.slot === 'lunch' ? 'selected' : ''}>Обед</option><option value="salad" ${d.slot === 'salad' ? 'selected' : ''}>Салат</option><option value="dinner" ${d.slot === 'dinner' ? 'selected' : ''}>Ужин</option></select></label>
        <label class="field">Сколько дней хранится<input id="f-keep" inputmode="numeric" value="${esc(d.keepDays)}"></label></div>
      <div class="muted">${d.slot === 'dinner' ? 'Ужин: количества указываются на ВСЮ готовку (суп на несколько дней).' : ({ lunch: 'Обед', salad: 'Салат' }[d.slot] || 'Завтрак') + ': количества на один день, на двоих.'} В граммах, мл или штуках.</div>
      <h3 class="aisle">Ингредиенты</h3>${rows}
      <button type="button" class="secondary wide" data-sheet="add-ing">Добавить продукт</button>
      <details class="howto"${d.howto ? '' : ' open'}><summary>Как готовить</summary><label class="field"><textarea id="f-howto" rows="7" placeholder="1) … 2) … 3) …">${esc(d.howto)}</textarea></label></details>
      <label class="field">Сколько всего порций (можно не указывать)<input id="f-serv" inputmode="numeric" value="${esc(d.servings)}" placeholder="${servingsOf({ type: d.slot === 'dinner' ? 'cook' : 'day', keepDays: Number(d.keepDays) || 1 })}"></label>
      <div class="muted">Сейчас: ${esc(servingsText({ type: d.slot === 'dinner' ? 'cook' : 'day', keepDays: Number(d.keepDays) || 1, servings: Number(d.servings) || 0 }))}.</div>
      <label class="field">Заметка (необязательно)<input id="f-note" value="${esc(d.note)}"></label>
      ${errLine}
      <div class="row sticky-actions"><button type="button" class="secondary" data-sheet="cancel">Отмена</button><button type="button" data-sheet="save-recipe">Сохранить</button></div>
      ${sheet.id ? `<button type="button" class="danger" data-sheet="toggle-hide">${r?.hidden ? 'Вернуть в список' : 'Убрать из списка'}</button>` : ''}`;
  }
  async function saveRecipe() {
    readRecipe();
    const d = sheet.draft;
    const name = d.name.trim();
    if (!name) return showErr('Введите название');
    const ingredients = [];
    for (const ing of d.ingredients) {
      if (!ing.productId) continue; // пустую строку просто пропускаем
      if (!/^\d+$/.test(ing.amount.trim()) || Number(ing.amount) <= 0) return showErr(`«${productName(ing.productId)}»: укажите количество целым числом`);
      ingredients.push({ productId: ing.productId, amount: Number(ing.amount) });
    }
    if (!ingredients.length) return showErr('Добавьте хотя бы один продукт');
    const keepDays = d.keepDays.trim() === '' ? 0 : Number(d.keepDays);
    if (!Number.isInteger(keepDays) || keepDays < 0) return showErr('«Сколько дней хранится» — целое число');
    const id = sheet.id || `r-${Date.now().toString(36)}`;
    const existing = ui.food.recipes[id] || {};
    await store.patchMeta('recipes', { items: { [id]: { ...existing, name, slot: d.slot, type: d.slot === 'dinner' ? 'cook' : 'day', keepDays, note: d.note.trim(), howto: d.howto.trim(), servings: /^\d+$/.test(d.servings.trim()) ? Number(d.servings) : null, ingredients, hidden: !!existing.hidden } } });
    closeSheet();
  }

  // --- Заменить блюдо ---
  function openSwap(slot) {
    const { days, n } = derived();
    sheet = { type: 'swap', slot, n, run: slot === 'dinner' ? dinnerRun(days, n) : null };
    showSheet();
  }
  function swapSheet() {
    const { lines, days } = derived();
    const left = Object.fromEntries(lines.map((l) => [l.key, l.left])); // с учётом всего списка покупок (даже ненакупленного)
    // «Реально в руках»: только купленное (с галочкой) и остатки с прошлого месяца, минус то, что нужно по меню
    const inHand = Object.fromEntries(lines.map((l) => [l.key, (l.checked ? l.bought : 0) + (l.have || 0) - l.need]));
    const currentId = days[String(sheet.n)]?.[sheet.slot];
    const cur = ui.food.recipes[currentId];
    // Хватит ли продуктов: остаток плюс то, что освободится от прежнего блюда, должен покрыть новое
    const check = (r, stock = left) => {
      const missing = [];
      for (const ing of r.ingredients || []) {
        const p = ui.food.products[ing.productId]; const waste = p?.waste || 0;
        const freed = (cur?.ingredients || []).filter((c) => c.productId === ing.productId).reduce((s, c) => s + grossNeed(c.amount, waste), 0);
        if ((stock[ing.productId] ?? 0) + freed < grossNeed(ing.amount, waste)) missing.push(productName(ing.productId));
      }
      return missing;
    };
    const slotOf = (r) => r.slot || (r.type === 'day' ? 'breakfast' : 'dinner');
    const noPrice = (r) => missingOf(r).length > 0;
    const options = Object.entries(ui.food.recipes).map(([id, r]) => ({ id, ...r })).filter((r) => slotOf(r) === sheet.slot && !r.hidden && r.id !== currentId)
      .map((r) => ({ ...r, dayKop: recipeDayKop(r, ui.food.products) }))
      .sort((a, b) => (Number(noPrice(a)) - Number(noPrice(b))) || (a.dayKop - b.dayKop) || a.name.localeCompare(b.name, 'ru')); // сначала дешёвые, блюда без цены в конце
    const rows = options.map((r) => {
      const miss = check(r); const np = missingOf(r);
      const inHandOk = !miss.length && check(r, inHand).length === 0; // всё уже есть дома или куплено
      return `<button type="button" class="pick" data-sheet="pick" data-id="${esc(r.id)}"><span class="pick-head"><b>${esc(r.name)}</b><span class="pick-price">${np.length ? 'нет цены' : '≈ ' + money(r.dayKop) + ' в день'}</span></span><span class="${miss.length ? 'warn-text' : 'ok-text'}">${miss.length ? 'Докупить: ' + esc(miss.join(', ')) : inHandOk ? '✓ Все продукты уже есть' : 'Докупать не нужно: продукты уже есть в списке «Купить» (пока не куплены)'}</span></button>`;
    }).join('');
    const run = sheet.run;
    const span = run && run.to > run.from ? `Замена касается всех ${run.to - run.from + 1} дней этого ужина (с ${run.from} по ${run.to}).` : '';
    return `<h2>Чем заменить ${SLOT_NAMES[sheet.slot].toLowerCase()}?</h2>${span ? `<p class="muted">${span}</p>` : ''}
      <div class="picklist">${rows || '<p class="muted">Других рецептов нет. Добавьте их во вкладке «Мои блюда».</p>'}</div>
      <div class="row sticky-actions"><button type="button" class="secondary" data-sheet="cancel">Отмена</button></div>`;
  }
  async function pickRecipe(id) {
    const from = sheet.run ? sheet.run.from : sheet.n; const to = sheet.run ? sheet.run.to : sheet.n;
    const changes = {};
    for (let k = from; k <= to; k++) changes[String(k)] = { [sheet.slot]: id };
    await menuPatch({ days: changes });
    closeSheet();
  }

  // --- Добавить в список ---
  function openAdd() {
    sheet = { type: 'add', draft: { mode: 'catalog', productId: '', qty: '', name: '', sum: '' } };
    showSheet();
  }
  function readAdd() {
    const d = sheet.draft;
    Object.assign(d, { productId: val('f-prod', d.productId), qty: val('f-qty', d.qty), name: val('f-xname', d.name), sum: val('f-xsum', d.sum) });
  }
  function addSheet() {
    const d = sheet.draft;
    const prods = Object.entries(ui.food.products).map(([id, p]) => ({ id, ...p })).filter((p) => !p.hidden).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const p = ui.food.products[d.productId];
    const qtyLabel = !p ? 'Сколько' : p.kind === 'pack' ? 'Сколько упаковок' : p.kind === 'weight' ? 'Сколько кг' : 'Сколько штук';
    const catalog = `<label class="field">Продукт<select id="f-prod"><option value="">— выберите —</option>${prods.map((x) => `<option value="${esc(x.id)}" ${x.id === d.productId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <label class="field">${qtyLabel}<input id="f-qty" inputmode="decimal" value="${esc(d.qty)}" placeholder="например 2"></label>`;
    const outside = `<label class="field">Название<input id="f-xname" value="${esc(d.name)}" maxlength="60" placeholder="например, лук"></label>
      <label class="field">Сумма<input id="f-xsum" inputmode="decimal" value="${esc(d.sum)}" placeholder="например 25"></label>`;
    return `<h2>Добавить в список</h2>
      <div class="segbar small"><button type="button" class="${d.mode === 'catalog' ? 'on' : ''}" data-sheet="mode" data-v="catalog">Из моих продуктов</button><button type="button" class="${d.mode === 'outside' ? 'on' : ''}" data-sheet="mode" data-v="outside">Своя покупка</button></div>
      ${d.mode === 'catalog' ? catalog : outside}${errLine}
      <div class="row sticky-actions"><button type="button" class="secondary" data-sheet="cancel">Отмена</button><button type="button" data-sheet="save-add">Добавить</button></div>`;
  }
  // Количество из текста: упаковки и штуки — целые, на вес — килограммы (1,5 → 1500 г)
  function parseQty(kind, text) {
    const t = String(text).trim().replace(',', '.');
    if (kind === 'weight') return /^\d+(\.\d+)?$/.test(t) ? Math.round(parseFloat(t) * 1000) : null;
    return /^\d+$/.test(t) ? parseInt(t, 10) : null;
  }
  async function saveAdd() {
    readAdd();
    const d = sheet.draft;
    if (d.mode === 'catalog') {
      const p = ui.food.products[d.productId];
      if (!p) return showErr('Выберите продукт');
      const qty = parseQty(p.kind, d.qty);
      if (qty === null || qty <= 0) return showErr('Введите количество больше нуля');
      await menuPatch({ shopping: { [d.productId]: { qty } } });
    } else {
      const name = d.name.trim();
      if (!name) return showErr('Введите название');
      const planKop = parseAmount(d.sum);
      if (planKop === null) return showErr('Введите сумму больше нуля');
      await menuPatch({ shopping: { [`x-${Date.now().toString(36)}`]: { name, planKop } } });
    }
    closeSheet();
  }

  // ---------- Действия ----------
  // Отметка «куплено»: сразу создаётся запись «Трата» в «продукты». Номер траты привязан к позиции.
  // Поля отметки «куплено»: цена и количество «замораживаются», дальнейшие смены цен их не меняют.
  const boughtFields = (l, amount) => (l.outside ? { checked: true, factKop: amount } : { checked: true, boughtQty: l.qty, boughtKop: l.planKop, factKop: amount });
  async function markBought(l, amount) {
    await menuPatch({ shopping: { [l.key]: boughtFields(l, amount) } });
    await store.addEntry({ id: entryId(l.key), type: 'expense', amount, category: 'продукты', note: l.name, who: who(), date: today() }); // в комментарий сам пишется, что купили
  }
  // Найти трату по номеру. В облаке в памяти лежит только выбранный месяц, поэтому спрашиваем хранилище.
  // Возвращает запись, null (её нет) или undefined (не удалось узнать, например нет связи).
  async function findEntry(id) {
    const known = ctx.entries().find((x) => x.id === id);
    if (known) return known;
    try { return await store.getEntry(id); } catch (e) { return undefined; }
  }
  async function toggleCheck(key) {
    const l = derived().lines.find((x) => x.key === key);
    if (!l) return;
    if (!l.checked) {
      let amount = l.planKop;
      if (l.kind === 'weight') { // весовое: цену знает только чек
        const t = prompt(`Сумма по чеку за «${l.name}»`, toInput(l.planKop));
        if (t === null) return;
        amount = parseAmount(t);
        if (amount === null) { alert('Введите сумму больше нуля'); return; }
      }
      if (!(amount > 0)) { alert('Сначала укажите количество и цену'); return; }
      await markBought(l, amount);
      return;
    }
    // снимаем галочку: расход удаляем, но если его правили отдельно, спрашиваем
    const e = await findEntry(entryId(key));
    let removeExpense = true;
    if (e && e.amount !== l.factKop) removeExpense = confirm('Эту трату правили отдельно. Удалить и её?');
    await menuPatch({ shopping: { [key]: { checked: false, boughtQty: null, boughtKop: null, factKop: null } } });
    if (removeExpense) await store.deleteEntry(entryId(key));
    // «Отменить»: возвращаем отметку, а трату восстанавливаем такой, какой она была (с правками). Если её не удаляли, не трогаем.
    toast('Отметка снята', 'Отменить', async () => {
      await menuPatch({ shopping: { [key]: boughtFields(l, l.factKop) } });
      if (removeExpense) {
        const { id, createdAt, ...was } = e || { type: 'expense', amount: l.factKop, category: 'продукты', note: l.name, who: who(), date: today() };
        await store.addEntry({ id: entryId(key), ...was });
      }
    });
  }
  // Цена по чеку правится отдельным нажатием на цену
  async function editPrice(key) {
    const l = derived().lines.find((x) => x.key === key);
    if (!l || !l.checked) return;
    const t = prompt(`Сколько заплатили по чеку: «${l.name}»`, toInput(l.factKop));
    if (t === null) return;
    const v = parseAmount(t);
    if (v === null) { alert('Введите сумму больше нуля'); return; }
    await menuPatch({ shopping: { [key]: { factKop: v } } });
    const id = entryId(key);
    const e = await findEntry(id);
    if (e === null) await store.addEntry({ id, type: 'expense', amount: v, category: 'продукты', note: l.name, who: who(), date: today() }); // траты правда нет
    else await store.updateEntry(id, { amount: v }); // есть (или не знаем): меняем только сумму, остальное не трогаем
  }
  // Нажатие на название: количество (или сумму для позиции вне каталога)
  async function editQty(key) {
    const l = derived().lines.find((x) => x.key === key);
    if (!l) return;
    if (l.checked) { alert('Купленное не меняем. Чтобы поправить, снимите галочку.'); return; }
    if (l.outside) {
      const t = prompt(`Сумма: «${l.name}» (пусто — убрать из списка)`, toInput(l.planKop));
      if (t === null) return;
      if (t.trim() === '') { await menuPatch({ shopping: { [key]: { removed: true } } }); return; }
      const v = parseAmount(t);
      if (v === null) { alert('Введите сумму больше нуля'); return; }
      await menuPatch({ shopping: { [key]: { planKop: v } } });
      return;
    }
    const unitWord = l.kind === 'pack' ? 'упаковок' : l.kind === 'weight' ? 'кг' : 'штук';
    const shown = l.kind === 'weight' ? trim(l.qty / 1000) : String(l.qty);
    const t = prompt(`Сколько купить: «${l.name}», ${unitWord}? (0 — не покупаем)`, shown);
    if (t === null) return;
    const q = parseQty(l.kind, t);
    if (q === null) { alert('Введите число'); return; }
    await menuPatch({ shopping: { [key]: { qty: q } } });
  }
  async function toggleEaten(slot) {
    const { n } = derived();
    const cur = !!ui.food.menu.eaten?.[String(n)]?.[slot];
    await menuPatch({ eaten: { [String(n)]: { [slot]: !cur } } });
  }
  async function startStarter() {
    if (!confirm('Загрузить готовый набор: каталог, рецепты и меню на 30 дней? День 1 — сегодня. Всё, что у вас уже есть, останется как есть.')) return;
    try {
      // Новый месяц: то, что осталось от прошлых покупок, считаем «уже есть дома» и не покупаем снова
      const newId = menuDocId(today());
      const leftover = ui.loaded && ui.menuId && ui.menuId !== newId && ui.food.menu.startDate ? leftoverStock(derived().lines) : {};
      const isNew = !(await store.getMeta(newId)).startDate;
      const added = await loadStarterSet(store, today());
      if (isNew && Object.keys(leftover).length) await store.patchMeta(newId, { stock: leftover, shopping: Object.fromEntries(Object.keys(leftover).map((k) => [k, { qty: null }])) }); // готовое количество в стартовом списке сбрасываем: считается заново с учётом остатка
      if (!added.products && !added.recipes && !added.days) alert('Всё уже загружено, ничего не добавлено.');
    } catch (e) { alert('Нет связи, не получилось загрузить. Попробуйте ещё раз.'); }
  }

  // Каталог: дописать недостающие продукты (и рецепты) из готового набора. Меню не трогаем, свои цены не меняем.
  async function addNewProducts() {
    if (!confirm('Добавить в каталог новые продукты и рецепты из готового набора? Ваши продукты, цены и меню не изменятся.')) return;
    try { await loadStarterSet(store, today(), { menu: false }); } catch (e) { alert('Нет связи, не получилось добавить. Попробуйте ещё раз.'); }
  }

  // Короткое сообщение внизу с кнопкой (например «Отменить»), пропадает через 5 секунд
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
  // Возвращает true, если нажатие относилось к вкладке «Продукты» (app.js дальше не разбирает).
  async function onClick(ev) {
    const el = ev.target.closest('[data-food]');
    if (!el) return false;
    const a = el.dataset.food; const key = el.dataset.key;
    if (a === 'seg') { ui.seg = el.dataset.v; ctx.refresh(); }
    else if (a === 'cat') { ui.cat = el.dataset.v; ui.q = ''; ctx.refresh(); }
    else if (a === 'month') { ui.showMonth = !ui.showMonth; ctx.refresh(); if (ui.showMonth) setTimeout(() => document.querySelector('.month-row.now')?.scrollIntoView({ block: 'center' }), 50); } // открыли месяц — сразу видно сегодняшний день
    else if (a === 'cheap') await buildCheap();
    else if (a === 'sort') { ui.sort = el.dataset.v; ctx.refresh(); }
    else if (a === 'clear-q') { ui.q = ''; ctx.refresh(); }
    else if (a === 'retry') { await load(); ctx.refresh(); }
    else if (a === 'starter') await startStarter();
    else if (a === 'starter-new') await addNewProducts();
    else if (a === 'fold') { const d = el.closest('details'); setTimeout(() => { ui.open[d.dataset.fold] = d.open; }, 0); return true; }
    else if (a === 'eat') await toggleEaten(el.dataset.slot);
    else if (a === 'swap') openSwap(el.dataset.slot);
    else if (a === 'check') await toggleCheck(key);
    else if (a === 'price') await editPrice(key);
    else if (a === 'qty') await editQty(key);
    else if (a === 'add') openAdd();
    else if (a === 'new-product') openProduct(null);
    else if (a === 'edit-product') openProduct(el.dataset.id);
    else if (a === 'habit') await buildHabit();
    else if (a === 'new-recipe') openRecipe(null, ui.cat === 'salads' ? 'salad' : undefined);
    else if (a === 'edit-recipe') openRecipe(el.dataset.id);
    return true;
  }
  // С клавиатуры: Enter и пробел на «кнопках-строках»
  function onKey(ev) {
    const el = ev.target.closest?.('[data-food][role=button]');
    if (el && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); onClick({ target: el }); }
  }
  // Поиск в каталоге: перерисовываем только список, поле ввода остаётся на месте (клавиатура не закрывается)
  function onInput(ev) {
    if (ev.target.id !== 'food-q') return false;
    ui.q = ev.target.value;
    const box = document.getElementById('food-list'); if (box) box.innerHTML = catalogList();
    return true;
  }
  // «Собрать самое дешёвое меню»: заменяем меню с сегодняшнего дня (или с завтрашнего, если сегодня уже что-то съели)
  async function buildCheap() {
    const { menu, recipes, products } = ui.food; const days = menu.days || {};
    const n = derived().n; const eatenToday = menu.eaten?.[String(n)] || {};
    const from = Math.max(1, (eatenToday.breakfast || eatenToday.dinner) ? n + 1 : n);
    if (from > 30) { alert('Меню почти закончилось, менять уже нечего.'); return; }
    const count = 30 - from + 1;
    const built = buildCheapMenu(recipes, products, { days: count, stock: menu.stock || {} }); // остатки с прошлого месяца считаются бесплатными
    let was = 0; for (let k = from; k <= 30; k++) was += ['breakfast', 'dinner'].reduce((sum, sl) => sum + (recipes[days[String(k)]?.[sl]] ? recipeDayKop(recipes[days[String(k)][sl]], products) : 0), 0);
    was = Math.round(was / count);
    if (!confirm(`Заменить меню с ${from}-го по 30-й день на самое дешёвое?\nБыло ≈ ${money(was).replace(/&nbsp;/g, ' ')} в день, станет ≈ ${money(built.avgDayKop).replace(/&nbsp;/g, ' ')} в день.\nПрошедшие дни и отметки «Съели» не изменятся.`)) return;
    const changes = {};
    for (let k = from; k <= 30; k++) changes[String(k)] = built.days[String(k - from + 1)];
    const shopping = {}; // свои количества под старое меню сбрасываем, список пересчитается сам; отметки о покупках не трогаем
    for (const [key, m] of Object.entries(menu.shopping || {})) if (m.qty != null && !m.checked) shopping[key] = { qty: null };
    await menuPatch({ days: changes, shopping });
    ctx.refresh();
    toast('Меню обновлено, список покупок пересчитан');
  }
  // «Составить такое меню»: бутерброды, суп и «сухое» по очереди, салат. С сегодняшнего дня (или с завтрашнего, если сегодня уже поели).
  async function buildHabit() {
    const { menu, recipes, products } = ui.food; const days = menu.days || {};
    const n = derived().n; const eatenToday = menu.eaten?.[String(n)] || {};
    const from = Math.max(1, (eatenToday.breakfast || eatenToday.lunch || eatenToday.dinner) ? n + 1 : n);
    if (from > 30) { alert('Меню почти закончилось, менять уже нечего.'); return; }
    const count = 30 - from + 1;
    const built = buildHabitMenu(recipes, products, { days: count, stock: menu.stock || {} });
    if (!confirm(`Заменить меню с ${from}-го по 30-й день?\nЗавтрак: бутерброды. Обед и ужин: суп и «сухое» по очереди. К ним салат.\nПримерно ≈ ${money(built.avgDayKop).replace(/&nbsp;/g, ' ')} в день (блюда без цены пока считаются не полностью).`)) return;
    const changes = {};
    for (let k = from; k <= 30; k++) changes[String(k)] = built.days[String(k - from + 1)];
    const shopping = {};
    for (const [key, m] of Object.entries(menu.shopping || {})) if (m.qty != null && !m.checked) shopping[key] = { qty: null };
    await menuPatch({ days: changes, shopping });
    ctx.refresh();
    toast('Меню обновлено, список покупок пересчитан');
  }
  // Кто покупает: помним на этом телефоне
  function onChange(ev) {
    if (ev.target.id === 'food-who') { localStorage.setItem('food-who', ev.target.value); ev.target.blur(); return true; } // blur: пока в списке фокус, экран не обновляется
    return false;
  }

  // Нажатия внутри окна
  dlg.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-sheet]');
    if (!el || !sheet) return;
    const a = el.dataset.sheet;
    if (a === 'cancel') {
      if (sheet.returnTo) { sheet = { type: 'recipe', id: sheet.returnTo.id, draft: sheet.returnTo.draft }; showSheet(); } else closeSheet();
    } else if (a === 'save-product') await saveProduct();
    else if (a === 'save-recipe') await saveRecipe();
    else if (a === 'save-add') await saveAdd();
    else if (a === 'pick') await pickRecipe(el.dataset.id);
    else if (a === 'mode') { readAdd(); sheet.draft.mode = el.dataset.v; showSheet(); }
    else if (a === 'add-ing') { readRecipe(); sheet.draft.ingredients.push({ productId: '', amount: '' }); showSheet(); }
    else if (a === 'del-ing') { readRecipe(); sheet.draft.ingredients.splice(Number(el.dataset.i), 1); showSheet(); }
    else if (a === 'toggle-hide') {
      const isProduct = sheet.type === 'product';
      const item = (isProduct ? ui.food.products : ui.food.recipes)[sheet.id];
      await store.patchMeta(isProduct ? 'products' : 'recipes', { items: { [sheet.id]: { hidden: !item.hidden } } });
      closeSheet();
    }
  });
  dlg.addEventListener('change', (ev) => {
    if (!sheet) return;
    const t = ev.target;
    if (sheet.type === 'product' && t.id === 'f-kind') { readProduct(); showSheet(); } // поля зависят от вида товара
    else if (sheet.type === 'recipe' && t.id === 'f-slot') { readRecipe(); showSheet(); }
    else if (sheet.type === 'recipe' && t.dataset.ing === 'p') {
      readRecipe();
      if (t.value === '__new__') { // новый продукт прямо из рецепта: после сохранения вернёмся сюда
        const back = { id: sheet.id, draft: sheet.draft };
        back.draft.ingredients = back.draft.ingredients.filter((i) => i.productId !== '__new__');
        openProduct(null, back);
      } else showSheet();
    } else if (sheet.type === 'add' && t.id === 'f-prod') { readAdd(); showSheet(); }
  });
  dlg.addEventListener('close', () => { sheet = null; });

  return { render, load, onClick, onKey, onChange, onInput };
}
