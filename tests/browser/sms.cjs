// Проверка: «Вставить СМС от банка» в окне новой записи (номера карт и имена выдуманные).
// Запуск: NODE_PATH=/opt/node-tools/node_modules node tests/browser/sms.cjs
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
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem('family-budget-v1')));
  const clip = (t) => p.evaluate((x) => navigator.clipboard.writeText(x), t);
  await p.goto('http://localhost:8151/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'RUB'); await p.click('#save-settings'); await p.waitForSelector('.hero');
  const open = async () => { await p.click('[data-open-add], #fab, .fab').catch(() => {}); await p.waitForSelector('#add-dialog[open]'); };

  console.log('Покупка из буфера');
  await clip('Покупка на сумму 165,00 RUB по карте **1234 Баланс 3 019,48 RUB');
  await open();
  ok(await p.locator('#sms-btn').isVisible(), 'в новой записи есть кнопка «Вставить СМС»');
  await p.click('#sms-btn');
  await p.waitForFunction(() => document.getElementById('amount').value !== '');
  ok((await p.inputValue('#amount')) === '165', 'сумма 165 подставилась');
  ok(await p.locator('input[name=type][value=expense]').isChecked(), 'тип — трата');
  ok(/Трата: 165/.test(await p.innerText('#sms-hint')), 'подсказка говорит, что нашлось');
  await p.selectOption('#category', 'продукты'); await p.click('#save-btn');
  await p.waitForSelector('.entry');
  const e1 = (await store()).entries[0];
  ok(e1.amount === 16500 && e1.type === 'expense' && e1.category === 'продукты', 'запись: трата 165,00, продукты');

  console.log('Пополнение (доход) с именем');
  await clip('Перевод на карту *1234 от Иван И. зачислен, 150,00 RUB');
  await open(); await p.click('#sms-btn');
  await p.waitForFunction(() => document.getElementById('amount').value !== '');
  ok(await p.locator('input[name=type][value=income]').isChecked(), 'тип — доход');
  ok((await p.inputValue('#note')) === 'от Иван И.', 'в комментарии — от кого');
  await p.click('#save-btn'); await p.waitForFunction(() => document.querySelectorAll('.entry').length === 2);
  ok((await store()).entries.some((e) => e.type === 'income' && e.amount === 15000), 'доход 150,00 сохранён');

  console.log('Второе СМС на то же пополнение — предупреждение о дубле');
  await clip('Пополнение счета по карте Клевер ****1234, 150,00 RUB');
  await open(); await p.click('#sms-btn');
  await p.waitForFunction(() => document.getElementById('amount').value !== '');
  ok(/не дубль/.test(await p.innerText('#sms-hint')), 'приложение спрашивает: не дубль ли');
  await p.click('#cancel-btn');

  console.log('Наличные и «не СМС» в буфере');
  await clip('Наличные по карте **1234 на сумму 318,50 RUB Баланс 4 759,81 RUB');
  await open(); await p.click('#sms-btn');
  await p.waitForFunction(() => document.getElementById('amount').value !== '');
  ok((await p.inputValue('#note')) === 'Снятие наличных' && (await p.inputValue('#category')) === 'другое', 'наличные: комментарий и категория «другое»');
  await p.click('#cancel-btn');
  await clip('привет, как дела');
  await open(); await p.click('#sms-btn');
  await p.waitForSelector('#sms-text:not([hidden])');
  ok(/не СМС/.test(await p.innerText('#sms-hint')), 'чужой текст в буфере не принят, показано поле для вставки');
  await p.fill('#sms-text', 'Покупка по карте **1234 на сумму 27,34 RUB Баланс 2 819,22 RUB');
  ok((await p.inputValue('#amount')) === '27,34', 'вставка в поле тоже работает (27,34)');
  await p.click('#cancel-btn');

  console.log('Правка старой записи: блока СМС нет, а в новой он снова чистый');
  await p.click('.entry .grow'); await p.waitForSelector('#add-dialog[open]');
  ok(!(await p.locator('#sms-box').isVisible()), 'при правке блока СМС нет');
  await p.click('#cancel-btn'); await open();
  ok((await p.inputValue('#amount')) === '' && !(await p.locator('#sms-text').isVisible()), 'новая запись снова пустая');

  console.log('Исходящий перевод');
  await clip('Перевод на сумму 1,00 RUB по карте **1234 Баланс 2 014,08 RUB');
  await open(); await p.click('#sms-btn');
  await p.waitForFunction(() => document.getElementById('amount').value !== '');
  ok((await p.inputValue('#amount')) === '1' && (await p.inputValue('#note')) === 'Перевод' && await p.locator('input[name=type][value=expense]').isChecked(), 'перевод с карты: трата 1, комментарий «Перевод»');
  ok(/не трата/.test(await p.innerText('#sms-hint')), 'подсказка про перевод себе');
  await p.click('#cancel-btn');

  console.log('Ссылка из «Команд»: ?sms=…');
  const link = 'http://localhost:8151/?sms=' + encodeURIComponent('Покупка по карте **1234 на сумму 23,80 RUB Баланс 2 846,56 RUB');
  await p.goto(link); await p.waitForSelector('#add-dialog[open]');
  await p.waitForFunction(() => document.getElementById('amount').value !== '');
  ok((await p.inputValue('#amount')) === '23,8', 'по ссылке окно открылось с суммой 23,80');
  ok(!p.url().includes('sms='), 'текст СМС убран из адреса');
  ok((await store()).entries.length === 2, 'само ничего не сохранилось (ждёт вашего «Сохранить»)');
  await p.click('#cancel-btn');
  await p.goto('http://localhost:8151/?sms=' + encodeURIComponent('Ваш код 1234')); await p.waitForSelector('#add-dialog[open]');
  ok(/не понял/i.test(await p.innerText('#sms-hint')) && (await p.inputValue('#amount')) === '', 'непонятный текст: окно пустое, подсказка «не понял»');
  await p.click('#cancel-btn');

  console.log('Экран 320px без полос прокрутки');
  await p.setViewportSize({ width: 320, height: 640 });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= 320 && document.getElementById('add-dialog').scrollWidth <= document.getElementById('add-dialog').clientWidth), 'нет горизонтальной прокрутки');
  await p.screenshot({ path: '/tmp/claude-0/s/317812915011/scratchpad/sms-320.png' });
  ok(errors.length === 0, 'нет ошибок в консоли ' + errors.join('; '));
  await b.close(); server.close();
  console.log(failed ? `\nПРОВАЛОВ: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
