import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, mandatoryDue, monthTotals, categoryStatus, newLimitAlerts, toPrb, fromPrb } from '../logic.js';

const e = (type, amount, category, date) => ({ id: Math.random().toString(), type, amount, category, date, who: 'Я' });

test('категории: только нужные, обязательные первыми, рассрочка 399,84', () => {
  assert.deepEqual(DEFAULT_SETTINGS.categories, ['аренда квартиры', 'оплата учебы', 'оплата связи', 'коммуналка', 'мия (кошка)', 'рассрочка микроволновка', 'продукты', 'транспорт', 'здоровье', 'одежда', 'развлечения', 'другое']);
  assert.deepEqual(DEFAULT_SETTINGS.mandatory['рассрочка микроволновка'], { amount: 39984, from: '2026-11', to: '2027-04' });
  assert.equal(DEFAULT_SETTINGS.rates.USD, 1635);
});

test('рассрочка действует с 2026-11 по 2027-04 (6 платежей), остальные без суммы не списываются', () => {
  const m = DEFAULT_SETTINGS.mandatory;
  const months = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'];
  const paying = months.filter((mo) => mandatoryDue(m, mo)['рассрочка микроволновка']);
  assert.deepEqual(paying, ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04']);
  assert.deepEqual(Object.keys(mandatoryDue(m, '2026-12')), ['рассрочка микроволновка']); // у аренды и др. сумма 0
});

test('обязательные вычитаются автоматически и не удваиваются, если оплату уже записали', () => {
  const mand = { аренда: { amount: 300000 }, связь: { amount: 12000 } };
  const entries = [e('income', 1000000, 'Доход', '2026-12-05'), e('expense', 50000, 'продукты', '2026-12-06')];
  assert.deepEqual(monthTotals(entries, '2026-12', mand), { income: 1000000, expense: 50000 + 300000 + 12000, left: 1000000 - 362000 });
  // аренду уже записали ровно: вычитается один раз
  const paid = [...entries, e('expense', 300000, 'аренда', '2026-12-07')];
  assert.equal(monthTotals(paid, '2026-12', mand).expense, 50000 + 300000 + 12000);
  // записали больше заложенного: считаем записанное
  const more = [...entries, e('expense', 310000, 'аренда', '2026-12-07')];
  assert.equal(monthTotals(more, '2026-12', mand).expense, 50000 + 310000 + 12000);
  // без обязательных всё как раньше
  assert.equal(monthTotals(entries, '2026-12').expense, 50000);
});

test('categoryStatus: лимит обязательной = заложенная сумма; «почти лимит» только у обычных', () => {
  const mand = { аренда: { amount: 300000 } };
  const st = categoryStatus([e('expense', 290000, 'аренда', '2026-12-01'), e('expense', 85, 'продукты', '2026-12-01')], '2026-12', { продукты: 100 }, mand);
  const rent = st.find((x) => x.category === 'аренда'); const food = st.find((x) => x.category === 'продукты');
  assert.equal(rent.mandatory, true); assert.equal(rent.limit, 300000); assert.equal(rent.state, 'ok');
  assert.equal(food.state, 'warn');
  const over = categoryStatus([e('expense', 310000, 'аренда', '2026-12-01')], '2026-12', {}, mand).find((x) => x.category === 'аренда');
  assert.equal(over.state, 'over');
});

test('newLimitAlerts: предупреждаем только когда состояние ухудшилось', () => {
  const before = categoryStatus([e('expense', 70, 'продукты', '2026-12-01')], '2026-12', { продукты: 100 });
  const warn = categoryStatus([e('expense', 70, 'продукты', '2026-12-01'), e('expense', 15, 'продукты', '2026-12-02')], '2026-12', { продукты: 100 });
  assert.deepEqual(newLimitAlerts(before, warn).map((a) => a.state), ['warn']);
  const warn2 = categoryStatus([e('expense', 90, 'продукты', '2026-12-01'), e('expense', 2, 'продукты', '2026-12-02')], '2026-12', { продукты: 100 });
  assert.deepEqual(newLimitAlerts(warn, warn2), []); // уже было warn, осталось warn
  const over = categoryStatus([e('expense', 120, 'продукты', '2026-12-01')], '2026-12', { продукты: 100 });
  assert.deepEqual(newLimitAlerts(warn, over).map((a) => a.state), ['over']);
});

test('курс: 6 $ по 16,35 = 98,10; обратно; без курса 0', () => {
  assert.equal(toPrb(600, 1635), 9810);
  assert.equal(toPrb(1, 1635), 16); // 1 цент = 0,1635 коп -> 0 коп? округление: 1*1635/100 = 16,35 -> 16
  assert.equal(fromPrb(9810, 1635), 600);
  assert.equal(fromPrb(9810, 0), 0);
});
