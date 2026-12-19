// Тесты данных вкладки «Продукты»: слияние, очередь, стартовый набор, хранилище.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deepMerge, createPendingQueue, starterSet, starterPatch, loadStarterSet, menuDocId } from '../food-data.js';
import { createLocalStore } from '../store.js';
import { menuUsage, packsNeeded, grossNeed, stockLeft } from '../logic.js';

function fakeStorage() {
  const d = {};
  return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); } };
}

// ---------- deepMerge ----------
test('deepMerge: вложенные поля объединяются, остальное заменяется, исходные не меняются', () => {
  const a = { items: { x: { price: 100, name: 'A' } }, n: 1 };
  const b = { items: { x: { price: 200 }, y: { name: 'B' } } };
  const r = deepMerge(a, b);
  assert.deepEqual(r, { items: { x: { price: 200, name: 'A' }, y: { name: 'B' } }, n: 1 });
  assert.equal(a.items.x.price, 100); // исходный не тронут
  assert.deepEqual(deepMerge(undefined, { a: 1 }), { a: 1 });
  assert.deepEqual(deepMerge({ l: [1, 2] }, { l: [3] }), { l: [3] }); // списки заменяются целиком
});

// ---------- очередь ----------
test('очередь: add / list / done, переживает «перезапуск»', () => {
  const st = fakeStorage();
  const q = createPendingQueue(st, 'k');
  const id1 = q.add({ id: 'products', changes: { a: 1 } });
  q.add({ id: 'recipes', changes: { b: 2 } });
  assert.equal(createPendingQueue(st, 'k').list().length, 2); // новый объект видит те же данные
  q.done(id1);
  assert.deepEqual(q.list().map((j) => j.id), ['recipes']);
});
test('очередь: испорченные данные не ломают приложение', () => {
  const st = fakeStorage();
  st.setItem('k', '{не json');
  assert.deepEqual(createPendingQueue(st, 'k').list(), []);
});

// ---------- стартовый набор ----------
test('стартовый набор: 39 продуктов, 32 рецепта, 30 дней; все ссылки существуют', () => {
  const s = starterSet();
  assert.equal(Object.keys(s.products).length, 39);
  assert.equal(Object.keys(s.recipes).length, 8 + 12 + 12);
  assert.equal(Object.keys(s.days).length, 30);
  for (const r of Object.values(s.recipes)) for (const i of r.ingredients) assert.ok(s.products[i.productId], `нет продукта ${i.productId}`);
  for (const [n, d] of Object.entries(s.days)) {
    assert.ok(s.recipes[d.breakfast], `день ${n}: нет завтрака`);
    assert.ok(s.recipes[d.dinner], `день ${n}: нет ужина`);
  }
});
test('стартовый набор: каталог пользователя (цены в копейках)', () => {
  const p = starterSet().products;
  assert.equal(p['p-venger'].price, 2654);
  assert.equal(p['p-venger'].packSize, 328);
  assert.equal(p['p-cheese'].kind, 'weight');
  assert.equal(p['p-cheese'].price, 16000);
  assert.equal(p['p-sausage'].price, 11400);
  assert.equal(p['p-chicken'].price, 6800);
  assert.equal(p['p-egg'].kind, 'piece');
  assert.equal(p['p-egg'].price, 330);
  assert.equal(p['p-potato'].price, 20000);
  assert.equal(p['p-potato'].packSize, 20000);
  assert.equal(p['p-potato'].waste, 15);
  assert.equal(p['p-oats'].price, 1550);
});
test('starterSet возвращает копию: порча копии не портит исходник', () => {
  starterSet().products['p-peas'].price = 1;
  assert.equal(starterSet().products['p-peas'].price, 1540);
});

// ---------- стартовый набор сходится с планом ----------
// Закупка из плана: сколько чего куплено (в г / мл / шт).
const BOUGHT = { 'p-peas': 1000, 'p-barley': 1000, 'p-rice': 1000, 'p-corn': 1000, 'p-oats': 1000, 'p-flour': 1000, 'p-rozhki': 1000,
  'p-potato': 20000, 'p-egg': 50, 'p-milk': 7 * 900, 'p-smetana-bag': 1000, 'p-butter': 400, 'p-chicken': 3000, 'p-sausage': 500,
  'p-cheese': 500, 'p-yantar': 200, 'p-venger': 656, 'p-nevskaya': 234, 'p-caviar': 250, 'p-juice': 950 };
