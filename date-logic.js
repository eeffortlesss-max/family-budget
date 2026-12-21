// date-logic.js — «Вдвоём»: чистые расчёты (без экрана и без хранилища).
// Деньги — целые копейки, даты — строки «ГГГГ-ММ-ДД».
// Экран лежит в date-ui.js, а здесь только то, что легко проверить тестами.

// Категории мест: [ключ, название]
export const DATE_CATS = [['food', 'Еда'], ['nature', 'Природа'], ['cinema', 'Кино'], ['home', 'Дом'], ['active', 'Активное'], ['other', 'Другое']];
export const catName = (key) => (DATE_CATS.find((c) => c[0] === key) || DATE_CATS[5])[1];

// Фильтры-«таблетки» сверху
export const DATE_FILTERS = [['all', 'Все'], ['want', 'Хочу'], ['been', 'Были'], ['free', 'Бесплатно'], ['cheap', 'Дёшево']];

// «Дёшево» по умолчанию — до 50 (в копейках 5000), потом можно поменять
export const DEFAULT_CHEAP = 5000;

// Ближайшая суббота. Если сегодня уже суббота — это сегодня.
// nextSaturday('2026-12-21') -> '2026-12-26'
export function nextSaturday(today) {
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d)); // считаем по UTC, чтобы часовой пояс ничего не сдвинул
  const add = (6 - dt.getUTCDay() + 7) % 7; // 0 = воскресенье … 6 = суббота
  dt.setUTCDate(dt.getUTCDate() + add);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

// Документ «dates» -> список идей. Удалённые (deleted) и пустые не берём.
export function listIdeas(doc) {
  return Object.entries((doc && doc.items) || {})
    .filter(([, v]) => v && !v.deleted && v.title)
    .map(([id, v]) => ({ ...v, id }));
}

export const isVisited = (i) => !!i.visited;
// Цена 0 — бесплатно. Пустая цена (null) — «не знаем»: она не бесплатная и не дешёвая.
export const isFree = (i) => i.price === 0;
export const isCheap = (i, limit) => typeof i.price === 'number' && i.price <= limit;

// Порядок: сначала то, что ещё хотим (запланированные сверху, потом новые), потом то, где были (свежие сверху)
export function sortIdeas(list) {
  const want = list.filter((i) => !isVisited(i)).sort((a, b) => {
    if (!!a.planned !== !!b.planned) return a.planned ? -1 : 1;
    if (a.planned && b.planned && a.planned !== b.planned) return a.planned < b.planned ? -1 : 1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
  const been = list.filter(isVisited).sort((a, b) => (a.visited < b.visited ? 1 : a.visited > b.visited ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));
  return [...want, ...been];
}

// Фильтр: all / want / been / free / cheap (cheap включает и бесплатные)
export function filterIdeas(list, filter, cheapLimit = DEFAULT_CHEAP) {
  const keep = {
    all: () => true,
    want: (i) => !isVisited(i),
    been: (i) => isVisited(i),
    free: (i) => isFree(i),
    cheap: (i) => isCheap(i, cheapLimit),
  }[filter] || (() => true);
  return list.filter(keep);
}

// Случайная идея из тех, где ещё не были. skipIds — что уже показывали (чтобы «Другую» не повторялась).
// rnd — источник случайности (в тестах подставляем свой). Если выбирать не из чего — null.
export function pickRandom(list, skipIds = [], rnd = Math.random) {
  const pool = list.filter((i) => !isVisited(i) && !skipIds.includes(i.id));
  if (!pool.length) return null;
  const k = Math.min(pool.length - 1, Math.floor(rnd() * pool.length));
  return pool[k];
}

// Что нового от второго человека с момента seen (время в миллисекундах). me — моё имя.
// plans — места, которые он выбрал на субботу («Идём!»); added — новые идеи, которые он добавил.
export function newsFor(list, me, seen) {
  const other = (name) => !!name && name !== me;
  const plans = list.filter((i) => !isVisited(i) && i.planned && other(i.plannedBy) && (i.plannedAt || 0) > seen);
  const added = list.filter((i) => other(i.addedBy) && (i.createdAt || 0) > seen && !plans.includes(i));
  return { plans, added, total: plans.length + added.length };
}

// Имя второй половинки: из двух имён в настройках берём то, что не моё
export const otherName = (names, me) => (names || []).find((n) => n && n !== me) || '';

// Текст уведомления. Цены в нём нет специально: уведомление идёт через внешний сервис.
// kind: 'plan' (выбрали субботу), 'idea' (новая идея), 'test' (проверка). niceDate — как в приложении («26 дек»).
export function notifyText(kind, who, idea, niceDate) {
  if (kind === 'plan') return { title: `Вдвоём: ${who} предлагает`, message: `«${idea.title}»${idea.planned ? `, ${niceDate(idea.planned)}` : ''}` };
  if (kind === 'idea') return { title: `Вдвоём: новая идея от ${who}`, message: `«${idea.title}»` };
  return { title: 'Вдвоём: проверка', message: 'Уведомления работают. Это пробное сообщение.' };
}

// Цена из поля ввода: '' -> null (не знаем), '0' -> 0 (бесплатно), '150,5' -> 15050 копеек, мусор -> NaN
export function parsePrice(text) {
  const clean = String(text ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (clean === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return NaN;
  return Math.round(parseFloat(clean) * 100);
}

// Оценка — целое число от 0 (без оценки) до 5
export const cleanRating = (n) => Math.max(0, Math.min(5, Math.round(Number(n) || 0)));

// Размер фото после сжатия: длинная сторона не больше max (по умолчанию 800), пропорции сохраняем
export function fitSize(w, h, max = 800) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

// Из черновика (то, что человек ввёл) делаем идею для сохранения. Ошибка — строкой.
export function buildIdea(draft) {
  const title = String(draft.title || '').trim();
  if (!title) return { error: 'Напишите название' };
  const price = parsePrice(draft.price);
  if (Number.isNaN(price)) return { error: 'Цена — число, например 150 или 0. Если не знаете — оставьте пустой' };
  const cat = DATE_CATS.some((c) => c[0] === draft.cat) ? draft.cat : 'other';
  return { idea: { title, where: String(draft.where || '').trim(), price, note: String(draft.note || '').trim(), cat } };
}
