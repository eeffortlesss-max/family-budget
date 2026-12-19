// Проверка бюджета (категории, обязательные траты, валюты, лимиты) в настоящем браузере (локальное хранилище, без облака).
// Запуск: node tests/browser/budget.cjs   (нужен Playwright)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } });
});
let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.log('  ✗ ПРОВАЛ:', msg); } else console.log('  ✓', msg); };

(async () => {
  await new Promise((r) => server.listen(8142, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 375, height: 800 }, serviceWorkers: 'block' })).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/gstatic|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());

  // Нажать и ответить на окно prompt/confirm заданным текстом (undefined = «Отмена»/ОК по умолчанию)
  const answer = async (value, action) => {
    let seen = null;
    p.once('dialog', async (d) => { seen = d.message(); value === null ? await d.dismiss() : await d.accept(value); });
    await action();
    return seen;
  };
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem('family-budget-v1')));
  const text = (sel) => p.innerText(sel);
  const noOverflow = async (label) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `нет горизонтального скролла: ${label}`);
  const shopStats = async () => (await text('.shop-head')).replace(/\s+/g, ' ');

  await p.goto('http://localhost:8142/');
  await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB');
  await p.click('#save-settings');
  await p.waitForSelector('.hero');
  const heroText = async () => (await text('.hero')).replace(/\u00A0/g, ' ');

  await p.waitForFunction(() => /25,90/.test(document.querySelector('.rates')?.textContent.replace(/\u00A0/g, ' ') || ''));
  ok(true, 'цена А-95 25,90 подтянулась из fuel.json сама');
  console.log('Курс на Главной и категории');
  await p.waitForFunction(() => /16,35/.test(document.querySelector('.rates')?.textContent || ''));
  ok(/17,50/.test(await text('.rates')), 'на Главной сам подтянулся курс: официальный 16,10 + надбавка 0,25 = 16,35, евро 17,50');
  ok((await store()).settings.v2 === true, 'настройки переведены на новый набор (v2)');
  await p.click('[data-tab=budget]');
  const names = await p.$$eval('.cat .cat-head b', (els) => els.map((e) => e.textContent.replace('обязательно', '').trim()));
  ok(names.join('|') === 'аренда квартиры|оплата учебы|оплата связи|мия (кошка)|рассрочка микроволновка|продукты|транспорт|здоровье|одежда|развлечения|другое', 'категории: обязательные первыми: ' + names.join(', '));
  ok((await p.$$('.cat .tag')).length === 5, 'у пяти категорий метка «обязательно»');

  console.log('Обязательные траты вычитаются автоматически');
  await p.click('[data-tab=home]');
  await p.click('#add-btn');
  await p.click('#type-seg label:nth-child(2)');
  await p.fill('#amount', '10000');
  await p.click('#save-btn');
  await p.waitForSelector('.entry');
  ok(/9 600,16/.test(await heroText()), 'от дохода 10 000 вычтена рассрочка 399,84: осталось 9 600,16 (' + (await heroText()).replace(/\s+/g, ' ') + ')');
  await p.click('[data-tab=budget]');
  await p.fill('[data-mand-amount="аренда квартиры"]', '3000');
  await p.press('[data-mand-amount="аренда квартиры"]', 'Tab');
  await p.waitForTimeout(300);
  await p.click('[data-tab=home]');
  ok(/6 600,16/.test(await heroText()), 'после аренды 3000: осталось 6 600,16 (' + (await heroText()).replace(/\s+/g, ' ') + ')');

  console.log('Свой обязательный платёж и снятие галочки');
  await p.click('[data-tab=budget]');
  await p.click('[data-mand-toggle="транспорт"]');
  await p.waitForSelector('[data-mand-amount="транспорт"]');
  ok((await p.$$('.cat .tag')).length === 6, 'транспорт стал обязательным и поднялся наверх');
  await p.click('[data-mand-toggle="транспорт"]');
  await p.waitForSelector('[data-limit="транспорт"]');
  ok((await p.$$('.cat .tag')).length === 5, 'галочку сняли: снова обычная категория');

  console.log('Лимит: красная подсветка и уведомление');
  await p.fill('[data-limit="продукты"]', '100');
  await p.press('[data-limit="продукты"]', 'Tab');
  await p.waitForTimeout(300);
  await p.click('[data-tab=home]');
  await p.click('#add-btn');
  await p.fill('#amount', '85');
  await p.selectOption('#category', 'продукты');
  await p.click('#save-btn');
  await p.waitForSelector('.app-alert:not([hidden])');
  ok(/продукты.*85%/.test(await text('.app-alert')), 'всплыло уведомление «почти весь лимит (85%)»: ' + (await text('.app-alert')));
  await p.waitForSelector('.alert-card');
  ok((await p.$$('.alert-card')).length === 1, 'на Главной красный блок про лимиты');
  await p.click('[data-tab=budget]');
  ok((await p.$$('.cat.is-hot')).length === 1, 'карточка «продукты» подсвечена красным');

  console.log('Траты в долларах');
  await p.click('[data-tab=home]');
  await p.click('#add-btn');
  ok(!(await p.$eval('#amt-cur', (e) => e.hidden)), 'рядом с суммой есть выбор валюты');
  await p.selectOption('#amt-cur', 'USD');
  await p.fill('#amount', '6');
  const eq = (await text('#amount-eq')).replace(/\u00A0/g, ' ');
  ok(/98,10/.test(eq) && /16,35/.test(eq), 'под суммой видно пересчёт и курс: ' + eq);
  await p.selectOption('#category', 'здоровье');
  await p.click('#save-btn');
  await p.waitForFunction(() => /6 \$/.test(document.querySelector('.card.list').textContent.replace(/\u00A0/g, ' ')));
  const saved = (await store()).entries.find((x) => x.origCur === 'USD');
  ok(saved && saved.amount === 9810 && saved.origAmount === 600 && saved.rate === 1635, 'в базе: 98,10 PRB, 6 $ и курс сохранены');
  await p.click('.entry:has-text("здоровье")');
  ok((await p.inputValue('#amt-cur')) === 'USD' && (await p.inputValue('#amount')) === '6', 'при правке снова USD и 6');
  await p.selectOption('#amt-cur', 'PRB');
  await p.fill('#amount', '20');
  await p.click('#save-btn');
  await p.waitForTimeout(300);
  const fixed = (await store()).entries.find((x) => x.category === 'здоровье');
  ok(fixed.amount === 2000 && !fixed.origCur, 'после перевода в PRB пометка о долларах убрана');

  console.log('Копилка в долларах и курс в настройках');
  await p.click('#add-btn');
  await p.click('#type-seg label:nth-child(3)');
  await p.selectOption('#amt-cur', 'USD');
  await p.fill('#amount', '10');
  await p.click('#save-btn');
  await p.waitForTimeout(300);
  await p.click('[data-tab=savings]');
  ok(/10 \$/.test((await text('#view')).replace(/\u00A0/g, ' ')), 'в копилке видно «10 $»');
  await p.click('[data-tab=settings]');
  ok(/каждый день/.test(await text('.auto-line')), 'в настройках написано, что курс обновляется сам');
  await p.click('details.manual > summary');
  await p.uncheck('#set-rates-auto');
  await p.fill('#set-usd', '16,35');
  await p.fill('#set-eur', '17,80');
  await p.fill('#set-a95', '21,50');
  await p.click('#save-rates');
  await p.waitForTimeout(300);
  await p.click('[data-tab=home]');
  const strip = (await text('.rates')).replace(/\u00A0/g, ' ');
  ok(/17,80/.test(strip) && /25,90/.test(strip) && /16,35/.test(strip), 'автоматический курс выключен: свой 16,35 и 17,80, а бензин сам 25,90 (не вписанные 21,50): ' + strip.replace(/\s+/g, ' '));
  await p.click('#add-btn');
  ok((await p.$$eval('#amt-cur option', (o) => o.map((x) => x.value))).join() === 'PRB,USD,EUR', 'в списке валют появился евро');
  await p.click('#cancel-btn');

  console.log(errors.length ? 'Ошибки в консоли:\n' + errors.join('\n') : 'Ошибок в консоли: нет');
  if (errors.length) failed++;
  await b.close(); server.close();
  console.log(failed ? `\nПРОВАЛЕНО: ${failed}` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
