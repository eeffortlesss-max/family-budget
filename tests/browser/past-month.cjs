// Проверка: в прошлом месяце запись добавляется в тот месяц и правится из «Бюджета»; плитки курса и бензина открывают каждая своё окно.
// Запуск: node tests/browser/past-month.cjs   (нужен Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.json') ? 'application/json' : 'text/html' }); res.end(d); } }); });
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('  ✗ ПРОВАЛ:', m); } else console.log('  ✓', m); };
(async () => {
  await new Promise((r) => server.listen(8144, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  await p.goto('http://localhost:8144/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');

  // Курс и бензин: три отдельные кнопки, у каждой своё окно
  for (const [kind, word] of [['usd', 'Доллар'], ['eur', 'Евро'], ['fuel', 'Бензин']]) {
    await p.click(`.rt[data-info=${kind}]`);
    const t = await p.innerText('#info-sheet .info-title');
    ok(t.includes(word), `плитка «${kind}» открывает окно «${word}»`);
    await p.click('[data-info-close]');
    ok(!(await p.evaluate(() => document.getElementById('info-dialog').open)), `окно «${word}» закрывается`);
  }

  // Прошлый месяц: плашка, дата новой записи внутри этого месяца
  await p.click('[data-month="-1"]');
  ok(await p.isVisible('.past-note'), 'в прошлом месяце есть пояснение, что записи можно править');
  const month = (await p.evaluate(() => document.querySelector('.month-name').textContent));
  await p.click('#add-btn'); await p.waitForSelector('#add-dialog[open]'); // «+» открывает окно с небольшой задержкой
  const date = await p.inputValue('#date');
  const now = new Date(); const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const key = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
  ok(date.startsWith(key), `новая запись получает дату прошлого месяца (${date}, ${month})`);
  await p.fill('#amount', '250'); await p.click('#save-btn');
  await p.waitForSelector('.entry');
  ok((await p.innerText('.entry .sum')).includes('250'), 'запись видна в прошлом месяце');

  // Из «Бюджета» запись открывается на правку
  await p.click('#tabs [data-tab=budget]');
  const cat = await p.inputValue('#category').catch(() => null); await p.click('summary[data-cat-sum="аренда квартиры"]'); // запись ушла в первую категорию списка
  await p.waitForSelector('.mini-entry');
  await p.click('.mini-entry');
  ok(await p.evaluate(() => document.getElementById('add-dialog').open), 'запись внутри категории «Бюджета» открывается на правку');
  ok((await p.innerText('#dlg-title')).includes('Изменить'), 'окно называется «Изменить запись»');
  ok(errors.length === 0, 'ошибок в консоли нет ' + errors.join('; '));
  await b.close(); server.close();
  console.log(failed ? `\nПровалов: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
