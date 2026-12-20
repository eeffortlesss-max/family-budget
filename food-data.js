// food-data.js — данные и помощники для вкладки «Продукты».
// Тут: стартовый набор (каталог, рецепты, меню на 30 дней), слияние данных
// и очередь «ещё не дошедших до облака» записей. Кнопок и сети здесь нет.
//
// Как лежат данные (одинаково в телефоне и в Firebase, папка meta):
//   products   → { items: { 'p-peas': { name, kind, price, packSize, unit, waste, aisle, hidden } } }
//   recipes    → { items: { 'd-peasoup': { name, type, keepDays, note, ingredients: [{ productId, amount }] } } }
//   menu-ГГГГ-ММ → { startDate: 'ГГГГ-ММ-ДД', days: { '1': { breakfast: 'id', dinner: 'id' } }, shopping: {}, eaten: {} }
import { MORE_PRODUCTS, MORE_RECIPES } from './food-more.js';
// Деньги — копейки, количества — целые г / мл / шт.

// Склеивает два объекта «вглубь»: вложенные объекты объединяются, остальное (числа, текст, списки) заменяется.
// Возвращает НОВЫЙ объект, исходные не меняет. Именно так работает setDoc(..., { merge: true }) в Firebase.
export function deepMerge(base, changes) {
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const out = { ...(isObj(base) ? base : {}) };
  for (const [k, v] of Object.entries(changes || {})) {
    out[k] = isObj(v) ? deepMerge(out[k], v) : v;
  }
  return out;
}

// Очередь записей, которые ушли в облако, но ещё не подтверждены.
// Лежит в localStorage: если закрыть приложение без сети, при следующем открытии отправим заново.
export function createPendingQueue(storage, key) {
  const read = () => { try { return JSON.parse(storage.getItem(key)) || []; } catch (e) { return []; } };
  const write = (list) => { try { storage.setItem(key, JSON.stringify(list)); } catch (e) { /* не страшно */ } };
  return {
    list: read,
    // job = { id: 'products', changes: {...} }; возвращает номер задания
    add(job) {
      const qid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      write([...read(), { ...job, qid }]);
      return qid;
    },
    // Облако подтвердило запись — убираем из очереди
    done(qid) { write(read().filter((j) => j.qid !== qid)); },
  };
}

// Номер документа меню по дате начала: '2026-12-18' → 'menu-2026-12'
export function menuDocId(startDate) {
  return `menu-${startDate.slice(0, 7)}`;
}

