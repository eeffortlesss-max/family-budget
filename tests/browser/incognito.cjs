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
  // Трата в долларах: «250 USD» тоже должна скрываться
  await p.click('[data-open-add], #add-btn'); await p.waitForSelector('#add-dialog[open]');
  await p.selectOption('#amt-cur', 'USD'); await p.fill('#amount', '250'); await p.click('#save-btn'); await p.waitForFunction(() => document.querySelectorAll('.entry').length >= 2);
  const text = () => p.innerText('main');
  ok(/250\sUSD/.test(await text()), 'без режима сумма в долларах видна');
  ok(/14\s?000/.test(await text()), 'без режима суммы видны');
  await p.click('.eye');
  ok(!/14\s?000/.test(await text()) && /••••/.test(await text()), 'после нажатия на глаз суммы скрыты (••••)');
  ok(await p.getAttribute('.eye', 'aria-pressed') === 'true', 'глаз показывает, что режим включён');
  ok(!/250/.test(await text()), 'сумма в долларах («250 USD») скрыта на «Главной»');
  // Для «Динамики» нужны записи хотя бы за два месяца: добавляем прошлый месяц и перезапускаем (режим «инкогнито» запоминается)
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('family-budget-v1')); const t = new Date(); t.setMonth(t.getMonth() - 1, 10); const day = t.toISOString().slice(0, 10);
    d.entries.push({ id: 'old1', type: 'income', amount: 1200000, category: 'Доход', who: 'Я', date: day, note: '', createdAt: 1 }, { id: 'old2', type: 'expense', amount: 345600, category: 'продукты', who: 'Я', date: day, note: '', createdAt: 2 });
    localStorage.setItem('family-budget-v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('.hero');
  await p.click('[data-tab=savings]'); await p.waitForSelector('.savings');
  ok(!/\d\s?USD|USD\s?\d/.test(await p.innerText('main')), 'в «Копилке» суммы в долларах и евро скрыты');
  await p.click('[data-tab=budget]'); await p.click('[data-bview=dyn]'); await p.waitForSelector('.mtable', { state: 'attached' });
  ok(!/\d/.test(await p.evaluate(() => [...document.querySelectorAll('.mtable td:not(:first-child)')].map((t) => t.textContent).join(''))), 'в таблице «Цифры по месяцам» суммы скрыты');
  ok(await p.evaluate(() => [...document.querySelectorAll('svg.chart .ax')].every((t) => getComputedStyle(t).visibility === 'hidden') && document.querySelectorAll('svg.chart .ax').length > 0), 'на графиках подписи сумм скрыты');
  await p.click('[data-tab=home]');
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
