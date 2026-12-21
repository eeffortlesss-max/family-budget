// Проверка режима «инкогнито»: глаз скрывает суммы везде, помнит выбор, повторное нажатие возвращает.
// Запуск: node tests/browser/incognito.cjs   (нужен Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } }); });
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('  ✗ ПРОВАЛ:', m); } else console.log('  ✓', m); };
(async () => {
  await new Promise((r) => server.listen(8151, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  await p.goto('http://localhost:8151/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');
  await p.click('[data-open-add], #add-btn'); await p.waitForSelector('#add-dialog[open]');
  await p.click('input[name=type][value=income] + span').catch(() => {}); await p.fill('#amount', '14000'); await p.click('#save-btn'); await p.waitForSelector('.entry');
  const text = () => p.innerText('main');
  ok(/14\s?000/.test(await text()), 'без режима суммы видны');
  await p.click('.eye');
  ok(!/14\s?000/.test(await text()) && /••••/.test(await text()), 'после нажатия на глаз суммы скрыты (••••)');
  ok(await p.getAttribute('.eye', 'aria-pressed') === 'true', 'глаз показывает, что режим включён');
  await p.click('[data-tab=budget]'); await p.waitForSelector('.eye');
  ok(!/14\s?000/.test(await text()), 'в «Бюджете» суммы тоже скрыты');
  await p.reload(); await p.waitForSelector('.hero');
  ok(!/14\s?000/.test(await text()), 'после перезапуска режим помнится');
  await p.click('.eye');
  ok(/14\s?000/.test(await text()), 'второе нажатие возвращает суммы');
  ok(errors.length === 0, 'ошибок в консоли нет' + (errors.length ? ': ' + errors[0] : ''));
  await b.close(); server.close();
  console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
