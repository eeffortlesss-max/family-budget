// Проверка: комментарий к записи, комментарий при покупке продукта, удаление свайпом (красная урна).
// Запуск: node tests/browser/entry-note.cjs   (нужен Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } }); });
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('  ✗ ПРОВАЛ:', m); } else console.log('  ✓', m); };
(async () => {
  await new Promise((r) => server.listen(8147, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem('family-budget-v1')));
  await p.goto('http://localhost:8147/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');

  console.log('Комментарий к записи');
  await p.click('[data-open-add], #fab, .fab').catch(() => {});
  await p.waitForSelector('#add-dialog[open]');
  await p.fill('#amount', '12'); await p.fill('#note', 'хлеб и молоко'); await p.click('#save-btn');
  await p.waitForSelector('.entry');
  ok(/хлеб и молоко/.test(await p.innerText('.entry')), 'комментарий виден в строке записи');
  ok((await store()).entries[0].note === 'хлеб и молоко', 'комментарий сохранён в записи');
  await p.click('.entry .grow'); await p.waitForSelector('#add-dialog[open]');
  ok((await p.inputValue('#note')) === 'хлеб и молоко', 'при правке комментарий на месте');
  await p.click('#cancel-btn');

  console.log('Свайп: красная урна');
  const box = await p.locator('.entry').first().boundingBox();
  const y = box.y + box.height / 2;
  await p.mouse.move(box.x + box.width - 30, y); await p.mouse.down(); await p.mouse.move(box.x + box.width - 80, y, { steps: 5 }); await p.mouse.move(box.x + box.width - 140, y, { steps: 5 }); await p.mouse.up();
  await p.waitForSelector('.entry.swiped');
  ok(await p.locator('.entry.swiped .row-del').isVisible(), 'после свайпа справа видна красная урна');
  ok((await store()).entries.length === 1, 'запись пока не удалена');
  await p.click('.entry.swiped .row-del');
  await p.waitForFunction(() => !document.querySelector('.entry'));
  ok((await store()).entries.length === 0, 'нажатие на урну удалило запись');

  console.log('Покупка продукта: комментарий сам');
  await p.click('[data-tab=food]'); await p.click('[data-food=starter]'); await p.waitForSelector('.hero-day');
  await p.click('[data-food=seg][data-v=shop]'); await p.waitForSelector('[data-food=check]');
  const name = await p.locator('.shop-row .title span').first().innerText();
  await p.click('[data-food=check]');
  await p.waitForFunction(() => document.querySelector('.shop-row.done'));
  const e = (await store()).entries.find((x) => x.category === 'продукты');
  ok(e && e.note === name, `в трату записано «${name}»`);
  ok(errors.length === 0, 'ошибок в консоли нет' + (errors.length ? ': ' + errors[0] : ''));
  await b.close(); server.close();
  console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
