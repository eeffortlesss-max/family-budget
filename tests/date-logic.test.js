// Проверки расчётов «Вдвоём» (date-logic.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSaturday, listIdeas, sortIdeas, filterIdeas, pickRandom, parsePrice, cleanRating, fitSize, buildIdea, isFree, isCheap, newsFor, otherName, notifyText } from '../date-logic.js';

const idea = (id, extra = {}) => ({ id, title: id, price: null, visited: '', ...extra });

test('ближайшая суббота: из будней, из воскресенья, в саму субботу, через конец года', () => {
  assert.equal(nextSaturday('2026-12-21'), '2026-12-26'); // понедельник
  assert.equal(nextSaturday('2026-12-26'), '2026-12-26'); // уже суббота — сегодня
  assert.equal(nextSaturday('2026-12-27'), '2027-01-02'); // воскресенье -> через неделю, год сменился
  assert.equal(nextSaturday('2026-02-25'), '2026-02-28');
  assert.equal(nextSaturday('2024-02-26'), '2024-03-02'); // високосный год
});

test('случайный выбор не берёт места, где уже были', () => {
  const list = [idea('a', { visited: '2026-01-01' }), idea('b'), idea('c', { visited: '2026-02-02' })];
  for (let k = 0; k < 20; k++) assert.equal(pickRandom(list, [], Math.random).id, 'b');
});

test('случайный выбор: пропускает показанное, равномерно по списку, пусто -> null', () => {
  const list = [idea('a'), idea('b'), idea('c')];
  assert.equal(pickRandom(list, [], () => 0).id, 'a');
  assert.equal(pickRandom(list, [], () => 0.5).id, 'b');
  assert.equal(pickRandom(list, [], () => 0.999999).id, 'c');
  assert.equal(pickRandom(list, [], () => 1).id, 'c'); // даже если «случайность» дала ровно 1
  assert.equal(pickRandom(list, ['a'], () => 0).id, 'b'); // «Другую»: a уже показывали
  assert.equal(pickRandom(list, ['a', 'b', 'c']), null);
  assert.equal(pickRandom([], []), null);
  assert.equal(pickRandom([idea('x', { visited: '2026-01-01' })], []), null); // все были
});

test('фильтры: Все / Хочу / Были / Бесплатно / Дёшево', () => {
  const list = [
    idea('free', { price: 0 }),
    idea('cheap', { price: 3000 }),
    idea('dear', { price: 20000 }),
    idea('unknown', { price: null }),
    idea('beenfree', { price: 0, visited: '2026-03-03' }),
  ];
  const ids = (f, lim) => filterIdeas(list, f, lim).map((i) => i.id);
  assert.deepEqual(ids('all'), ['free', 'cheap', 'dear', 'unknown', 'beenfree']);
  assert.deepEqual(ids('want'), ['free', 'cheap', 'dear', 'unknown']);
  assert.deepEqual(ids('been'), ['beenfree']);
  assert.deepEqual(ids('free'), ['free', 'beenfree']); // цена 0 = бесплатно, а «не знаем» — нет
  assert.deepEqual(ids('cheap', 5000), ['free', 'cheap', 'beenfree']); // бесплатное тоже дёшево, «не знаем» — нет
  assert.deepEqual(ids('cheap', 1000), ['free', 'beenfree']);
  assert.deepEqual(ids('cheap', 20000), ['free', 'cheap', 'dear', 'beenfree']); // граница включена
  assert.equal(isFree({ price: 0 }), true);
  assert.equal(isFree({ price: null }), false);
  assert.equal(isCheap({ price: undefined }, 5000), false);
});

test('список: удалённые и без названия не показываем', () => {
  const doc = { items: { a: { title: 'Парк' }, b: { title: 'Старое', deleted: true }, c: { title: '' }, d: null } };
  assert.deepEqual(listIdeas(doc).map((i) => i.id), ['a']);
  assert.deepEqual(listIdeas({}), []);
  assert.deepEqual(listIdeas(null), []);
});

test('порядок: сначала хочу (с планом выше), потом были (свежие выше)', () => {
  const list = [
    idea('old', { createdAt: 1 }), idea('new', { createdAt: 5 }), idea('plan', { createdAt: 0, planned: '2026-12-26' }),
    idea('been1', { visited: '2026-01-05' }), idea('been2', { visited: '2026-03-05' }),
  ];
  assert.deepEqual(sortIdeas(list).map((i) => i.id), ['plan', 'new', 'old', 'been2', 'been1']);
});

