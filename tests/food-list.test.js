// Тесты списка покупок и дней меню.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dayNumber, dinnerRun, buildShoppingList, shoppingTotals, recipeCostKop, recipeDayKop, buildCheapMenu } from '../logic.js';
import { starterSet } from '../food-data.js';

const set = () => starterSet();
const list = (shopping = set().shopping, s = set()) => buildShoppingList(s.days, s.recipes, s.products, shopping);
const line = (lines, key) => lines.find((l) => l.key === key);

test('dayNumber: первый день, середина, 30-й, 31-й и до начала', () => {
  assert.equal(dayNumber('2026-12-18', '2026-12-18'), 1);
  assert.equal(dayNumber('2026-12-18', '2026-12-31'), 14);
  assert.equal(dayNumber('2026-12-18', '2027-01-16'), 30);
  assert.equal(dayNumber('2026-12-18', '2027-01-17'), 31);
  assert.equal(dayNumber('2026-12-18', '2026-12-17'), 0);
  assert.equal(dayNumber('2026-03-01', '2026-03-29'), 29); // без путаницы из-за перевода часов
});

test('dinnerRun: серия ужинов вокруг дня', () => {
  const { days } = set();
  assert.deepEqual(dinnerRun(days, 3), { id: 'd-peasoup', from: 1, to: 4 });
  assert.deepEqual(dinnerRun(days, 9), { id: 'd-plov', from: 9, to: 11 });
  assert.equal(dinnerRun({}, 1), null);
});

test('список покупок из стартового набора = 1198,37 р (119837 коп), 20 позиций', () => {
  const lines = list();
  assert.equal(lines.length, 20);
  const t = shoppingTotals(lines);
  assert.equal(t.plan, 119837);
  assert.equal(t.fact, 119837);
  assert.equal(t.diff, 0);
  assert.equal(t.count, 20);
  assert.equal(t.done, 0);
  assert.equal(t.perDay, 3995); // около 39,95 р в день
});

test('количества: ручные правки пользователя и расчёт программы', () => {
  const lines = list();
  assert.equal(line(lines, 'p-milk').qty, 7); // ручное
  assert.equal(line(lines, 'p-milk').auto, 6); // программа посоветовала бы 6
  assert.equal(line(lines, 'p-egg').qty, 50);
  assert.equal(line(lines, 'p-chicken').qty, 3000);
  assert.equal(line(lines, 'p-venger').qty, 2); // 500 г нужно, пачка 328 г
  assert.equal(line(lines, 'p-potato').qty, 1);
  assert.equal(line(lines, 'p-potato').need, 16706); // с отходами 15%
});

test('остатки в списке сходятся с планом', () => {
  const lines = list();
  assert.equal(line(lines, 'p-milk').left, 1400);
  assert.equal(line(lines, 'p-potato').left, 3294);
  assert.equal(line(lines, 'p-barley').left, 600);
  assert.equal(line(lines, 'p-egg').left, 2);
  assert.equal(line(lines, 'p-egg').state, 'tight');
  assert.equal(line(lines, 'p-sausage').state, 'tight'); // нулевой остаток
  assert.equal(line(lines, 'p-nevskaya').left, 7);
  assert.ok(lines.every((l) => l.state !== 'short'), 'ничего не должно «не хватать»');
});

test('если купить меньше нужного, строка помечается «не хватает»', () => {
  const lines = list({ 'p-milk': { qty: 5 } });
  assert.equal(line(lines, 'p-milk').state, 'short');
  assert.equal(line(lines, 'p-milk').left, 5 * 900 - 4900);
});

test('купленное «замораживается»: смена цены каталога его не пересчитывает', () => {
  const s = set();
  const shopping = { ...s.shopping, 'p-peas': { checked: true, boughtQty: 1, boughtKop: 1540, factKop: 1600 } };
  s.products['p-peas'].price = 2000; // цена выросла после покупки
  s.products['p-rice'].price = 3000; // и у непокупленного
  const lines = buildShoppingList(s.days, s.recipes, s.products, shopping);
  const peas = line(lines, 'p-peas');
  assert.equal(peas.planKop, 1540); // план остался прежним
  assert.equal(peas.factKop, 1600); // по чеку
  assert.equal(peas.priceChanged, true); // покажем «Изменилось после покупки»
  assert.equal(line(lines, 'p-rice').planKop, 3000); // непокупленное пересчиталось
  const t = shoppingTotals(lines);
  assert.equal(t.done, 1);
  assert.equal(t.fact - t.plan, 60); // разница только из-за чека гороха (+0,60 р)
});

