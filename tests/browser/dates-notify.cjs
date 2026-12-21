// Уведомления второй половинке («Вдвоём»): имя подписки, кому и что отправляется, выключение, проверка, сбой связи.
// Облако подменено «облаком в памяти» (как в food-cloud.cjs), запросы к ntfy.sh перехватываются: в интернет ничего не уходит.
// Запуск: NODE_PATH=/opt/node-tools/node_modules node tests/browser/dates-notify.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } }); });
// Берём «облако в памяти» из теста продуктов, чтобы не копировать
const src = fs.readFileSync(path.join(__dirname, 'food-cloud.cjs'), 'utf8');
const FAKE = eval('(' + src.slice(src.indexOf('const FAKE = ') + 13, src.indexOf('\nlet failed')).trim().replace(/;$/, '') + ')');
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('  ✗ ПРОВАЛ:', m); } else console.log('  ✓', m); };
const topic = (code, name) => 'fbd-' + crypto.createHash('sha256').update(`${code}|${name}`).digest('hex').slice(0, 20);

(async () => {
  await new Promise((r) => server.listen(8172, r));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8172' }).catch(() => {});
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });
  p.on('dialog', (d) => d.accept());
  await p.route('https://www.gstatic.com/firebasejs/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE[r.request().url().split('/').pop()] }));
  const sent = []; let ntfyDown = false;
  await p.route('https://ntfy.sh/**', (r) => {
    if (ntfyDown) return r.abort();
    sent.push(JSON.parse(r.request().postData() || '{}'));
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' });
  });
  const items = () => p.evaluate(() => Object.values((globalThis.__fs ? globalThis.__fs.db['families/FAM1/meta/dates'] : null)?.items || {}));
  const closed = () => p.waitForFunction(() => !document.getElementById('date-dialog').open);
  const openDlg = () => p.waitForSelector('#date-dialog[open]');
  async function addIdea(title, price) {
    await p.click('[data-date=new]'); await openDlg();
    await p.fill('#d-title', title); await p.fill('#d-price', price);
    await p.click('[data-sheet-date=save-idea]'); await closed();
  }

  await p.goto('http://localhost:8172/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');
  const names = await p.evaluate(() => JSON.parse(localStorage.getItem('fake-db'))['families/FAM1/meta/settings']?.who || ['Я', 'Вторая половинка']);
  await p.click('[data-tab=savings]'); await p.click('[data-sview=dates]'); await p.waitForSelector('.card.empty');

  console.log('Пока неизвестно, чей телефон');
  await addIdea('Первая идея', '10');
  ok(sent.length === 0, 'пока имя не выбрано, ничего не отправляется');
  ok(await p.locator('.notify').count() === 0, 'карточки уведомлений ещё нет');

  console.log('Выбираем «это мой телефон»');
  await p.click('[data-date=me][data-v="0"]');
  await p.waitForSelector('.notify');
  ok(true, 'появилась карточка «Уведомления на телефон»');
  const me = names[0], other = names[1];
  const shown = await p.innerText('.notify .code').catch(() => ''); await p.click('.notify summary'); await p.waitForSelector('.notify .code');
  const myTopic = await p.innerText('.notify .code');
  ok(myTopic === topic('FAM1', me), 'имя подписки считается из кода семьи и моего имени');
  ok(myTopic !== topic('FAM1', other), 'у второй половинки имя подписки другое');
  ok(/^fbd-[0-9a-f]{20}$/.test(myTopic), 'имя подписки без пробелов и русских букв');
  ok((await p.getAttribute('.date-link', 'href')) === `ntfy://ntfy.sh/${myTopic}`, 'кнопка «Подключить уведомления» ведёт в приложение ntfy');
  ok(await p.locator('#d-notify').isChecked(), 'галочка «Сообщать второй половинке» включена');
  await p.screenshot({ path: process.env.SHOTS ? path.join(process.env.SHOTS, '15-notify-390.png') : '/dev/null' }).catch(() => {});

  console.log('Новая идея -> уведомление второй половинке');
  await addIdea('Парк у реки', '500');
  await p.waitForFunction(() => true); await p.waitForTimeout(200);
  ok(sent.length === 1, 'ушло одно уведомление');
  const n1 = sent[0] || {};
  ok(n1.topic === topic('FAM1', other), 'адресовано второй половинке, а не мне');
  ok(n1.title.includes(me) && n1.message.includes('Парк у реки'), `текст: «${n1.title}» / «${n1.message}»`);
  ok(!/500/.test(JSON.stringify(n1)), 'цены в уведомлении нет');
  ok(/^http/.test(n1.click || ''), 'нажатие на уведомление открывает приложение');

  console.log('«Идём!» -> уведомление');
  await p.click('.date-cta'); await openDlg(); await p.waitForSelector('.pick-card');
  const offered = await p.innerText('.pick-card .mid');
  await p.click('[data-sheet-date=go]'); await closed(); await p.waitForTimeout(300);
  ok(sent.length === 2 && sent[1].topic === topic('FAM1', other) && /предлагает/.test(sent[1].title) && sent[1].message.includes(offered), `ушло: «${(sent[1] || {}).title}» — «${(sent[1] || {}).message}»`);

  console.log('Правка идеи ничего не отправляет');
  await p.locator('.date-row').first().click(); await openDlg();
  await p.click('[data-sheet-date=edit]'); await p.fill('#d-note', 'заметка'); await p.click('[data-sheet-date=save-idea]'); await closed(); await p.waitForTimeout(200);
  ok(sent.length === 2, 'после правки новых уведомлений нет');

  console.log('Проверка и выключатель');
  await p.click('[data-date=ntfy-test]'); await p.waitForTimeout(300);
  ok(sent.length === 3 && sent[2].topic === myTopic && /проверка/.test(sent[2].title), '«Проверить» шлёт сообщение мне самому');
  ok(/отправлено/.test(await p.innerText('.toast')), 'видно «Пробное уведомление отправлено»');
  await p.uncheck('#d-notify');
  await addIdea('Тихая идея', '');
  await p.click('.date-cta'); await openDlg(); await p.click('[data-sheet-date=go]'); await closed(); await p.waitForTimeout(300);
  ok(sent.length === 3, 'с выключенной галочкой уведомления не уходят');
  await p.click('[data-date=ntfy-test]'); await p.waitForTimeout(300);
  ok(sent.length === 4, 'но «Проверить» всё равно работает');
  ok(await p.evaluate(() => localStorage.getItem('dates-notify')) === '0', 'выбор галочки помнится');
  await p.check('#d-notify');

  console.log('Нет связи с ntfy.sh');
  ntfyDown = true;
  await addIdea('Идея без связи', '');
  ok(await p.locator('.date-row', { hasText: 'Идея без связи' }).count() === 1, 'идея всё равно добавилась');
  await p.click('[data-date=ntfy-test]'); await p.waitForTimeout(300);
  ok(/Не получилось/.test(await p.innerText('.toast')), 'при ошибке «Проверить» честно говорит «Не получилось отправить»');
  ntfyDown = false;

  console.log('Узкий экран 320 px');
  await p.setViewportSize({ width: 320, height: 800 });
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll('.notify *')].every((e) => e.getBoundingClientRect().right <= window.innerWidth + 1)), 'карточка уведомлений ничего не выпирает');
  await p.setViewportSize({ width: 390, height: 844 });

  console.log('Версия «только на этом телефоне»: ничего не отправляется');
  const p2 = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  p2.on('dialog', (d) => d.accept());
  await p2.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p2.route('https://www.gstatic.com/**', (r) => r.abort());
  let leaked = 0; await p2.route('https://ntfy.sh/**', (r) => { leaked++; r.abort(); });
  await p2.goto('http://localhost:8172/'); await p2.waitForSelector('#set-currency');
  await p2.selectOption('#set-currency', 'PRB'); await p2.click('#save-settings'); await p2.waitForSelector('.hero');
  await p2.click('[data-tab=savings]'); await p2.click('[data-sview=dates]'); await p2.waitForSelector('.card.empty');
  await p2.click('[data-date=new]'); await p2.fill('#d-title', 'Локальная'); await p2.click('[data-sheet-date=save-idea]'); await p2.waitForSelector('.date-row');
  await p2.click('[data-date=me][data-v="0"]'); await p2.waitForTimeout(300);
  await p2.click('.date-cta'); await p2.waitForSelector('.pick-card'); await p2.click('[data-sheet-date=go]'); await p2.waitForTimeout(300);
  ok(leaked === 0 && await p2.locator('.notify').count() === 0, 'без облака нет ни карточки, ни запросов к ntfy.sh');

  ok(errors.length === 0, 'ошибок в консоли нет' + (errors.length ? ': ' + errors[0] : ''));
  await b.close(); server.close();
  console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
