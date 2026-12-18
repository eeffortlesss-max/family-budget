import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStore } from '../store.js';

// Простая замена localStorage для тестов
function fakeStorage() {
  const d = {};
  return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); } };
}
const sample = { type: 'expense', amount: 35000, category: 'еда', who: 'Я', date: '2026-12-05' };

test('добавленная запись возвращается с id', async () => {
  const s = createLocalStore(fakeStorage());
  const e = await s.addEntry(sample);
  assert.ok(e.id);
  assert.equal((await s.listEntries()).length, 1);
});
test('deleteEntry убирает запись', async () => {
  const s = createLocalStore(fakeStorage());
  const e = await s.addEntry(sample);
  await s.deleteEntry(e.id);
  assert.equal((await s.listEntries()).length, 0);
});
test('subscribe вызывается после addEntry, отписка работает', async () => {
  const s = createLocalStore(fakeStorage());
  let n = 0;
  const off = s.subscribe(() => n++);
  await s.addEntry(sample);
  assert.equal(n, 1);
  off();
  await s.addEntry(sample);
  assert.equal(n, 1);
});
test('настройки по умолчанию', async () => {
  const s = createLocalStore(fakeStorage());
  const st = await s.getSettings();
  assert.deepEqual(st.limits, {});
  assert.equal(st.currency, null);
});
test('saveSettings сохраняется', async () => {
  const st = fakeStorage();
  const s = createLocalStore(st);
  await s.saveSettings({ currency: 'MDL', limits: { еда: 100 }, goal: { monthlyAmount: 5000 }, who: ['Я', 'Она'] });
  const s2 = createLocalStore(st);
  assert.equal((await s2.getSettings()).currency, 'MDL');
});

test('updateEntry меняет сумму и категорию, id и дата создания остаются', async () => {
  const s = createLocalStore(fakeStorage());
  const e = await s.addEntry(sample);
  await s.updateEntry(e.id, { amount: 999, category: 'кафе' });
  const [got] = await s.listEntries();
  assert.equal(got.amount, 999);
  assert.equal(got.category, 'кафе');
  assert.equal(got.id, e.id);
  assert.equal(got.createdAt, e.createdAt);
});