test('покупка по чеку дороже плана даёт разницу «факт − план»', () => {
  const s = set();
  // план 119837, факт 121000 → +1163 (как пример 13 из плана)
  const shopping = { ...s.shopping, 'p-sausage': { checked: true, boughtQty: 500, boughtKop: 5700, factKop: 5700 + 1163 } };
  const t = shoppingTotals(buildShoppingList(s.days, s.recipes, s.products, shopping));
  assert.equal(t.plan, 119837);
  assert.equal(t.fact, 121000);
  assert.equal(t.diff, 1163);
});

test('позиция вне каталога: в итоге и в расходе в день «с ней» и «без неё»', () => {
  const s = set();
  const shopping = { ...s.shopping, 'x-1': { name: 'Подсолнечное масло', planKop: 10000 } };
  const lines = buildShoppingList(s.days, s.recipes, s.products, shopping);
  const x = line(lines, 'x-1');
  assert.equal(x.outside, true);
  assert.equal(x.planKop, 10000);
  const t = shoppingTotals(lines);
  assert.equal(t.plan, 129837);
  assert.equal(t.perDay, 4328); // 129837 / 30
  assert.equal(t.perDayCatalog, 3995); // только каталог
  // удалённая (removed) в списке не появляется
  shopping['x-1'].removed = true;
  assert.equal(buildShoppingList(s.days, s.recipes, s.products, shopping).length, 20);
});

test('продукт из каталога, добавленный вручную, попадает в список; qty 0 не считается', () => {
  const s = set();
  const shopping = { ...s.shopping, 'p-buckwheat': { qty: 2 }, 'p-peas': { qty: 0 } };
  const lines = buildShoppingList(s.days, s.recipes, s.products, shopping);
  assert.equal(line(lines, 'p-buckwheat').planKop, 4200); // 2 × 21 р
  const peas = line(lines, 'p-peas');
  assert.equal(peas.qty, 0);
  assert.equal(peas.planKop, 0);
  assert.equal(peas.state, 'short'); // меню горох требует, а мы не покупаем
  const t = shoppingTotals(lines);
  assert.equal(t.count, 20); // +гречка −горох (горох с нулём не считается)
  assert.equal(t.plan, 119837 + 4200 - 1540);
});

test('кефир без размера упаковки: помечен, ломаться не должен', () => {
  const s = set();
  const lines = buildShoppingList(s.days, s.recipes, s.products, { 'p-kefir25': { qty: 1 } });
  const k = line(lines, 'p-kefir25');
  assert.equal(k.noPack, true);
  assert.equal(k.planKop, 940);
  assert.ok(Number.isFinite(k.left));
});

test('«Изменилось после покупки» и когда меню требует другого количества', () => {
  const s = set();
  // рис куплен 1 упаковкой (как требовало меню), потом плов заменили на другое блюдо: риса нужно меньше
  const shopping = { ...s.shopping, 'p-rice': { checked: true, boughtQty: 1, boughtKop: 2350, factKop: 2350 } };
  const same = buildShoppingList(s.days, s.recipes, s.products, shopping);
  assert.equal(line(same, 'p-rice').priceChanged, false);
  for (const k of ['9', '10', '11']) s.days[k].dinner = 'd-roast'; // плов (600 г риса) заменили жарким без риса
  const changed = buildShoppingList(s.days, s.recipes, s.products, shopping);
  assert.equal(line(changed, 'p-rice').auto, 1); // завтраки: ещё нужно 400 г → всё равно 1 упаковка, не изменилось
  // меняем сильнее: убираем и рисовую кашу
  for (const k of ['16', '17', '27', '28']) s.days[k].breakfast = 'b-oatmeal';
  const changed2 = buildShoppingList(s.days, s.recipes, s.products, shopping);
  assert.equal(line(changed2, 'p-rice').auto, 0); // риса не нужно вовсе
  assert.equal(line(changed2, 'p-rice').priceChanged, true); // покажем пометку, купленное не меняем
  assert.equal(line(changed2, 'p-rice').qty, 1);
  assert.equal(line(changed2, 'p-rice').planKop, 2350);
});

