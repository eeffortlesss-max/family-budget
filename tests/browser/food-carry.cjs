// Проверка: остатки прошлого месяца переходят в новый (не покупаются снова). Запуск: node tests/browser/food-carry.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } }); });
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('  ✗ ПРОВАЛ:', m); } else console.log('  ✓', m); };
(async () => {
  await new Promise((r) => server.listen(8148, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? (d.defaultValue() || '100') : undefined));
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  await p.clock.setFixedTime(new Date('2026-11-20T10:00:00'));
  await p.goto('http://localhost:8148/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');
  await p.click('[data-tab=food]'); await p.click('[data-food=starter]'); await p.waitForSelector('.hero-day');
  await p.click('[data-food=seg][data-v=shop]'); await p.waitForSelector('[data-food=check]');
  const n = (await p.$$('[data-food=check]')).length;
  for (let i = 0; i < n; i++) {  await p.locator('[data-food=check]:not(.on)').first().click(); await p.waitForFunction((k) => new RegExp('Куплено ' + k + ' из').test(document.querySelector('.shop-head').textContent), i + 1); }
  console.log('Новый месяц');
  await p.clock.setFixedTime(new Date('2026-12-20T10:00:00'));
  await p.reload(); await p.waitForSelector('.hero'); await p.click('[data-tab=food]');
  await p.waitForSelector('[data-food=starter]'); await p.click('[data-food=starter]'); await p.waitForSelector('.hero-day');
  await p.click('[data-food=seg][data-v=shop]'); await p.waitForSelector('.shop-sticky');
  const store = await p.evaluate(() => JSON.parse(localStorage.getItem('family-budget-v1')));
  const stock = store.meta?.['menu-2026-12']?.stock || {};
  ok(Object.keys(stock).length > 3, `остатки перенесены (${Object.keys(stock).length} позиций)`);
  ok(/дома есть/.test(await p.innerText('main')), 'в списке видно «дома есть …»');
  ok(errors.length === 0, 'ошибок в консоли нет' + (errors.length ? ': ' + errors[0] : ''));
  await b.close(); server.close();
  console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