test('цена из поля: пусто, ноль, копейки, мусор', () => {
  assert.equal(parsePrice(''), null);
  assert.equal(parsePrice('   '), null);
  assert.equal(parsePrice('0'), 0);
  assert.equal(parsePrice('150'), 15000);
  assert.equal(parsePrice('1 250,5'), 125050);
  assert.ok(Number.isNaN(parsePrice('abc')));
  assert.ok(Number.isNaN(parsePrice('-5')));
});

test('оценка держится в пределах 0–5', () => {
  assert.equal(cleanRating(4), 4);
  assert.equal(cleanRating(9), 5);
  assert.equal(cleanRating(-3), 0);
  assert.equal(cleanRating('x'), 0);
});

test('размер фото: длинная сторона до 800, мелкие не растягиваем', () => {
  assert.deepEqual(fitSize(4000, 3000), { w: 800, h: 600 });
  assert.deepEqual(fitSize(3000, 4000), { w: 600, h: 800 });
  assert.deepEqual(fitSize(500, 400), { w: 500, h: 400 });
});

test('идея из черновика: название обязательно, цена проверяется', () => {
  assert.ok(buildIdea({ title: '  ' }).error);
  assert.ok(buildIdea({ title: 'Парк', price: 'abc' }).error);
  const r = buildIdea({ title: ' Парк ', where: ' центр ', price: '0', note: 'https://x.y', cat: 'nature' });
  assert.deepEqual(r.idea, { title: 'Парк', where: 'центр', price: 0, note: 'https://x.y', cat: 'nature' });
  assert.equal(buildIdea({ title: 'Кафе', price: '', cat: 'странная' }).idea.price, null);
  assert.equal(buildIdea({ title: 'Кафе', cat: 'странная' }).idea.cat, 'other');
});

test('новости: видно только чужое и только новее последнего просмотра', () => {
  const list = [
    idea('mine', { addedBy: 'Муж', createdAt: 500 }),                                   // моя идея — не новость
    idea('theirs-old', { addedBy: 'Жена', createdAt: 100 }),                            // чужая, но уже смотрели
    idea('theirs-new', { addedBy: 'Жена', createdAt: 900 }),                            // чужая новая идея
    idea('plan', { addedBy: 'Муж', createdAt: 50, planned: '2026-12-26', plannedBy: 'Жена', plannedAt: 950 }), // чужое предложение на субботу
    idea('my-plan', { planned: '2026-12-26', plannedBy: 'Муж', plannedAt: 960 }),       // моё предложение
    idea('been', { visited: '2026-01-01', planned: '2026-01-01', plannedBy: 'Жена', plannedAt: 990 }), // уже были — не новость
  ];
  const n = newsFor(list, 'Муж', 200);
  assert.deepEqual(n.plans.map((i) => i.id), ['plan']);
  assert.deepEqual(n.added.map((i) => i.id), ['theirs-new']);
  assert.equal(n.total, 2);
  assert.equal(newsFor(list, 'Жена', 200).plans.map((i) => i.id).join(), 'my-plan'); // со стороны жены предлагал муж
  assert.equal(newsFor(list, 'Муж', 2000).total, 0); // всё просмотрено
  assert.equal(newsFor([idea('x', { createdAt: 999 })], 'Муж', 0).total, 0); // у идеи нет автора — не новость
});

test('имя второй половинки и текст уведомления (цены в нём нет)', () => {
  assert.equal(otherName(['Муж', 'Жена'], 'Муж'), 'Жена');
  assert.equal(otherName(['Муж', 'Жена'], 'Жена'), 'Муж');
  assert.equal(otherName(['Муж', 'Жена'], 'Кто-то'), 'Муж');
  assert.equal(otherName([], 'Муж'), '');
  const nd = (d) => `дата ${d}`;
  const plan = notifyText('plan', 'Муж', { title: 'Парк', planned: '2026-12-26', price: 99999 }, nd);
  assert.deepEqual(plan, { title: 'Вдвоём: Муж предлагает', message: '«Парк», дата 2026-12-26' });
  assert.ok(!/99999|999/.test(JSON.stringify(plan)));
  assert.equal(notifyText('idea', 'Жена', { title: 'Кино' }, nd).message, '«Кино»');
  assert.match(notifyText('test', 'Муж', {}, nd).title, /проверка/);
});