const usage = () => { const s = starterSet(); return menuUsage(s.days, s.recipes); };
const left = (id) => {
  const s = starterSet();
  const need = usage()[id] || 0;
  const gross = grossNeed(need, s.products[id].waste);
  return stockLeft(BOUGHT[id], gross);
};

test('меню: расходы по плану (молоко 4900 мл, яйца 48, картошка 14200 г нетто)', () => {
  const u = usage();
  assert.equal(u['p-milk'], 4900);
  assert.equal(u['p-egg'], 48);
  assert.equal(u['p-potato'], 14200);
});
test('меню: ожидаемые остатки пользователя (перловка 600, кукурузная 400, рожки 400, мука 190, овсянка 100)', () => {
  assert.equal(left('p-barley'), 600);
  assert.equal(left('p-corn'), 400);
  assert.equal(left('p-rozhki'), 400);
  assert.equal(left('p-flour'), 190);
  assert.equal(left('p-oats'), 100);
});
test('меню: «впритык» (яйца 2, горох 0, рис 0, сосиски 0, Невская 7 г) и картошка 3294 г', () => {
  assert.equal(left('p-egg'), 2);
  assert.equal(left('p-peas'), 0);
  assert.equal(left('p-rice'), 0);
  assert.equal(left('p-sausage'), 0);
  assert.equal(left('p-nevskaya'), 7);
  assert.equal(left('p-potato'), 3294); // 20000 − 16706 с отходами 15%
});
test('меню: икра и сок уходят полностью за дни 6–7; курица и сыр сходятся', () => {
  const s = starterSet();
  const u = menuUsage({ 6: s.days['6'], 7: s.days['7'] }, s.recipes);
  assert.equal(u['p-caviar'], 250);
  assert.equal(u['p-juice'], 950);
  assert.equal(left('p-cheese'), 0);
  assert.equal(left('p-chicken'), 100);
  assert.equal(left('p-yantar'), 0);
});
test('меню: ничего не требует больше, чем куплено (кроме отсутствия в закупке)', () => {
  for (const id of Object.keys(usage())) assert.ok(id in BOUGHT, `${id} используется, но не куплен`);
  for (const id of Object.keys(BOUGHT)) assert.ok(left(id) >= 0, `${id}: не хватает`);
});

// ---------- menuUsage ----------
test('menuUsage: «cook» считается один раз на серию подряд идущих дней', () => {
  const recipes = { soup: { type: 'cook', ingredients: [{ productId: 'a', amount: 100 }] }, kasha: { type: 'day', ingredients: [{ productId: 'a', amount: 10 }] } };
  const days = { 1: { dinner: 'soup', breakfast: 'kasha' }, 2: { dinner: 'soup', breakfast: 'kasha' }, 3: { dinner: 'soup' } };
  assert.deepEqual(menuUsage(days, recipes), { a: 120 }); // суп 100 один раз + каша 2 × 10
  // та же готовка после перерыва — новая серия
  const days2 = { 1: { dinner: 'soup' }, 2: { dinner: 'x' }, 3: { dinner: 'soup' } };
  assert.equal(menuUsage(days2, recipes).a, 200);
});
test('menuUsage: пустое меню и день без блюда', () => {
  assert.deepEqual(menuUsage({}, {}), {});
  assert.deepEqual(menuUsage({ 1: {} }, {}), {});
});

// ---------- starterPatch: ничего не затирается ----------
test('starterPatch: на пустом хранилище добавляет всё и ставит дату', () => {
  const p = starterPatch({ products: {}, recipes: {}, menu: {} }, '2026-12-18');
  assert.deepEqual(p.added, { products: 39, recipes: 32, days: 30, shopping: 4 });
  assert.equal(p.menu.startDate, '2026-12-18');
});
test('starterPatch: свои правки и дата начала не затираются', () => {
  const mine = { products: { items: { 'p-peas': { name: 'Мой горох', price: 9999 } } }, recipes: { items: { 'd-plov': { name: 'Мой плов' } } },
    menu: { startDate: '2026-12-01', days: { 1: { breakfast: 'свой' } } } };
  const p = starterPatch(mine, '2026-12-18');
  assert.equal(p.products.items['p-peas'], undefined);
  assert.equal(p.recipes.items['d-plov'], undefined);
  assert.equal(p.menu.days['1'], undefined);
  assert.equal(p.menu.startDate, undefined);
  assert.deepEqual(p.added, { products: 38, recipes: 31, days: 29, shopping: 4 });
});

