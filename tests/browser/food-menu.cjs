// Проверка новых возможностей «Продуктов»: цены в карточках, поиск и сортировка в каталоге, «самое дешёвое меню».
// Запуск: node tests/browser/food-menu.cjs   (нужен Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.json') ? 'application/json' : 'text/html' }); res.end(d); } }); });
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('  ✗ ПРОВАЛ:', m); } else console.log('  ✓', m); };
(async () => {
  await new Promise((r) => server.listen(8145, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem('family-budget-v1')));
  await p.goto('http://localhost:8145/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');
  await p.click('[data-tab=food]'); await p.click('[data-food=starter]'); await p.waitForSelector('.hero-day');

  console.log('Сегодня: деньги и цена блюд');
  ok(/Закупка на месяц по плану/.test(await p.innerText('.hero-day')), 'в карточке дня есть сумма закупки и расход в день');
  ok((await p.$$('.meal .price-chip')).length === 2, 'у завтрака и ужина есть цена «≈ … в день»');

  console.log('Каталог: поиск и сортировка');
  await p.click('[data-food=seg][data-v=catalog]'); await p.click('[data-food=cat][data-v=recipes]');
  await p.waitForSelector('#food-q');
  const total = (await p.$$('[data-food=edit-recipe]')).length;
  await p.fill('#food-q', 'баклажан');
  const found = (await p.$$('[data-food=edit-recipe]')).length;
  ok(found > 0 && found < total, `поиск по продукту внутри рецептов: ${found} из ${total}`);
  ok(await p.evaluate(() => document.activeElement.id === 'food-q'), 'после ввода поле поиска остаётся в фокусе (клавиатура не закрывается)');
  await p.fill('#food-q', 'ъъъъъ');
  ok(/Ничего не найдено/.test(await p.innerText('#food-list')), 'пустой результат: «Ничего не найдено»');
  await p.click('[data-food=clear-q]');
  ok((await p.$$('[data-food=edit-recipe]')).length === total && true, 'кнопка «Сбросить поиск» возвращает весь список');
  await p.click('[data-food=sort][data-v=cheap]');
  await p.evaluate(() => document.querySelectorAll('details.fold').forEach((d) => { d.open = true; }));
  const prices = await p.$$eval('details[data-fold=dinner] .food-row .muted', (els) => els.filter((e) => e.textContent.includes('≈')).map((e) => parseFloat(e.textContent.replace(/[^\d,]/g, '').replace(',', '.'))));
  ok(prices.length > 5 && prices.every((v, i) => i === 0 || v >= prices[i - 1]), 'сортировка «Дешёвые первыми»: цены по возрастанию');

  console.log('Самое дешёвое меню');
  await p.click('[data-food=seg][data-v=today]'); await p.click('[data-food=month]');
  const before = (await store()).meta;
  await p.click('[data-food=cheap]');
  await p.waitForTimeout(500);
  const after = await store();
  const menuKey = Object.keys(after.meta || {}).find((k) => k.startsWith('menu-'));
  const days = after.meta[menuKey].days;
  const dinners = new Set(Object.values(days).map((d) => d.dinner));
  ok(Object.keys(days).length === 30 && dinners.size >= 8, `в меню на 30 дней ${dinners.size} разных ужинов`);
  ok(errors.length === 0, 'ошибок в консоли нет ' + errors.join('; '));
  await b.close(); server.close();
  console.log(failed ? `\nПровалов: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
