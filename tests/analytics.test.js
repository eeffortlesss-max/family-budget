import test from 'node:test';
import assert from 'node:assert/strict';
import { lastMonths, seriesFor, categoryTotalsFor, analyzePeriod, insightLines } from '../logic.js';
import { shortMoney, incomeExpenseChart, balanceChart } from '../charts.js';

const e = (type, amount, date, category = 'Еда') => ({ type, amount, date, category });
const data = [
  e('income', 1000000, '2026-07-05'), e('expense', 600000, '2026-07-10'),
  e('income', 1500000, '2026-08-05'), e('expense', 700000, '2026-08-10', 'Дом'),
  e('income', 800000, '2026-09-05'), e('expense', 900000, '2026-09-10'),
  e('income', 1200000, '2026-10-05'), e('expense', 1000000, '2026-10-10'), e('saving', 100000, '2026-10-11'),
];

test('lastMonths переходит через год', () => {
  assert.deepEqual(lastMonths('2026-02', 4), ['2025-11', '2025-12', '2026-01', '2026-02']);
});
test('месяц без записей не считается данными', () => {
  const s = seriesFor(data, ['2026-06', '2026-07'], { Аренда: { amount: 100000 } });
  assert.equal(s[0].hasData, false); assert.equal(s[0].expense, 0);
  assert.equal(s[1].hasData, true);
});
test('анализ периода', () => {
  const months = lastMonths('2026-10', 4);
  const a = analyzePeriod(seriesFor(data, months), categoryTotalsFor(data, months));
  assert.equal(a.active, 4); assert.equal(a.income, 4500000); assert.equal(a.expense, 3200000);
  assert.equal(a.minIncome.month, '2026-09'); assert.equal(a.maxIncome.month, '2026-08');
  assert.equal(a.best.month, '2026-08'); assert.equal(a.worst.month, '2026-09'); assert.equal(a.negMonths, 1);
  assert.ok(a.trend > 0); assert.equal(a.top[0].category, 'Еда');
  const lines = insightLines(a, (k) => String(k / 100), (m) => m);
  assert.ok(lines.length >= 5); assert.ok(lines.some((l) => l.includes('Расходы растут')));
});
test('мало данных — без фраз', () => {
  const a = analyzePeriod(seriesFor(data, ['2026-10']), []);
  assert.deepEqual(insightLines(a, String, String), []);
});
test('подписи и svg', () => {
  assert.equal(shortMoney(1250000), '13 тыс'); assert.equal(shortMoney(-500), '−5'); assert.equal(shortMoney(150000), '1,5 тыс');
  const rows = [{ label: 'июл', income: 1000, expense: 500, left: 500, hasData: true }, { label: 'авг', income: 0, expense: 900, left: -900, hasData: true }];
  for (const svg of [incomeExpenseChart(rows), balanceChart(rows)]) { assert.match(svg, /^<svg/); assert.ok(!svg.includes('NaN')); assert.match(svg, /role="img"/); }
});
