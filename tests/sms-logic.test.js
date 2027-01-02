// Проверки разбора СМС банка (sms-logic.js). Номера карт и имена тут выдуманные.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSms, parseSmsAll } from '../sms-logic.js';

test('покупка: валюта в разных местах сообщения', () => {
  assert.deepEqual(parseSms('Покупка на сумму 12,00 по карте **1234 RUB Баланс 3 340,73 RUB'), { kind: 'expense', amount: 1200, cur: 'RUB', from: '' });
  assert.deepEqual(parseSms('Покупка на сумму 10,60 RUB по карте **1234 Баланс 3 330,13 RUB'), { kind: 'expense', amount: 1060, cur: 'RUB', from: '' });
  assert.deepEqual(parseSms('Покупка по карте **1234 на сумму 23,80 RUB Баланс 2 846,56 RUB'), { kind: 'expense', amount: 2380, cur: 'RUB', from: '' });
});

test('сумма с тысячами и «неразрывные» пробелы; баланс не путается с суммой', () => {
  assert.equal(parseSms('Покупка по карте **1234 на сумму 1 250,50 RUB Баланс 9 999,99 RUB').amount, 125050);
  assert.equal(parseSms('Покупка\u00a0по карте **1234\u00a0на сумму 147,47\u00a0RUB Баланс\u00a02 603,89 RUB').amount, 14747);
  assert.equal(parseSms('Покупка на сумму 165,00 RUB\nпо карте **1234\nБаланс 3 019,48 RUB').amount, 16500);
});

test('наличные — отдельный вид (снятие)', () => {
  assert.deepEqual(parseSms('Наличные по карте **1234 на сумму 318,50 RUB Баланс 4 759,81 RUB'), { kind: 'cash', amount: 31850, cur: 'RUB', from: '' });
});

test('пополнение и перевод — доход, имя отправителя берётся из сообщения', () => {
  assert.deepEqual(parseSms('Перевод на карту *1234 от Иван И. зачислен, 150,00 RUB'), { kind: 'income', amount: 15000, cur: 'RUB', from: 'Иван И.' });
  assert.deepEqual(parseSms('Пополнение счета по карте Клевер ****1234, 100,00 RUB'), { kind: 'income', amount: 10000, cur: 'RUB', from: '' });
  assert.equal(parseSms('Перевод на карту *1234 от Иван И. зачислен, 1 500,00 RUB').amount, 150000);
});

test('непонятное и пустое не угадываем', () => {
  assert.equal(parseSms(''), null);
  assert.equal(parseSms(null), null);
  assert.equal(parseSms('Ваш код подтверждения 123456'), null);
  assert.equal(parseSms('Покупка по карте **1234 Баланс 100,00 RUB'), null); // нет суммы операции
  assert.equal(parseSms('Покупка на сумму 0,00 RUB по карте **1234'), null);
  assert.equal(parseSms('Возврат на сумму 50,00 RUB по карте **1234'), null); // такого СМС мы ещё не видели
});

test('несколько СМС подряд разбираются по очереди', () => {
  const t = 'Покупка на сумму 12,00 по карте **1234 RUB Баланс 3 340,73 RUB Покупка на сумму 10,60 RUB по карте **1234 Баланс 3 330,13 RUB\nПеревод на карту *1234 от Иван И. зачислен, 150,00 RUB\nПополнение счета по карте Клевер ****1234, 150,00 RUB';
  const list = parseSmsAll(t);
  assert.deepEqual(list.map((x) => [x.kind, x.amount]), [['expense', 1200], ['expense', 1060], ['income', 15000], ['income', 15000]]);
});

test('исходящий перевод: «Перевод на сумму …» — это трата-перевод, а не доход', () => {
  assert.deepEqual(parseSms('Перевод на сумму 1,00 RUB по карте **1234 Баланс 2 014,08 RUB'), { kind: 'transfer', amount: 100, cur: 'RUB', from: '' });
  const list = parseSmsAll('Перевод на сумму 1,00 RUB по карте **1234 Баланс 2 014,08 RUB Перевод на карту *1234 от Иван И. зачислен, 1,00 RUB');
  assert.deepEqual(list.map((x) => [x.kind, x.amount]), [['transfer', 100], ['income', 100]]);
});
