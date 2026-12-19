import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseA95 } from '../scripts/update-fuel.mjs';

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