// ---------- Стартовый каталог ----------
// kind: 'pack' — цена за упаковку; 'weight' — цена за 1 кг (количество в граммах); 'piece' — цена за штуку.
// packSize — размер упаковки (г/мл/шт), для 'weight' не нужен. waste — отходы в процентах.
const P = (name, kind, price, packSize, unit, aisle, extra = {}) => ({ name, kind, price, packSize, unit, waste: 0, aisle, hidden: false, ...extra });
// Рыночный продукт: на вес, цена за 1 кг в копейках, store 'market' (значок «Рынок»).
// У остальных продуктов поля store нет — это «Шериф» (супермаркет), так считается по умолчанию.
const M = (name, price, aisle) => P(name, 'weight', price, 0, 'g', aisle, { store: 'market' });
const CATALOG = {
  'p-venger': P('Венгерская колбаса', 'pack', 2654, 328, 'g', 'мясное'),
  'p-nevskaya': P('Невская полукопчёная', 'pack', 3159, 234, 'g', 'мясное'),
  'p-mayo': P('Майонез Ряба Провансаль', 'pack', 1410, 200, 'g', 'бакалея'),
  'p-yantar': P('Сыр Янтарь (на хлеб)', 'pack', 1900, 200, 'g', 'молочное'),
  'p-milk': P('Молоко 1,5%', 'pack', 1900, 900, 'ml', 'молочное'),
  // Размер упаковки кефира 2,5% неизвестен (packSize 0): покажем подсказку «укажи упаковку».
  'p-kefir25': P('Кефир 2,5%', 'pack', 940, 0, 'ml', 'молочное'),
  'p-kefir0': P('Кефир нежирный', 'pack', 650, 500, 'ml', 'молочное'),
  'p-smetana-cup': P('Сметана стакан 15%', 'pack', 1130, 200, 'g', 'молочное'),
  'p-smetana-bag': P('Сметана пакет 10%', 'pack', 1800, 500, 'g', 'молочное'),
  'p-juice': P('Сок мультифрукт', 'pack', 1580, 950, 'ml', 'напитки'),
  'p-caviar': P('Икра красная', 'pack', 2360, 250, 'g', 'мясное'),
  'p-egg': P('Яйцо куриное', 'piece', 330, 1, 'pcs', 'молочное'),
  'p-stars': P('Макароны «звёздочки»', 'pack', 2000, 500, 'g', 'бакалея'),
  'p-rozhki': P('Рожки', 'pack', 1850, 1000, 'g', 'бакалея'),
  'p-barilla': P('Barilla', 'pack', 2490, 500, 'g', 'бакалея'),
  'p-soda': P('Пищевая сода', 'pack', 2250, 500, 'g', 'бакалея'),
  'p-buckwheat': P('Гречка', 'pack', 2100, 1000, 'g', 'крупы'),
  'p-flour': P('Мука', 'pack', 2000, 1000, 'g', 'бакалея'),
  'p-rice': P('Рис круглый', 'pack', 2350, 1000, 'g', 'крупы'),
  'p-peas': P('Горох целый', 'pack', 1540, 1000, 'g', 'крупы'),
  'p-wheat': P('Пшеничная крупа', 'pack', 1440, 1000, 'g', 'крупы'),
  'p-corn': P('Кукурузная крупа', 'pack', 1500, 1000, 'g', 'крупы'),
  'p-barley': P('Перловая крупа', 'pack', 1040, 1000, 'g', 'крупы'),
  'p-pearl': P('Ячневая крупа', 'pack', 870, 1000, 'g', 'крупы'),
  'p-oats': P('Овсяная крупа', 'pack', 1550, 1000, 'g', 'крупы', { note: 'Бывает и по 19,50 — поменяй цену, если так' }),
  'p-cheese': P('Сыр Росс.', 'weight', 16000, 0, 'g', 'молочное'),
  'p-sausage': P('Сосиски «Тигрёнок»', 'weight', 11400, 0, 'g', 'мясное'),
  'p-butter': P('Масло сливочное', 'pack', 3100, 200, 'g', 'молочное'),
  'p-chicken': P('Грудка куриная', 'weight', 6800, 0, 'g', 'мясное'),
  'p-potato': P('Картошка', 'pack', 20000, 20000, 'g', 'овощи', { waste: 15 }),
  // --- Рынок (цены с рынка, за 1 кг; «за 100 г» пересчитано ×10). Не входят ни в одно меню. ---
  'm-carrot': M('Морковь', 130, 'овощи'),
  'm-eggplant': M('Баклажаны', 6500, 'овощи'),
  'm-pepper-red': M('Перец красный', 6500, 'овощи'),
  'm-onion-red': M('Лук красный', 1300, 'овощи'),
  'm-garlic': M('Чеснок', 850, 'овощи'),
  'm-radish': M('Редька', 1560, 'овощи'),
  'm-apple-fuji': M('Яблоки фуджи', 120, 'фрукты'),
  'm-lemon': M('Лимон', 2500, 'фрукты'),
  'm-banana': M('Банан', 318, 'фрукты'),
  ...MORE_PRODUCTS, // новые продукты без цены: цену вводит сам человек
};

