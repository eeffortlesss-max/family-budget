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
  const openCat = async (name) => { const d = await p.$(`details[data-cat="${name}"]`); if (!(await d.evaluate((e) => e.open))) await p.click(`summary[data-cat-sum="${name}"]`); };
  const heroText = async () => (await text('.hero')).replace(/\u00A0/g, ' ');

  // Цену бензина бот меняет раз в час, поэтому ждём ту, что сейчас лежит в fuel.json (а не зашитую в тест)
  const FUEL = (JSON.parse(fs.readFileSync(path.join(root, 'fuel.json'), 'utf8')).a95 / 100).toFixed(2).replace('.', ',');
  await p.waitForFunction((f) => new RegExp(f).test(document.querySelector('.rates-card')?.textContent.replace(/\u00A0/g, ' ') || ''), FUEL);
  ok(true, `цена А-95 ${FUEL} подтянулась из fuel.json сама`);
  console.log('Курс на Главной и категории');
  await p.waitForFunction(() => /16,35/.test(document.querySelector('.rates-card')?.textContent || ''));
  // Евро бот тоже меняет, поэтому берём текущий из rates.json: официальный + надбавка 0,25
  const EUR = ((JSON.parse(fs.readFileSync(path.join(root, 'rates.json'), 'utf8')).EUR + 25) / 100).toFixed(2).replace('.', ',');
  ok(new RegExp(EUR).test(await text('.rates-card')), `на Главной сам подтянулся курс: официальный 16,10 + надбавка 0,25 = 16,35, евро ${EUR}`);
  ok((await store()).settings.v2 === true, 'настройки переведены на новый набор (v2)');
  await p.click('[data-tab=budget]');
  const names = await p.$$eval('.cat-row .cr-name', (els) => els.map((e) => e.textContent.replace('обязательно', '').trim()));
  ok(names.join('|') === 'аренда квартиры|оплата учебы|оплата связи|мия (кошка)|рассрочка микроволновка|коммуналка|продукты|транспорт|здоровье|одежда|развлечения|другое', 'категории: обязательные первыми: ' + names.join(', '));
  ok((await p.$$('.cat-row.is-mand')).length === 5, 'пять категорий в группе «Обязательные»');

  console.log('Обязательные траты вычитаются автоматически');
  await p.click('[data-tab=home]');
  await p.click('#add-btn');
  await p.click('#type-seg label:nth-child(2)');
  await p.fill('#amount', '10000');
  await p.click('#save-btn');
  await p.waitForSelector('.entry');
  ok(/9 600,16/.test(await heroText()), 'от дохода 10 000 вычтена рассрочка 399,84: осталось 9 600,16 (' + (await heroText()).replace(/\s+/g, ' ') + ')');
  await p.click('[data-tab=budget]');
  await openCat('аренда квартиры');
  await p.fill('[data-mand-amount="аренда квартиры"]', '3000');
  await p.press('[data-mand-amount="аренда квартиры"]', 'Tab');
  await p.waitForTimeout(300);
  await p.click('[data-tab=home]');
  ok(/6 600,16/.test(await heroText()), 'после аренды 3000: осталось 6 600,16 (' + (await heroText()).replace(/\s+/g, ' ') + ')');

  console.log('Свой обязательный платёж и снятие галочки');
  await p.click('[data-tab=budget]');
  await openCat('транспорт');
  await p.click('[data-mand-toggle="транспорт"]');
  await p.waitForSelector('[data-mand-amount="транспорт"]');
  ok((await p.$$('.cat-row.is-mand')).length === 6, 'транспорт стал обязательным и поднялся наверх');
  await p.click('[data-mand-toggle="транспорт"]');
  await p.waitForSelector('[data-limit="транспорт"]');
  ok((await p.$$('.cat-row.is-mand')).length === 5, 'галочку сняли: снова обычная категория');

  console.log('Лимит: красная подсветка и уведомление');
  await openCat('продукты');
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
  ok((await p.$$('.cat-row.is-hot')).length === 1, 'карточка «продукты» подсвечена красным');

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
  await p.waitForFunction(() => /6 USD/.test(document.querySelector('.card.list').textContent.replace(/\u00A0/g, ' ')));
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
  ok(/10 USD/.test((await text('#view')).replace(/\u00A0/g, ' ')), 'в копилке видно «10 USD»');
  await p.click('[data-tab=settings]');
  ok(/раз в час/.test(await text('.auto-line')), 'в настройках написано, что курс обновляется сам');
  await p.click('details.manual > summary');
  await p.uncheck('#set-rates-auto');
  await p.fill('#set-usd', '16,35');
  await p.fill('#set-eur', '17,80');
  await p.fill('#set-a95', '21,50');
  await p.click('#save-rates');
  await p.waitForTimeout(300);
  await p.click('[data-tab=home]');
  const strip = (await text('.rates-card')).replace(/\u00A0/g, ' ');
  ok(/17,80/.test(strip) && new RegExp(FUEL).test(strip) && /16,35/.test(strip), 'автоматический курс выключен: свой 16,35 и 17,80, а бензин сам ' + FUEL + ' (не вписанные 21,50): ' + strip.replace(/\s+/g, ' '));
  await p.click('#add-btn');
  ok((await p.$$eval('#amt-cur option', (o) => o.map((x) => x.value))).join() === 'PRB,USD,EUR', 'в списке валют появился евро');
  await p.click('#cancel-btn');

  console.log('Оформления, компактный бюджет, клавиатура при смене типа');
  const fabCss = await p.$eval('#add-btn', (e) => { const c = getComputedStyle(e); return { img: c.backgroundImage, anim: getComputedStyle(e, '::before').content }; });
  ok(fabCss.img === 'none' && fabCss.anim === 'none', 'кнопка «+» плоская: без градиента-глянца и без кольца');
  await p.click('#add-btn', { noWaitAfter: true });
  ok(await p.evaluate(() => document.getElementById('add-btn').classList.contains('go')), 'при нажатии крестик запускает анимацию');
  await p.waitForSelector('#add-dialog[open]'); await p.click('#cancel-btn');
  ok(/maximum-scale=1/.test(await p.$eval('meta[name=viewport]', (m) => m.content)) && (await p.evaluate(() => getComputedStyle(document.documentElement).touchAction)) === 'manipulation', 'увеличение двойным нажатием выключено');
  await p.click('[data-tab=settings]');
  const designs = await p.$$eval('.design-opt', (b) => b.map((x) => x.dataset.design));
  ok(designs.join() === 'matcha,graphite,sakura,winter', 'четыре оформления (лес, сияние, океан, зима): ' + designs.join());
  const bgs = new Set();
  for (const d of designs) {
    await p.click(`.design-opt[data-design=${d}]`);
    bgs.add(await p.evaluate(() => getComputedStyle(document.body).backgroundColor));
    ok((await p.evaluate(() => document.documentElement.dataset.design)) === d && (await p.evaluate(() => localStorage.getItem('design'))) === d, 'оформление «' + d + '» включается и запоминается');
  }
  ok(bgs.size === 4, 'у четырёх оформлений разный фон: ' + [...bgs].join(' | '));
  await p.click(".design-opt[data-design=graphite]");
  await p.click('[data-tab=budget]');
  await p.evaluate(() => { document.querySelectorAll('.cat-row[open]').forEach((d) => d.removeAttribute('open')); scrollTo(0, 0); });
  await p.waitForTimeout(100);
  await p.screenshot({path:'/tmp/claude-0/s/079361277099/scratchpad/t-budget.png'});
  const visible = await p.$$eval('.cat-row', (rows) => rows.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight - 70; }).length);
  ok(visible >= 5, 'в «Бюджете» на экране помещается минимум 5 категорий сразу: ' + visible);
  // значки: у каждой категории свой, понятный
  await p.evaluate(() => { document.querySelectorAll('.cat-row[open]').forEach((d) => d.removeAttribute('open')); });
  const icons = await p.$$eval('.cat-row', (rows) => Object.fromEntries(rows.map((r) => [r.dataset.cat, r.querySelector('.ico svg').innerHTML])));
  ok(new Set(Object.values(icons)).size === Object.keys(icons).length && Object.keys(icons).length === 12, 'у всех 12 категорий разные значки');
  ok(icons['оплата учебы'].includes('M12 7v14'), 'учёба — учебник');
  ok(icons['аренда квартиры'].includes('M15 21v-8'), 'аренда — домик');
  ok(icons['мия (кошка)'].includes('M12 5c.67'), 'Мия — кошка');
  ok(icons['рассрочка микроволновка'].includes('rx="2"') && icons['рассрочка микроволновка'].includes('M18 8v7'), 'рассрочка — микроволновка');
  // окно «+»: страница под ним закреплена и после закрытия возвращается на то же место
  await p.evaluate(() => scrollTo(0, 200));
  await p.click('#add-btn');
  await p.waitForSelector('#add-dialog[open]');
  ok(await p.evaluate(() => document.body.classList.contains('locked') && document.body.style.top === '-200px'), 'пока окно открыто, страница под ним закреплена');
  await p.click('#cancel-btn');
  await p.waitForTimeout(100);
  ok(await p.evaluate(() => !document.body.classList.contains('locked') && Math.abs(scrollY - 200) <= 1), 'после закрытия страница на прежнем месте');
  await p.click('[data-tab=home]');
  await p.click('#add-btn');
  await p.focus('#amount');
  await p.fill('#amount', '5');
  await p.click('#type-seg label:nth-child(2)');
  ok(await p.evaluate(() => document.activeElement.id === 'amount'), 'после выбора «Доход» фокус остался в сумме (клавиатура не закрылась)');
  await p.click('#type-seg label:nth-child(3)');
  ok(await p.evaluate(() => document.activeElement.id === 'amount') && (await p.inputValue('#amount')) === '5', 'и после «Накопление» тоже, сумма не пропала');
  const opts = await p.$$eval('#amt-cur option', (o) => o.map((x) => x.textContent));
  ok(opts.join() === 'PRB,USD,EUR', 'в списке валют просто коды без знаков: ' + opts.join());
  const dateBox = await p.$eval('#date', (e) => { const r = e.getBoundingClientRect(), d = document.getElementById('add-form').getBoundingClientRect(); return r.right <= d.right + 1; });
  ok(dateBox, 'поле даты не вылезает за окно');
  await p.click('#cancel-btn');

  // ---- Динамика по месяцам ----
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('family-budget-v1')); const now = new Date();
    const mk = (back) => { const x = new Date(now.getFullYear(), now.getMonth() - back, 10); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-10`; };
    const inc = [900000, 1400000, 700000, 1100000, 1000000, 1300000];
    inc.forEach((v, i) => {
      d.entries.push({ id: 'dyn-i' + i, type: 'income', amount: v, category: 'зарплата', who: '', date: mk(i), createdAt: 1 });
      d.entries.push({ id: 'dyn-e' + i, type: 'expense', amount: 500000 + i * 90000, category: 'продукты', who: '', date: mk(i), createdAt: 1 });
    });
    localStorage.setItem('family-budget-v1', JSON.stringify(d));
  });
  await p.reload(); await p.click('[data-tab=budget]'); await p.click('[data-bview=dyn]');
  const svgs = await p.$$eval('#view svg.chart', (a) => a.map((x) => x.querySelectorAll('rect').length));
  ok(svgs.length === 2 && svgs[0] === 12 && svgs[1] === 6, 'два графика: доход/расход (12 колонок) и остаток (6): ' + svgs.join());
  const txt = await p.$eval('#view .analysis', (e) => e.textContent);
  ok(/Доход меняется/.test(txt) && /Лучший месяц/.test(txt) && /Больше всего уходит/.test(txt), 'анализ периода показывает разные зарплаты, лучший месяц, главные категории');
  await p.click('[data-dyn="3"]');
  ok((await p.$$eval('#view svg.chart:first-of-type rect, #view svg.chart rect', (a) => a.length)) > 0 && /Анализ за 3 мес/.test(await p.$eval('#view', (e) => e.textContent)), 'период 3 месяца переключается');
  await p.screenshot({ path: '/tmp/claude-0/s/079361277099/scratchpad/t-dyn.png', fullPage: true });
  await p.click('[data-bview=cats]');

  console.log(errors.length ? 'Ошибки в консоли:\n' + errors.join('\n') : 'Ошибок в консоли: нет');
  if (errors.length) failed++;
  await b.close(); server.close();
  console.log(failed ? `\nПРОВАЛЕНО: ${failed}` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