// ---------- цена рецепта ----------
test('recipeCostKop: считает по доле упаковки, штукам и весу, с отходами', () => {
  const products = {
    a: { kind: 'pack', price: 1000, packSize: 500, waste: 0 },   // 10 коп за грамм ... 1000/500 = 2 коп/г
    b: { kind: 'piece', price: 300, packSize: 1, waste: 0 },
    c: { kind: 'weight', price: 6800, packSize: 0, waste: 0 },   // 68,00 за кг
    d: { kind: 'pack', price: 2000, packSize: 20000, waste: 15 }, // картошка с отходами
    e: { kind: 'pack', price: 900, packSize: 0, waste: 0 },       // нет размера упаковки — пропускаем
  };
  const r = { type: 'day', keepDays: 1, ingredients: [{ productId: 'a', amount: 250 }, { productId: 'b', amount: 2 }, { productId: 'c', amount: 500 }, { productId: 'e', amount: 100 }, { productId: 'нет', amount: 1 }] };
  assert.equal(recipeCostKop(r, products), 500 + 600 + 3400);
  assert.equal(recipeCostKop({ ingredients: [{ productId: 'd', amount: 1700 }] }, products), 200); // 1700 г нетто → 2000 г с отходами → 2000/20000*2000
});
test('recipeDayKop: ужин на несколько дней делится на дни хранения, завтрак — нет', () => {
  const products = { c: { kind: 'weight', price: 10000, packSize: 0, waste: 0 } };
  const ing = [{ productId: 'c', amount: 600 }];
  assert.equal(recipeDayKop({ type: 'cook', keepDays: 3, ingredients: ing }, products), 2000);
  assert.equal(recipeDayKop({ type: 'day', keepDays: 1, ingredients: ing }, products), 6000);
});
test('стартовые рецепты: у каждого есть цена и все продукты из каталога использованы (кроме кефира без упаковки)', () => {
  const s = starterSet(); const used = new Set();
  for (const r of Object.values(s.recipes)) { assert.ok(recipeCostKop(r, s.products) > 0); r.ingredients.forEach((i) => used.add(i.productId)); }
  const unused = Object.keys(s.products).filter((id) => !used.has(id));
  assert.deepEqual(unused, ['p-kefir25']);
});

// ---------- самое дешёвое меню ----------
test('buildCheapMenu: 30 дней, завтрак и ужин каждый день, без праздничных блюд и дешевле стартового меню', () => {
  const s = starterSet();
  const m = buildCheapMenu(s.recipes, s.products);
  assert.equal(Object.keys(m.days).length, 30);
  for (const [n, d] of Object.entries(m.days)) {
    assert.ok(s.recipes[d.breakfast], `день ${n}: нет завтрака`);
    assert.ok(s.recipes[d.dinner], `день ${n}: нет ужина`);
    assert.ok(!s.recipes[d.breakfast].treat, 'праздничное блюдо не берём');
  }
  const base = Object.values(s.days).reduce((sum, d) => sum + recipeDayKop(s.recipes[d.breakfast], s.products) + recipeDayKop(s.recipes[d.dinner], s.products), 0) / 30;
  assert.ok(m.avgDayKop < base, `дешёвое меню (${m.avgDayKop}) должно быть дешевле стартового (${Math.round(base)})`);
});
test('buildCheapMenu: завтрак не повторяется подряд, ужин варится на несколько дней, одна основа подряд не идёт', () => {
  const s = starterSet();
  const m = buildCheapMenu(s.recipes, s.products);
  for (let n = 2; n <= 30; n++) assert.notEqual(m.days[n].breakfast, m.days[n - 1].breakfast);
  const runs = []; let cur = null;
  for (let n = 1; n <= 30; n++) { const id = m.days[n].dinner; if (cur && cur.id === id) cur.len++; else { cur = { id, len: 1 }; runs.push(cur); } }
  assert.ok(runs.slice(0, -1).every((r) => r.len >= 2 && r.len <= 4), 'ужин варится на 2–4 дня');
  assert.equal(new Set(runs.map((r) => r.id)).size, runs.length, 'ужины в одном месяце не повторяются');
});
test('buildCheapMenu: пустые рецепты не ломают сборку, результат всегда один и тот же', () => {
  assert.deepEqual(buildCheapMenu({}, {}).days['1'], {});
  const s = starterSet();
  assert.deepEqual(buildCheapMenu(s.recipes, s.products), buildCheapMenu(s.recipes, s.products));
});

