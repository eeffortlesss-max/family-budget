// Тесты расчётов вкладки «Продукты». Запуск: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  weightLineKop, packsNeeded, grossNeed, stockLeft, stockState,
  lineKop, planTotal, factTotal, planDiff, perDayKop,
} from '../logic.js';

// 1–5: цена весового товара
test('1 сосиски 114 р/кг, 500 г → 57 р', () => assert.equal(weightLineKop(11400, 500), 5700));
test('2 грудка 68 р/кг, 3125 г → 212,50 р', () => assert.equal(weightLineKop(6800, 3125), 21250));
test('3 6,85 р/кг, 10 г → 0,69 р', () => assert.equal(weightLineKop(6850, 10), 69));
test('4 11400 коп/кг, 346 г → 3944', () => assert.equal(weightLineKop(11400, 346), 3944));
test('5 сыр 160 р/кг, 482 г → 77,12 р', () => assert.equal(weightLineKop(16000, 482), 7712));

// 6: горох
test('6 горох: нужно 1250 г, пачка 1000 г, 15,40 р → 2 пачки, 30,80 р, остаток 750 г', () => {
  const packs = packsNeeded(1250, 1000);
  assert.equal(packs, 2);
  assert.equal(lineKop({ kind: 'pack', price: 1540, qty: packs }), 3080);
  assert.equal(stockLeft(packs * 1000, 1250), 750);
});

// 7: границы округления пачек
test('7 пачек: 1000 → 1, 1001 → 2, 0 → 0', () => {
  assert.equal(packsNeeded(1000, 1000), 1);
  assert.equal(packsNeeded(1001, 1000), 2);
  assert.equal(packsNeeded(0, 1000), 0);
});

// 8: молоко
test('8 молоко: 4900 мл, пачка 900 → 6 пачек (остаток 500); куплено 7 → остаток 1400', () => {
  assert.equal(packsNeeded(4900, 900), 6);
  assert.equal(stockLeft(6 * 900, 4900), 500);
  assert.equal(stockLeft(7 * 900, 4900), 1400);
});

// 9: весь список покупок
const LIST = [
  { kind: 'pack', price: 1540, qty: 1 }, // горох
  { kind: 'pack', price: 1040, qty: 1 }, // перловка
  { kind: 'pack', price: 2350, qty: 1 }, // рис
  { kind: 'pack', price: 1500, qty: 1 }, // кукурузная
  { kind: 'pack', price: 1550, qty: 1 }, // овсяная (15,50)
  { kind: 'pack', price: 2000, qty: 1 }, // мука
  { kind: 'pack', price: 1850, qty: 1 }, // рожки
  { kind: 'pack', price: 20000, qty: 1 }, // картошка, мешок 20 кг
  { kind: 'piece', price: 330, qty: 50 }, // яйца
  { kind: 'pack', price: 1900, qty: 7 }, // молоко
  { kind: 'pack', price: 1800, qty: 2 }, // сметана пакет
  { kind: 'pack', price: 3100, qty: 2 }, // масло сливочное
  { kind: 'weight', price: 6800, qty: 3000 }, // грудка 3 кг
  { kind: 'weight', price: 11400, qty: 500 }, // сосиски 0,5 кг
  { kind: 'weight', price: 16000, qty: 500 }, // сыр Росс. 0,5 кг
  { kind: 'pack', price: 1900, qty: 1 }, // сыр Янтарь
  { kind: 'pack', price: 2654, qty: 2 }, // Венгерская
  { kind: 'pack', price: 3159, qty: 1 }, // Невская
  { kind: 'pack', price: 2360, qty: 1 }, // икра
  { kind: 'pack', price: 1580, qty: 1 }, // сок
];
const total = (list) => list.reduce((s, i) => s + lineKop(i), 0);
test('9 весь список: 1198,37 р (овсяная 19,50 → 1202,37 р)', () => {
  assert.equal(total(LIST), 119837);
  const dear = LIST.map((i, n) => (n === 4 ? { ...i, price: 1950 } : i));
  assert.equal(total(dear), 120237);
});

// 10: картошка с отходами
test('10 картошка: 14200 г нетто, отходы 15%, мешок 20 кг → брутто 16706, остаток 3294', () => {
  const gross = grossNeed(14200, 15);
  assert.equal(gross, 16706);
  assert.equal(stockLeft(20000, gross), 3294);
});

// 11: яйца
test('11 яйца: 48 шт по 3,30, куплено 50 → план 158,40, куплено 165, остаток 2', () => {
  assert.equal(lineKop({ kind: 'piece', price: 330, qty: 48 }), 15840);
  assert.equal(lineKop({ kind: 'piece', price: 330, qty: 50 }), 16500);
  assert.equal(stockLeft(50, 48), 2);
});

// 12: расход в день
test('12 расход в день за 30 дней', () => {
  assert.equal(perDayKop(119837, 30), 3995);
  assert.equal(perDayKop(127837, 30), 4261);
  assert.equal(perDayKop(131837, 30), 4395);
});

// 13: разница факт − план
test('13 план 119837, факт 121000 → +1163', () => {
  // одна позиция с ценой по чеку, остальные по плану
  const lines = [{ planKop: 100000 }, { planKop: 19837, factKop: 21000 }];
  assert.equal(planTotal(lines), 119837);
  assert.equal(factTotal(lines), 121000);
  assert.equal(planDiff(lines), 1163);
});

// 14: остаток прошлого месяца
test('14 остаток перловки 600 г, нужно 400 г → 0 пачек, остаток 200 г', () => {
  assert.equal(packsNeeded(400, 1000, 600), 0);
  assert.equal(stockLeft(0, 400, 600), 200);
});

// 15: Венгерская
test('15 Венгерская 2 × 26,54 → 53,08 р', () => {
  assert.equal(lineKop({ kind: 'pack', price: 2654, qty: 2 }), 5308);
});

// Дополнительно: цвета остатка
test('остаток: не хватает / впритык / нормально', () => {
  assert.equal(stockState(-1, 1000), 'short');
  assert.equal(stockState(0, 500), 'tight'); // сосиски, нулевой остаток
  assert.equal(stockState(2, 50), 'tight'); // яйца: 2 из 50 = 4%
  assert.equal(stockState(7, 234), 'tight'); // Невская 7 г
  assert.equal(stockState(400, 1000), 'ok');
});
