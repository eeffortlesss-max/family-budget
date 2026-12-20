// Проверка: три блока (завтрак, обед, ужин), «Как готовить» раскрывается только по нажатию, продукты без цены, остатки в дешёвом меню.
// Запуск: node tests/browser/food-howto.cjs   (нужен Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } }); });
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('  ✗ ПРОВАЛ:', m); } else console.log('  ✓', m); };
(async () => {
  await new Promise((r) => server.listen(8150, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  await p.goto('http://localhost:8150/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');
  await p.click('[data-tab=food]'); await p.click('[data-food=starter]'); await p.waitForSelector('.hero-day');

  console.log('Сегодня: три блока');
  const meals = await p.$$eval('.card.meal .meal-top .muted, .card.meal > .muted', (els) => els.map((e) => e.textContent.trim()));
  ok(['Завтрак', 'Обед', 'Ужин'].every((w) => meals.includes(w)), 'есть блоки «Завтрак», «Обед», «Ужин»: ' + meals.join(', '));
  ok((await p.$$('details.howto[open]')).length === 0, '«Как готовить» закрыто, пока не нажмёшь');
  const hidden = await p.locator('.howto-body').first().isVisible();
  ok(!hidden, 'текст описания не виден');
  await p.locator('details.howto > summary').first().click();
  ok(/\d\)/.test(await p.locator('.howto-body').first().innerText()), 'после нажатия видно описание по шагам');

  console.log('Обед: выбрать блюдо');
  await p.click('[data-food=swap][data-slot=lunch]'); await p.waitForSelector('.pick');
  const picks = await p.$$eval('.pick .pick-head', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')));
  ok(picks.length >= 10, 'в обедах есть из чего выбрать (' + picks.length + ')');
  const firstNoPrice = picks.findIndex((t) => /нет цены/.test(t)); const lastPriced = picks.map((t) => !/нет цены/.test(t)).lastIndexOf(true);
  ok(firstNoPrice === -1 || firstNoPrice > lastPriced, 'блюда без цены стоят в конце');
  await p.click('.pick'); await p.waitForFunction(() => !document.getElementById('food-dialog').open);
  ok(!/Обед[\s\S]{0,40}Не выбрано/.test(await p.innerText('main')), 'обед выбран');

  console.log('Меню под привычки и салаты');
  await p.click('[data-food=month]'); await p.click('[data-food=habit]'); await p.waitForFunction(() => /Хлеб с/.test(document.querySelector('.card.meal').innerText));
  const t = await p.innerText('main');
  ok(/Салат/.test(t) && /Хлеб с/.test(t), 'после сборки на экране есть салат и бутерброды');
  await p.click('[data-food=seg][data-v=catalog]'); await p.click('[data-food=cat][data-v=salads]');
  ok((await p.$$('[data-food=edit-recipe]')).length === 10, 'на вкладке «Салаты» 10 салатов');
  await p.click('[data-food=cat][data-v=products]');
  console.log('Продукты без цены');
  await p.click('[data-food=seg][data-v=catalog]');
  ok(/без цены · 21/i.test(await p.innerText('main')), 'внизу список «Без цены · 21»');
  await p.locator('h3.aisle', { hasText: 'Без цены' }).scrollIntoViewIfNeeded();
  await p.locator('[data-food=edit-product]', { hasText: 'Лук репчатый' }).click();
  await p.waitForSelector('#f-price'); await p.fill('#f-price', '18'); await p.click('[data-sheet=save-product]');
  await p.waitForFunction(() => /без цены · 20/i.test(document.querySelector('main').innerText));
  ok(true, 'после ввода цены продукт ушёл из списка «Без цены» (стало 20)');

  console.log('Рецепты: обеды и описание');
  await p.click('[data-food=cat][data-v=recipes]'); await p.waitForSelector('details.fold');
  ok(/Обеды/.test(await p.innerText('main')), 'в рецептах есть группа «Обеды»');
  await p.evaluate(() => document.querySelectorAll('details.fold').forEach((d) => { d.open = true; }));
  await p.locator('[data-food=edit-recipe]', { hasText: 'Гороховый суп' }).first().click();
  await p.waitForSelector('#f-howto', { state: 'attached' });
  ok((await p.inputValue('#f-howto')).length > 40, 'в окне рецепта есть описание «как готовить»');
  ok(errors.length === 0, 'ошибок в консоли нет' + (errors.length ? ': ' + errors[0] : ''));
  await b.close(); server.close();
  console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
