import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseA95, parseRates } from '../scripts/update-data.mjs';

test('цена А-95 берётся из рублей Тирасполя: 25 руб 90 коп = 2590', () => {
  const html = readFileSync(new URL('./fixtures/sheriff-prices.html', import.meta.url), 'utf8');
  assert.equal(parseA95(html), 2590); // а не А-95 премиум (26,20) и не доллары (1,58)
});
test('если вёрстка изменилась — ошибка, а не неверная цена', () => {
  assert.throws(() => parseA95('<html>ничего нет</html>'));
  assert.throws(() => parseA95('city-01-view p-inner ru <div class="item f-95"><span class="first">1</span><span class="last">5</span> p-inner en'), /Странная/);
});
test('fuel.json читается и содержит цену в копейках', () => {
  const f = JSON.parse(readFileSync(new URL('../fuel.json', import.meta.url), 'utf8'));
  assert.ok(f.a95 >= 1000 && /^\d{4}-\d\d-\d\d$/.test(f.updated));
});

test('курс банка: USD 16,1000 -> 1610, EUR 17,2479 -> 1725, дата курса', () => {
  const html = readFileSync(new URL('./fixtures/cbpmr-rates.html', import.meta.url), 'utf8');
  assert.deepEqual(parseRates(html), { USD: 1610, EUR: 1725, date: '2026-12-19' });
  assert.throws(() => parseRates('<html></html>'));
});
test('rates.json читается', () => {
  const r = JSON.parse(readFileSync(new URL('../rates.json', import.meta.url), 'utf8'));
  assert.ok(r.USD > 500 && r.EUR > 500);
});
