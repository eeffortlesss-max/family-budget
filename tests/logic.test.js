// Тесты для расчётов. Запуск: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, monthKey, monthTotals, categoryStatus, savingsProgress } from '../logic.js';

test('parseAmount: запятая и точка', () => {
  assert.equal(parseAmount('1250,50'), 125050);
  assert.equal(parseAmount('1250.5'), 125050);
});
test('parseAmount: плохой ввод даёт null', () => {
  assert.equal(parseAmount('0'), null);
  assert.equal(parseAmount('-5'), null);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
});
test('monthKey: 31 декабря 23:59 остаётся в декабре', () => {
  assert.equal(monthKey(new Date(2026, 11, 31, 23, 59)), '2026-12');
});
test('monthTotals: пустой месяц', () => {
  assert.deepEqual(monthTotals([], '2026-12'), { income: 0, expense: 0, left: 0 });
});
test('monthTotals: расход больше дохода даёт минус', () => {
  const e = [
    { type: 'income', amount: 1000, date: '2026-12-01' },
    { type: 'expense', amount: 1500, date: '2026-12-02' },
    { type: 'expense', amount: 999, date: '2026-11-30' },
  ];
  assert.deepEqual(monthTotals(e, '2026-12'), { income: 1000, expense: 1500, left: -500 });
});
test('categoryStatus: ok / warn / over', () => {
  const mk = (n) => [{ type: 'expense', amount: n, category: 'еда', date: '2026-12-05' }];
  const st = (n) => categoryStatus(mk(n), '2026-12', { еда: 100 })[0].state;
  assert.equal(st(50), 'ok');
  assert.equal(st(80), 'warn');
  assert.equal(st(101), 'over');
});
test('savingsProgress: ratio не больше 1', () => {
  const e = [{ type: 'saving', amount: 500, date: '2026-12-05' }];
  const r = savingsProgress(e, '2026-12', { monthlyAmount: 100 });
  assert.equal(r.ratio, 1);
  assert.equal(r.onTrack, true);
});

import { sortEntries } from '../logic.js';
test('sortEntries: новые даты сверху, в один день — позднее созданные выше, стабильно', () => {
  const e = [
    { id: 'a', date: '2026-12-05', createdAt: 1 },
    { id: 'b', date: '2026-12-05', createdAt: 3 },
    { id: 'c', date: '2026-12-06', createdAt: 0 },
    { id: 'd', date: '2026-12-05' }, // старая запись без createdAt
  ];
  assert.deepEqual(sortEntries(e).map((x) => x.id), ['c', 'b', 'a', 'd']);
});

test('bigGoalProgress: накопления за всё время и нужная сумма в месяц', async () => {
  const { bigGoalProgress } = await import('../logic.js');
  const entries = [
    { type: 'saving', amount: 100000, date: '2026-10-01' },
    { type: 'saving', amount: 50000, date: '2026-12-01' },
    { type: 'expense', amount: 999, date: '2026-12-02' },
  ];
  const goal = { name: 'Отпуск', target: 600000, date: '2027-05-31' };
  const r = bigGoalProgress(entries, goal, new Date(2026, 11, 18)); // 18 декабря 2026
  assert.equal(r.saved, 150000);
  assert.equal(r.left, 450000);
  assert.equal(r.monthsLeft, 6); // декабрь … май
  assert.equal(r.perMonth, 75000);
  assert.equal(r.ratio, 0.25);
  assert.equal(bigGoalProgress(entries, { target: 0 }).ratio, 0);
});

test('entriesToCsv: заголовок, сортировка по дате, запятая в сумме, кавычки', async () => {
  const { entriesToCsv } = await import('../logic.js');
  const csv = entriesToCsv([
    { type: 'expense', amount: 150050, category: 'дом "А"', who: 'Я', date: '2026-12-05' },
    { type: 'income', amount: 2000000, category: 'Доход', who: 'Я', date: '2026-12-01' },
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'Дата;Тип;Категория;Кто;Сумма');
  assert.equal(lines[1], '"2026-12-01";"Доход";"Доход";"Я";"20000,00"');
  assert.equal(lines[2], '"2026-12-05";"Трата";"дом ""А""";"Я";"1500,50"');
});