// ---------- Стартовые рецепты ----------
// type 'cook' — готовится один раз на несколько дней подряд (суммы указаны на ВСЮ готовку: ужины);
// type 'day'  — считается на каждый день, когда стоит в меню (суммы на день: завтраки).
// Ужины — граммовки пользователя (картошка и др. — НЕТТО, отходы добавляются по каталогу).
// Завтраки — ПРИМЕРНЫЕ нормы на двоих (допущения), их нужно проверить и поправить в «Каталоге».
const I = (productId, amount) => ({ productId, amount });
const ASSUMED = 'Примерная норма на двоих, проверь и поправь.';
const RECIPES = {
  // --- ужины ---
  'd-peasoup': { name: 'Гороховый суп с Невской и картошкой', type: 'cook', keepDays: 3, note: 'На 4 дня: к концу суп на пределе хранения, храни в холодильнике.', ingredients: [I('p-peas', 300), I('p-nevskaya', 117), I('p-potato', 1200)] },
  'd-roast': { name: 'Жаркое картошка с курицей', type: 'cook', keepDays: 4, note: '', ingredients: [I('p-potato', 3200), I('p-chicken', 900)] },
  'd-plov': { name: 'Плов с курицей', type: 'cook', keepDays: 3, note: '', ingredients: [I('p-rice', 600), I('p-chicken', 700)] },
  'd-noodle': { name: 'Суп-лапша с курицей и картошкой', type: 'cook', keepDays: 3, note: 'На 4 дня: к концу суп на пределе хранения. Яиц в лапше 2 шт — допущение, проверь.', ingredients: [I('p-flour', 250), I('p-egg', 2), I('p-chicken', 500), I('p-potato', 1500)] },
  'd-pasta': { name: 'Запечённые макароны с колбасой, сыром и яйцом', type: 'cook', keepDays: 3, note: '', ingredients: [I('p-rozhki', 600), I('p-venger', 300), I('p-cheese', 300), I('p-egg', 6), I('p-milk', 600)] },
  'd-peakasha': { name: 'Гороховая каша с сосисками и жареным луком', type: 'cook', keepDays: 4, note: '', ingredients: [I('p-peas', 700), I('p-sausage', 300)] },
  'd-cutlets': { name: 'Куриные котлеты с картофельным пюре', type: 'cook', keepDays: 4, note: '', ingredients: [I('p-chicken', 800), I('p-oats', 200), I('p-potato', 3000), I('p-egg', 2), I('p-butter', 100)] },
  'd-barleysoup': { name: 'Перловый суп с сосисками и картошкой', type: 'cook', keepDays: 3, note: 'На 4 дня: к концу суп на пределе хранения.', ingredients: [I('p-barley', 400), I('p-sausage', 200), I('p-potato', 1500)] },
  // --- завтраки (на один день, на двоих) ---
  'b-oatmeal': { name: 'Овсянка на молоке', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-oats', 100), I('p-milk', 300), I('p-butter', 10)] },
  'b-sandwich': { name: 'Бутерброды с Янтарём и Невской', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-yantar', 100), I('p-nevskaya', 55)] },
  'b-omelet': { name: 'Омлет', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-egg', 4), I('p-milk', 125)] },
  'b-draniki': { name: 'Драники со сметаной', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-potato', 600), I('p-egg', 1), I('p-flour', 40), I('p-smetana-bag', 50)] },
  'b-blini-caviar': { treat: true, name: 'Блины с красной икрой и соком', type: 'day', keepDays: 1, note: 'Икру и сок съесть за эти 2 дня. ' + ASSUMED, ingredients: [I('p-flour', 100), I('p-egg', 2), I('p-milk', 250), I('p-caviar', 125), I('p-juice', 475)] },
  'b-zharenka': { name: 'Жареная картошка с яйцом', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-potato', 700), I('p-egg', 4)] },
  'b-corn-kasha': { name: 'Кукурузная каша', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-corn', 150), I('p-milk', 300), I('p-butter', 10)] },
  'b-fried-egg': { name: 'Яичница с венгерской колбасой', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-egg', 4), I('p-venger', 100)] },
  'b-oladi': { name: 'Овсяные оладьи', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-oats', 100), I('p-flour', 50), I('p-egg', 2)] },
  'b-rice-kasha': { name: 'Рисовая каша', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-rice', 100), I('p-milk', 300), I('p-butter', 10)] },
  'b-mamalyga': { name: 'Мамалыга с сыром и сметаной', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-corn', 150), I('p-cheese', 100), I('p-smetana-bag', 50)] },
  'b-blini-smetana': { name: 'Блины со сметаной', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-flour', 100), I('p-egg', 2), I('p-milk', 250), I('p-smetana-bag', 50)] },
  // --- ещё рецепты (запасные: в готовое меню не входят, ставятся в меню через «Заменить»). Нормы примерные. ---
  'd-buckwheat-chicken': { name: 'Гречка с курицей, морковью и луком', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-buckwheat', 500), I('p-chicken', 600), I('m-carrot', 200), I('m-onion-red', 200)] },
  'd-veg-stew': { name: 'Овощное рагу с курицей', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-potato', 2000), I('m-eggplant', 600), I('m-pepper-red', 400), I('m-onion-red', 300), I('m-carrot', 300), I('p-chicken', 600)] },
  'd-barilla-sausage': { name: 'Макароны Barilla с сосисками и сыром', type: 'cook', keepDays: 2, note: ASSUMED, ingredients: [I('p-barilla', 500), I('p-sausage', 400), I('p-cheese', 150)] },
  'd-wheat-chicken': { name: 'Пшеничная каша с курицей и овощами', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-wheat', 400), I('p-chicken', 600), I('m-carrot', 150), I('m-onion-red', 150)] },
  'd-pearl-sausage': { name: 'Ячневая каша с сосисками и луком', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-pearl', 400), I('p-sausage', 400), I('m-onion-red', 150), I('p-butter', 30)] },
  'd-baked-potato': { name: 'Запечённая картошка с колбасой и сыром', type: 'cook', keepDays: 2, note: ASSUMED, ingredients: [I('p-potato', 2000), I('p-nevskaya', 234), I('p-cheese', 200), I('p-smetana-bag', 200)] },
  'b-buckwheat-milk': { name: 'Гречка с молоком и маслом', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-buckwheat', 100), I('p-milk', 300), I('p-butter', 10)] },
  'b-pasta-cheese': { name: 'Макароны с сыром и яйцом', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-barilla', 150), I('p-cheese', 60), I('p-egg', 2)] },
  'b-wheat-kasha': { name: 'Пшеничная каша на молоке', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-wheat', 120), I('p-milk', 300), I('p-butter', 10)] },
  'b-kefir-pancakes': { name: 'Оладьи на кефире', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-flour', 120), I('p-kefir0', 250), I('p-egg', 1), I('p-soda', 3)] },
  'b-omelet-cheese': { name: 'Омлет с сыром и колбасой', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-egg', 4), I('p-milk', 100), I('p-cheese', 50), I('p-venger', 50)] },
  'b-pearl-kasha': { name: 'Ячневая каша на молоке', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-pearl', 120), I('p-milk', 300), I('p-butter', 10)] },  // --- ещё ужины и завтраки: дёшево и вкусно, из всего каталога. Нормы примерные (на двоих), проверь и поправь. ---
  'd-chicken-stars-soup': { name: 'Куриный суп со звёздочками и морковью', type: 'cook', keepDays: 3, note: 'На 3 дня. ' + ASSUMED, ingredients: [I('p-chicken', 500), I('p-stars', 150), I('m-carrot', 200), I('m-onion-red', 150), I('p-potato', 800)] },
  'd-barley-chicken': { name: 'Перловка с курицей, морковью и луком', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-barley', 400), I('p-chicken', 600), I('m-carrot', 200), I('m-onion-red', 200), I('p-butter', 30)] },
  'd-plov-sausage': { name: 'Плов с сосисками, морковью и чесноком', type: 'cook', keepDays: 3, note: 'Самый дешёвый плов. ' + ASSUMED, ingredients: [I('p-rice', 500), I('p-sausage', 300), I('m-carrot', 300), I('m-onion-red', 200), I('m-garlic', 20)] },
  'd-buckwheat-sausage': { name: 'Гречка по-купечески с сосисками', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-buckwheat', 400), I('p-sausage', 300), I('m-onion-red', 200), I('m-carrot', 150), I('p-butter', 30)] },
  'd-rice-chicken-pepper': { name: 'Рис с курицей и сладким перцем в сметане', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-rice', 400), I('p-chicken', 600), I('m-pepper-red', 200), I('m-onion-red', 150), I('p-smetana-bag', 150)] },
  'd-potato-casserole': { name: 'Картофельная запеканка с курицей и сыром', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-potato', 2500), I('p-chicken', 600), I('p-cheese', 200), I('p-smetana-cup', 200), I('m-garlic', 20)] },
  'd-navy-pasta': { name: 'Макароны по-флотски с венгерской колбасой', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-rozhki', 500), I('p-venger', 250), I('m-onion-red', 200), I('p-butter', 30)] },
  'd-eggplant-bake': { name: 'Баклажаны с сыром и чесноком, картошка', type: 'cook', keepDays: 2, note: 'Дороже обычных ужинов: баклажаны с рынка. ' + ASSUMED, ingredients: [I('m-eggplant', 800), I('p-cheese', 200), I('m-garlic', 30), I('p-mayo', 100), I('p-potato', 1500)] },
  'd-chicken-smetana-buckwheat': { name: 'Курица в сметане с гречкой', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-chicken', 700), I('p-smetana-cup', 200), I('p-buckwheat', 400), I('m-onion-red', 150)] },
  'd-pea-chicken': { name: 'Гороховое пюре с курицей и жареным луком', type: 'cook', keepDays: 3, note: 'Горох замочить с вечера. ' + ASSUMED, ingredients: [I('p-peas', 500), I('p-chicken', 500), I('m-onion-red', 300), I('p-butter', 40)] },
  'd-wheat-venger': { name: 'Пшеничная каша с венгерской колбасой и сыром', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-wheat', 400), I('p-venger', 250), I('p-cheese', 100), I('m-onion-red', 150)] },
  'd-mamalyga-chicken': { name: 'Мамалыга с курицей в сметане и чесноке', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-corn', 400), I('p-chicken', 600), I('p-smetana-cup', 150), I('m-garlic', 20)] },
  'd-meatballs-rice': { name: 'Куриные тефтели с рисом в сметанном соусе', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-chicken', 700), I('p-rice', 150), I('p-egg', 1), I('m-onion-red', 200), I('p-smetana-bag', 150), I('p-flour', 30)] },
  'd-zrazy': { name: 'Картофельные зразы с курицей', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-potato', 2000), I('p-chicken', 500), I('p-egg', 2), I('p-flour', 100), I('m-onion-red', 150)] },
  'd-pearl-chicken': { name: 'Ячневая каша с курицей и овощами', type: 'cook', keepDays: 3, note: 'Самая дешёвая крупа в каталоге. ' + ASSUMED, ingredients: [I('p-pearl', 400), I('p-chicken', 500), I('m-carrot', 150), I('m-onion-red', 150)] },
  'd-lagman': { name: 'Макароны с курицей и овощами по-лагмански', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-rozhki', 400), I('p-chicken', 500), I('m-pepper-red', 200), I('m-eggplant', 300), I('m-onion-red', 200), I('m-carrot', 150), I('m-garlic', 20)] },
  'd-sausage-stew': { name: 'Картошка тушёная с сосисками и морковью', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-potato', 2000), I('p-sausage', 300), I('m-carrot', 200), I('m-onion-red', 200)] },
  'd-fried-rice': { name: 'Жареный рис с сосисками и яйцом', type: 'cook', keepDays: 2, note: 'Быстро: 20 минут. ' + ASSUMED, ingredients: [I('p-rice', 400), I('p-sausage', 250), I('p-egg', 4), I('m-carrot', 150), I('m-onion-red', 100)] },
  'd-lemon-chicken': { name: 'Курица с лимоном и чесноком, рис', type: 'cook', keepDays: 3, note: ASSUMED, ingredients: [I('p-chicken', 700), I('m-lemon', 60), I('m-garlic', 20), I('p-rice', 400), I('p-butter', 20)] },
  'd-roast-salad': { name: 'Курица с картошкой и салат из редьки с морковью', type: 'cook', keepDays: 3, note: 'Салат готовить в день подачи. ' + ASSUMED, ingredients: [I('p-potato', 2500), I('p-chicken', 800), I('m-radish', 150), I('m-carrot', 150), I('p-smetana-cup', 100)] },
  'd-barilla-creamy': { name: 'Barilla с курицей в сметанно-сырном соусе', type: 'cook', keepDays: 2, note: 'Макароны повкуснее, но дороже. ' + ASSUMED, ingredients: [I('p-barilla', 400), I('p-chicken', 400), I('p-smetana-cup', 200), I('p-cheese', 100), I('m-garlic', 10)] },
  'b-oat-banana-apple': { name: 'Овсянка с бананом и яблоком', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-oats', 100), I('p-milk', 300), I('m-banana', 150), I('m-apple-fuji', 150), I('p-butter', 10)] },
  'b-apple-kefir-pancakes': { name: 'Яблочные оладьи на кефире', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-flour', 120), I('p-kefir0', 250), I('p-egg', 1), I('m-apple-fuji', 200), I('p-soda', 3)] },
  'b-banana-oat-pancakes': { name: 'Банановые оладьи с овсянкой', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-oats', 100), I('m-banana', 250), I('p-egg', 2)] },
  'b-buckwheat-egg': { name: 'Гречка с яйцом и маслом', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-buckwheat', 100), I('p-egg', 2), I('p-butter', 15)] },
  'b-cheese-fritters': { name: 'Сырные оладьи с чесноком', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-flour', 80), I('p-egg', 2), I('p-cheese', 100), I('p-kefir0', 150), I('m-garlic', 5)] },
  'b-potato-bake': { name: 'Картофельная запеканка с сыром и сметаной', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-potato', 600), I('p-egg', 1), I('p-cheese', 80), I('p-smetana-bag', 50)] },
  'b-egg-nevskaya': { name: 'Яичница с луком и Невской', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-egg', 4), I('p-nevskaya', 60), I('m-onion-red', 50)] },
  'b-corn-fritters': { name: 'Кукурузные оладьи на кефире', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-corn', 100), I('p-flour', 50), I('p-egg', 2), I('p-kefir0', 200), I('p-soda', 2)] },
  'b-omelet-veg': { name: 'Омлет с морковью и луком', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-egg', 4), I('p-milk', 100), I('m-carrot', 80), I('m-onion-red', 50), I('p-butter', 10)] },
  'b-rice-apple': { name: 'Рисовая каша с яблоком', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-rice', 100), I('p-milk', 300), I('m-apple-fuji', 150), I('p-butter', 10)] },
  'b-wheat-banana': { name: 'Пшеничная каша с бананом', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-wheat', 120), I('p-milk', 300), I('m-banana', 150)] },
  'b-egg-salad': { name: 'Яичный салат с сыром и майонезом', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-egg', 4), I('p-cheese', 60), I('p-mayo', 40), I('m-garlic', 5)] },
  'b-draniki-garlic': { name: 'Драники с чесночной сметаной', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-potato', 600), I('p-egg', 1), I('p-flour', 40), I('p-smetana-cup', 60), I('m-garlic', 5)] },
  'b-omelet-eggplant': { name: 'Омлет с баклажаном и перцем', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-egg', 4), I('p-milk', 100), I('m-eggplant', 150), I('m-pepper-red', 100), I('m-onion-red', 50)] },
  'b-stars-milk': { name: 'Молочный суп со звёздочками', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-stars', 100), I('p-milk', 400), I('p-butter', 10)] },
  'b-caviar-omelet': { treat: true, name: 'Праздничный омлет с красной икрой', type: 'day', keepDays: 1, note: 'Не дёшево, на праздник. ' + ASSUMED, ingredients: [I('p-egg', 4), I('p-milk', 100), I('p-butter', 10), I('p-caviar', 60)] },
  'b-kefir-blini-juice': { name: 'Блины на кефире с соком', type: 'day', keepDays: 1, note: 'Сок выпить за 2 дня. ' + ASSUMED, ingredients: [I('p-flour', 120), I('p-kefir0', 250), I('p-egg', 2), I('p-soda', 3), I('p-butter', 10), I('p-juice', 400)] },
  'b-egg-cold': { name: 'Яйца вкрутую с сыром Янтарь и колбасой', type: 'day', keepDays: 1, note: ASSUMED, ingredients: [I('p-egg', 4), I('p-yantar', 80), I('p-venger', 60)] },
  ...MORE_RECIPES, // ещё обеды, ужины и завтраки с описанием «как готовить»
};

// Приём пищи у каждого рецепта: по номеру (b- завтрак, l- обед, s- салат, d- ужин)
for (const [id, r] of Object.entries(RECIPES)) r.slot = id.startsWith('b-') ? 'breakfast' : id.startsWith('l-') ? 'lunch' : id.startsWith('s-') ? 'salad' : 'dinner';

// Количества из списка покупок пользователя, которые отличаются от «самого экономного» расчёта:
// молоко 7 пачек, яйца 50 шт, сметана 2 пачки, курица 3 кг. Остальное программа считает сама.
const SHOPPING = { 'p-milk': { qty: 7 }, 'p-egg': { qty: 50 }, 'p-smetana-bag': { qty: 2 }, 'p-chicken': { qty: 3000 } };

// ---------- Стартовое меню: что на какой день ----------
// Ужины: [первый день, последний день, рецепт]
const DINNER_PLAN = [
  [1, 4, 'd-peasoup'], [5, 8, 'd-roast'], [9, 11, 'd-plov'], [12, 15, 'd-noodle'],
  [16, 18, 'd-pasta'], [19, 22, 'd-peakasha'], [23, 26, 'd-cutlets'], [27, 30, 'd-barleysoup'],
];
// Завтраки: [первый день, последний день, рецепт]
const BREAKFAST_PLAN = [
  [1, 2, 'b-oatmeal'], [3, 3, 'b-sandwich'], [4, 4, 'b-omelet'], [5, 5, 'b-draniki'], [6, 7, 'b-blini-caviar'],
  [8, 8, 'b-zharenka'], [9, 10, 'b-corn-kasha'], [11, 11, 'b-fried-egg'], [12, 13, 'b-oladi'], [14, 14, 'b-draniki'],
  [15, 15, 'b-omelet'], [16, 17, 'b-rice-kasha'], [18, 18, 'b-zharenka'], [19, 20, 'b-oatmeal'], [21, 21, 'b-sandwich'],
  [22, 22, 'b-draniki'], [23, 24, 'b-mamalyga'], [25, 25, 'b-fried-egg'], [26, 26, 'b-blini-smetana'],
  [27, 28, 'b-rice-kasha'], [29, 29, 'b-draniki'], [30, 30, 'b-oatmeal'],
];

// Собирает меню «день → завтрак и ужин»
function buildDays() {
  const days = {};
  for (let n = 1; n <= 30; n++) days[String(n)] = {};
  for (const [from, to, id] of DINNER_PLAN) for (let n = from; n <= to; n++) days[String(n)].dinner = id;
  for (const [from, to, id] of BREAKFAST_PLAN) for (let n = from; n <= to; n++) days[String(n)].breakfast = id;
  return days;
}

// Готовые копии стартового набора (чтобы никто случайно не испортил исходные данные)
export function starterSet() {
  return JSON.parse(JSON.stringify({ products: CATALOG, recipes: RECIPES, days: buildDays(), shopping: SHOPPING }));
}

// Что нужно ДОБАВИТЬ из стартового набора. Всё, что уже есть, пропускается — ничего не затирается.
// existing = { products, recipes, menu } — текущие данные из хранилища (могут быть пустыми {}).
// Возвращает { products, recipes, menu, added } — три «пачки» для patchMeta и счётчики.
export function starterPatch(existing, startDate) {
  const set = starterSet();
  const onlyNew = (all, have) => Object.fromEntries(Object.entries(all).filter(([id]) => !have?.[id]));
  const products = onlyNew(set.products, existing.products?.items);
  const recipes = onlyNew(set.recipes, existing.recipes?.items);
  const days = onlyNew(set.days, existing.menu?.days);
  const shopping = onlyNew(set.shopping, existing.menu?.shopping);
  // Дату начала ставим, только если её ещё нет (чтобы не сдвинуть уже идущее меню)
  const menu = { days, shopping };
  if (!existing.menu?.startDate) menu.startDate = startDate;
  return {
    products: { items: products },
    recipes: { items: recipes },
    menu,
    added: { products: Object.keys(products).length, recipes: Object.keys(recipes).length, days: Object.keys(days).length, shopping: Object.keys(shopping).length },
  };
}

// Кнопка «Начать с готового набора»: читает то, что есть, и дописывает только недостающее.
// store — любое хранилище (локальное или облачное) с методами getMeta / patchMeta.
// options.menu === false — не трогать меню (кнопка «Добавить новые продукты» в каталоге).
export async function loadStarterSet(store, startDate, options = {}) {
  const menuId = menuDocId(startDate);
  const existing = {
    products: await store.getMeta('products'),
    recipes: await store.getMeta('recipes'),
    menu: await store.getMeta(menuId),
  };
  const patch = starterPatch(existing, startDate);
  if (patch.added.products) await store.patchMeta('products', patch.products);
  if (patch.added.recipes) await store.patchMeta('recipes', patch.recipes);
  if (options.menu !== false && (patch.added.days || patch.added.shopping || patch.menu.startDate)) await store.patchMeta(menuId, patch.menu);
  return patch.added;
}