test('остатки прошлого месяца вычитаются из покупок и показываются как «есть дома»', async () => {
  const { buildShoppingList, leftoverStock } = await import('../logic.js');
  const products = { 'p-rice': { name: 'Рис', kind: 'pack', unit: 'g', packSize: 800, price: 500, store: 'sheriff', aisle: 'крупы' } };
  const recipes = { r: { id: 'r', type: 'day', ingredients: [{ productId: 'p-rice', amount: 1000 }] } };
  const days = { 1: { dinner: 'r' } };
  const before = buildShoppingList(days, recipes, products, { 'p-rice': { checked: true, boughtQty: 2, boughtKop: 1000, factKop: 1000 } });
  assert.equal(before[0].left, 600);
  assert.deepEqual(leftoverStock(before), { 'p-rice': 600 }); // 2 × 800 − 1000 = 600
  const next = buildShoppingList(days, recipes, products, {}, { 'p-rice': 600 });
  assert.equal(next[0].have, 600);
  assert.equal(next[0].qty, 1); // нужно 1000, дома 600 → докупить 400 → 1 пачка
  assert.equal(next[0].left, 600 + 800 - 1000);
});

test('рецепты без цены: список «чего нет», в дешёвое меню не попадают; остатки удешевляют блюдо', async () => {
  const { recipeMissing, recipeCostKop, buildCheapMenu } = await import('../logic.js');
  const products = {
    'p-a': { name: 'А', kind: 'weight', price: 1000, packSize: 0, unit: 'g', aisle: 'мясное' },
    'n-b': { name: 'Б', kind: 'weight', price: 0, packSize: 0, unit: 'g', aisle: 'овощи' },
  };
  const ok = { slot: 'dinner', type: 'cook', keepDays: 3, ingredients: [{ productId: 'p-a', amount: 1000 }] };
  const bad = { slot: 'dinner', type: 'cook', keepDays: 3, ingredients: [{ productId: 'p-a', amount: 100 }, { productId: 'n-b', amount: 300 }] };
  assert.deepEqual(recipeMissing(bad, products), ['Б']);
  assert.deepEqual(recipeMissing(ok, products), []);
  assert.equal(recipeCostKop(ok, products), 1000);
  assert.equal(recipeCostKop(ok, products, { 'p-a': 400 }), 600); // 400 г уже дома
  const m = buildCheapMenu({ ok, bad }, products, { days: 3 });
  assert.ok(Object.values(m.days).every((d) => d.dinner === 'ok'), 'блюдо без цены не берётся');
});

test('меню «как привыкли»: бутерброды, суп и «сухое» по очереди, салат каждый день', async () => {
  const { buildHabitMenu, dishKind } = await import('../logic.js');
  const set = starterSet();
  const m = buildHabitMenu(set.recipes, set.products, { days: 30 });
  assert.equal(Object.keys(m.days).length, 30);
  for (const [n, d] of Object.entries(m.days)) {
    assert.ok(d.breakfast.startsWith('b-sw-'), `день ${n}: завтрак — бутерброды`);
    assert.ok(d.lunch && d.dinner && d.salad, `день ${n}: есть обед, ужин и салат`);
    assert.notEqual(dishKind(set.recipes[d.lunch]), dishKind(set.recipes[d.dinner]), `день ${n}: суп и «сухое» по очереди`);
  }
  assert.ok(Object.values(m.days).some((d) => d.breakfast === 'b-sw-caviar'), 'икра тоже бывает');
});

test('порции: день — 2 (по одной на человека), готовка на 3 дня — 6, своё число важнее', async () => {
  const { servingsOf, servingsText } = await import('../logic.js');
  assert.equal(servingsOf({ type: 'day' }), 2);
  assert.equal(servingsOf({ type: 'cook', keepDays: 3 }), 6);
  assert.equal(servingsOf({ type: 'cook', keepDays: 3, servings: 8 }), 8);
  assert.equal(servingsText({ type: 'cook', keepDays: 3 }), '6 порций — по 3 на человека (на двоих)');
  assert.equal(servingsText({ type: 'day' }), '2 порции — по 1 на человека (на двоих)');
});