// ---------- хранилище ----------
test('локальное хранилище: patchMeta / getMeta, данные сохраняются, слияние по полям', async () => {
  const st = fakeStorage();
  const s = createLocalStore(st);
  assert.deepEqual(await s.getMeta('products'), {}); // пусто — не ошибка
  await s.patchMeta('products', { items: { a: { name: 'A', price: 100 } } });
  await s.patchMeta('products', { items: { a: { price: 150 }, b: { name: 'B' } } });
  const s2 = createLocalStore(st); // «перезапуск»
  assert.deepEqual(await s2.getMeta('products'), { items: { a: { name: 'A', price: 150 }, b: { name: 'B' } } });
  // getMeta отдаёт копию
  const m = await s2.getMeta('products'); m.items.a.price = 1;
  assert.equal((await s2.getMeta('products')).items.a.price, 150);
});
test('локальное хранилище: старые данные без раздела meta не ломаются, записи целы', async () => {
  const st = fakeStorage();
  st.setItem('family-budget-v1', JSON.stringify({ entries: [{ id: '1', type: 'expense', amount: 5, date: '2026-12-01' }], settings: {} }));
  const s = createLocalStore(st);
  await s.patchMeta('recipes', { items: { r: { name: 'R' } } });
  assert.equal((await s.listEntries()).length, 1);
  assert.equal((await s.getMeta('recipes')).items.r.name, 'R');
});
test('patchMeta будит подписчиков', async () => {
  const s = createLocalStore(fakeStorage());
  let n = 0; s.subscribe(() => n++);
  await s.patchMeta('products', { items: {} });
  assert.equal(n, 1);
});
test('loadStarterSet: загружает набор, второй запуск ничего не добавляет и не затирает правки', async () => {
  const s = createLocalStore(fakeStorage());
  const added = await loadStarterSet(s, '2026-12-18');
  assert.deepEqual(added, { products: 39, recipes: 32, days: 30, shopping: 4 });
  const id = menuDocId('2026-12-18');
  assert.equal(id, 'menu-2026-12');
  assert.equal((await s.getMeta(id)).startDate, '2026-12-18');
  // пользователь поправил цену и выбросил один день
  await s.patchMeta('products', { items: { 'p-peas': { price: 1700 } } });
  await s.patchMeta(id, { days: { '5': { dinner: 'd-plov' } } });
  const again = await loadStarterSet(s, '2026-12-20');
  assert.deepEqual(again, { products: 0, recipes: 0, days: 0, shopping: 0 });
  assert.equal((await s.getMeta('products')).items['p-peas'].price, 1700);
  assert.equal((await s.getMeta('products')).items['p-peas'].name, 'Горох целый'); // остальные поля на месте
  assert.equal((await s.getMeta(id)).days['5'].dinner, 'd-plov'); // правка меню жива
  assert.equal((await s.getMeta(id)).startDate, '2026-12-18'); // дата не сдвинулась
});

test('рынок: 9 продуктов на вес с ценой за 1 кг и значком market; остальные — без поля store', () => {
  const s = starterSet().products;
  const market = Object.entries(s).filter(([, p]) => p.store === 'market');
  assert.equal(market.length, 9);
  const kop = Object.fromEntries(market.map(([id, p]) => [id, p.price]));
  assert.deepEqual(kop, { 'm-carrot': 130, 'm-eggplant': 6500, 'm-pepper-red': 6500, 'm-onion-red': 1300, 'm-garlic': 850, 'm-radish': 1560, 'm-apple-fuji': 120, 'm-lemon': 2500, 'm-banana': 318 });
  assert.ok(market.every(([, p]) => p.kind === 'weight'));
  assert.ok(Object.entries(s).filter(([id]) => !id.startsWith('m-')).every(([, p]) => p.store === undefined)); // Шериф по умолчанию
});

test('loadStarterSet с menu:false: добавляет продукты и не создаёт меню', async () => {
  const meta = {};
  const st = { getMeta: async (id) => meta[id], patchMeta: async (id, c) => { meta[id] = deepMerge(meta[id] || {}, c); } };
  meta.products = { items: { 'p-peas': { name: 'Горох', price: 1700 } } };
  const added = await loadStarterSet(st, '2026-12-18', { menu: false });
  assert.equal(added.products, 38);
  assert.equal(meta.products.items['p-peas'].price, 1700); // своя цена не тронута
  assert.equal(meta['menu-2026-12'], undefined);
});
