// Проверка «Вдвоём»: добавить идею, «Что делаем в субботу?», отметка «Были» с оценкой и фото,
// фильтры, расход в бюджет, режим «инкогнито», удаление свайпом, узкий экран 320 px, все четыре темы.
// Запуск: NODE_PATH=/opt/node-tools/node_modules node tests/browser/dates.cjs
// Скриншоты: SHOTS=/папка NODE_PATH=... node tests/browser/dates.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } }); });
let failed = 0;
const ok = (c, m) => { if (!c) { failed++; console.log('  ✗ ПРОВАЛ:', m); } else console.log('  ✓', m); };
const SHOTS = process.env.SHOTS;

(async () => {
  await new Promise((r) => server.listen(8160, r));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem('family-budget-v1')));
  const items = async () => (await store()).meta?.dates?.items || {};
  const idOf = async (title) => Object.entries(await items()).find(([, v]) => v.title === title)?.[0];
  const rows = () => p.locator('.date-row');
  const shot = async (name) => { if (SHOTS) await p.waitForTimeout(400); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const closed = () => p.waitForFunction(() => !document.getElementById('date-dialog').open);
  const openDlg = () => p.waitForSelector('#date-dialog[open]');

  async function addIdea(title, where, price, cat, note = '') {
    await p.click('[data-date=new]'); await openDlg();
    await p.fill('#d-title', title); await p.fill('#d-where', where); await p.fill('#d-price', price); await p.fill('#d-note', note);
    await p.click(`[data-sheet-date=cat][data-v=${cat}]`);
    await p.click('[data-sheet-date=save-idea]'); await closed();
  }

  await p.goto('http://localhost:8160/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');

  console.log('Вход и пустое состояние');
  await p.click('[data-tab=savings]');
  ok(await p.locator('[data-tab]').count() === 5, 'внизу по-прежнему 5 вкладок');
  ok(await p.locator('.savings').count() === 1, 'в «Копилке» по умолчанию копилка');
  await p.click('[data-sview=dates]');
  await p.waitForSelector('.card.empty');
  ok(/Пока нет идей/.test(await p.innerText('main')), 'пустое состояние с подсказкой');
  ok(await p.locator('[data-date=new]', { hasText: 'Добавить первую идею' }).count() === 1, 'есть кнопка «Добавить первую идею»');
  ok(await p.locator('#add-btn').isHidden(), 'плавающий «+» на этом экране скрыт');
  await shot('01-empty-390');

  console.log('Добавление идей');
  await addIdea('Парк у реки', 'набережная', '0', 'nature', 'https://example.com/park');
  await addIdea('Кафе-мороженое', 'центр', '30', 'food');
  await addIdea('Кино', 'кинотеатр', '120', 'cinema');
  await addIdea('Вечер дома', '', '', 'home');
  ok(await rows().count() === 4, 'в списке четыре идеи');
  const it = await items();
  const park = it[await idOf('Парк у реки')];
  ok(park.price === 0 && park.cat === 'nature', 'бесплатная идея хранится с ценой 0 и категорией');
  ok(it[await idOf('Кафе-мороженое')].price === 3000, 'цена хранится в копейках (30 -> 3000)');
  ok(it[await idOf('Вечер дома')].price === null, 'пустая цена = «не знаем» (null)');
  ok(/бесплатно/.test(await rows().filter({ hasText: 'Парк у реки' }).innerText()), 'у бесплатной идеи видно «бесплатно»');
  ok((await p.innerText('main')).indexOf('Вечер дома') < (await p.innerText('main')).indexOf('Парк у реки'), 'новые идеи выше старых');
  await shot('02-list-390');

  console.log('Проверка полей');
  await p.click('[data-date=new]'); await openDlg();
  await p.click('[data-sheet-date=save-idea]');
  ok(/Напишите название/.test(await p.innerText('#d-error')), 'пустое название — понятная подсказка');
  await p.fill('#d-title', 'Тест'); await p.fill('#d-price', 'abc'); await p.click('[data-sheet-date=save-idea]');
  ok(/Цена/.test(await p.innerText('#d-error')), 'кривая цена — понятная подсказка');
  await p.click('[data-sheet-date=close]'); await closed();
  ok(await rows().count() === 4, 'после отмены новая идея не появилась');

  console.log('Правка идеи');
  await rows().filter({ hasText: 'Вечер дома' }).click(); await openDlg();
  await p.click('[data-sheet-date=edit]');
  await p.fill('#d-price', '15'); await p.click('[data-sheet-date=save-idea]'); await closed();
  ok((await items())[await idOf('Вечер дома')].price === 1500, 'цена изменилась');

  console.log('«Что делаем в субботу?»');
  await p.click('.date-cta'); await openDlg();
  await p.waitForSelector('.pick-card');
  const first = await p.innerText('.pick-card .mid');
  ok(!!first, `показана идея «${first}»`);
  await shot('03-pick-390');
  await p.click('[data-sheet-date=again]');
  await p.waitForFunction((t) => document.querySelector('.pick-card .mid').innerText !== t, first);
  const second = await p.innerText('.pick-card .mid');
  ok(second !== first, `«Другую» дала другую идею («${second}»)`);
  await p.click('[data-sheet-date=go]'); await closed();
  const exp = await p.evaluate(() => { const d = new Date(); const add = (6 - d.getDay() + 7) % 7; d.setDate(d.getDate() + add); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const planned = Object.values(await items()).filter((v) => v.planned);
  ok(planned.length === 1 && planned[0].title === second && planned[0].planned === exp, `«Идём!» поставило дату ближайшей субботы (${exp})`);
  ok(/Идём/.test(await rows().filter({ hasText: second }).innerText()), 'в списке у идеи видна дата плана');
  ok((await p.innerText('main')).indexOf(second) < (await p.innerText('main')).indexOf('Парк у реки') || second === 'Парк у реки', 'запланированная идея поднята вверх');

  console.log('Отметка «Были»: дата, оценка, отзыв, фото');
  await rows().filter({ hasText: 'Кино' }).click(); await openDlg();
  await p.click('[data-sheet-date=been]');
  await p.waitForSelector('#d-file', { state: 'attached' });
  await p.click('.heart[data-v="4"]');
  ok(await p.locator('.heart.on').count() === 4, 'нажали четвёртое сердечко — закрашены четыре');
  await p.fill('#d-review', 'Фильм понравился');
  await p.fill('#d-date', '2026-01-10');
  // Большая картинка 2000×1500: после сжатия должна стать 800×600
  const big = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 2000; c.height = 1500; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 2000, 1500); gr.addColorStop(0, '#f60'); gr.addColorStop(1, '#06f'); g.fillStyle = gr; g.fillRect(0, 0, 2000, 1500); for (let i = 0; i < 300; i++) { g.fillStyle = `hsl(${i * 7} 80% 50%)`; g.fillRect((i * 37) % 2000, (i * 53) % 1500, 80, 80); } return c.toDataURL('image/jpeg', 0.95).split(',')[1]; });
  await p.setInputFiles('#d-file', { name: 'big.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(big, 'base64') });
  await p.waitForSelector('#d-photo-img:not([hidden])');
  ok(await p.evaluate(() => { const i = document.getElementById('d-photo-img'); return i.naturalWidth === 800 && i.naturalHeight === 600; }), 'фото сжато до 800×600');
  await shot('04-been-390');
  await p.click('[data-sheet-date=save-been]'); await closed();
  const kinoId = await idOf('Кино');
  const kino = (await items())[kinoId];
  ok(kino.visited === '2026-01-10' && kino.rating === 4 && kino.review === 'Фильм понравился' && kino.hasPhoto === true, 'дата, оценка, отзыв и метка фото сохранены');
  const photo = (await store()).meta[`date-photo-${kinoId}`];
  ok(photo && /^data:image\/jpeg;base64,/.test(photo.data), 'фото лежит отдельным ключом как JPEG-текст');
  ok(photo.data.length < 250000, `фото маленькое (${Math.round(photo.data.length / 1024)} КБ текста)`);
  ok(!JSON.stringify((await store()).meta.dates).includes('base64'), 'главный документ фото не содержит');
  const kinoRow = rows().filter({ hasText: 'Кино' });
  ok(await kinoRow.locator('.hearts span.on').count() === 4, 'в списке у места четыре сердечка');
  ok(await kinoRow.locator('.has-photo').count() === 1, 'в списке виден значок фото');
  ok(/Были 10 янв/.test(await kinoRow.innerText()), 'в списке видно «Были 10 янв»');
  const texts = await rows().allInnerTexts();
  ok(texts[texts.length - 1].includes('Кино'), 'места, где были, ушли вниз списка');

  console.log('Карточка места с фото и расход в бюджет');
  await kinoRow.click(); await openDlg();
  await p.waitForSelector('#d-photo-img:not([hidden])');
  ok(true, 'фото открылось в карточке');
  await shot('05-view-390');
  await p.click('[data-sheet-date=expense]');
  await p.waitForSelector('#d-sum');
  ok((await p.inputValue('#d-sum')) === '120', 'в окне расхода подставлена примерная цена места');
  ok(/развлеч/.test(await p.inputValue('#d-expcat')), 'категория по умолчанию — «развлечения»');
  await p.fill('#d-sum', '0'); await p.click('[data-sheet-date=save-expense]');
  ok(/больше нуля/.test(await p.innerText('#d-error')) && (await store()).entries.length === 0, 'нулевая сумма не принимается');
  await p.fill('#d-sum', '150'); await p.selectOption('#d-expcat', 'другое');
  ok(await p.locator('#d-error').isHidden(), 'после исправления суммы красная ошибка пропала');
  await shot('05b-expense-390');
  await p.click('[data-sheet-date=save-expense]');
  await closed();
  await rows().filter({ hasText: 'Кино' }).click(); await openDlg();
  await p.waitForSelector('.spent');
  let entries = (await store()).entries;
  ok(entries.length === 1 && entries[0].amount === 15000 && entries[0].category === 'другое' && entries[0].note === 'Кино' && entries[0].type === 'expense' && entries[0].date === '2026-01-10', 'трата на фактическую сумму (150, не 120) в выбранной категории, с названием и датой «были»');
  ok(await p.locator('[data-sheet-date=expense]').count() === 0, 'кнопка «Записать расход» исчезла, повторно не создать');
  // Расход удалили в бюджете: в «Вдвоём» снова можно записать
  await p.click('[data-sheet-date=close]'); await closed();
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('family-budget-v1')); d.entries = []; localStorage.setItem('family-budget-v1', JSON.stringify(d)); });
  await p.reload(); await p.waitForSelector('.hero'); await p.click('[data-tab=savings]'); await p.click('[data-sview=dates]'); await p.waitForSelector('.date-row');
  await rows().filter({ hasText: 'Кино' }).click(); await openDlg();
  await p.waitForSelector('[data-sheet-date=expense]');
  ok(await p.locator('.spent').count() === 0, 'запись расхода удалили в бюджете — кнопка «Записать расход» вернулась');
  await p.click('[data-sheet-date=expense]'); await p.waitForSelector('#d-sum');
  await p.fill('#d-sum', '150'); await p.click('[data-sheet-date=save-expense]'); await closed();
  ok((await store()).entries.length === 1, 'расход записан заново (одна запись)');
  await p.click('[data-tab=budget]'); await p.waitForSelector('[data-bview]');
  await p.click('[data-tab=savings]');
  ok(await p.locator('.date-row').count() === 4, 'после перехода на другие вкладки идеи на месте');
  ok((await store()).entries.length === 1, 'в бюджете одна трата');
  // кнопки расхода нет у бесплатного места
  await p.click('[data-sview=dates]').catch(() => {});

  console.log('Фильтры');
  ok(await p.evaluate(() => { const t = [...document.querySelectorAll('.date-pills .chip-btn')].map((b) => b.getBoundingClientRect().top); return Math.max(...t) - Math.min(...t) < 4; }), 'таблетки-фильтры стоят в одну строку');
  const pill = (k) => p.click(`[data-date=filter][data-v=${k}]`);
  const titles = async () => (await rows().allInnerTexts()).map((t) => t.split('\n')[0]);
  await pill('want'); ok((await rows().count()) === 3, '«Хочу»: 3 идеи без отметки «были»');
  await pill('been'); ok((await titles()).join() === 'Кино', '«Были»: только Кино');
  await pill('free'); ok((await titles()).join() === 'Парк у реки', '«Бесплатно»: только с ценой 0 (идея без цены не считается)');
  await pill('cheap');
  ok(await p.evaluate(() => { const b = document.querySelector('.date-pills'); const r = b.querySelector('.on').getBoundingClientRect(); const c = b.getBoundingClientRect(); return r.left >= c.left - 1 && r.right <= c.right + 1; }), 'выбранная таблетка «Дёшево» видна целиком');
  ok((await titles()).sort().join() === 'Вечер дома,Кафе-мороженое,Парк у реки', '«Дёшево» (до 50): бесплатное, 30 и 15, но не 120');
  ok(await p.locator('#d-limit').count() === 1, 'видно поле «Считать дёшевым до»');
  await p.fill('#d-limit', '200'); await p.press('#d-limit', 'Tab');
  await p.waitForFunction(() => document.querySelectorAll('.date-row').length === 4 - 1 || document.querySelectorAll('.date-row').length === 4);
  ok((await titles()).includes('Кино'), 'после «до 200» Кино (120) тоже дёшево');
  ok((await store()).meta.dates.cheapLimit === 20000, 'порог «дёшево» сохранён общим для двоих (в документе)');
  await p.fill('#d-limit', 'abc'); await p.press('#d-limit', 'Tab');
  ok((await p.inputValue('#d-limit')) === '200', 'мусор в пороге не принимается — остаётся прежнее');
  await shot('06-cheap-390');
  await pill('all');
  ok((await rows().count()) === 4, '«Все»: снова 4 идеи');

  console.log('Режим «инкогнито» не касается блока «Вдвоём»');
  await p.click('.eye');
  ok(await p.evaluate(() => document.body.classList.contains('incognito')), 'режим «инкогнито» включён');
  const shown = await p.innerText('main');
  ok(/120/.test(shown) && /30/.test(shown) && !/••••/.test(shown), 'цены в списке «Вдвоём» видны, точек «••••» нет');
  ok(/бесплатно/.test(shown), 'слово «бесплатно» на месте');
  await shot('14-incognito-dates-390');
  await rows().filter({ hasText: 'Кино' }).click(); await openDlg();
  ok(/120/.test(await p.innerText('#date-sheet')) && !/••••/.test(await p.innerText('#date-sheet')), 'в карточке места цена видна');
  await p.click('[data-sheet-date=close]'); await closed();
  await p.click('[data-date=new]'); await openDlg();
  ok(await p.evaluate(() => getComputedStyle(document.getElementById('d-price')).filter === 'none'), 'в окне идеи поле цены не размыто');
  await p.click('[data-sheet-date=close]'); await closed();
  await p.click('[data-date=filter][data-v=cheap]');
  ok(await p.evaluate(() => getComputedStyle(document.getElementById('d-limit')).filter === 'none'), 'поле «Считать дёшевым до» не размыто');
  ok(await p.evaluate(() => [...document.querySelectorAll('#view *, #date-dialog *')].every((el) => !getComputedStyle(el).filter.includes('blur'))), 'во всём блоке «Вдвоём» нет ни одного размытого элемента');
  await p.click('[data-date=filter][data-v=all]');
  await p.click('.eye');
  ok(await p.evaluate(() => !document.body.classList.contains('incognito')), 'режим выключен обратно');

  console.log('Данные не пропадают при перезапуске');
  await p.reload(); await p.waitForSelector('.hero'); await p.click('[data-tab=savings]'); await p.click('[data-sview=dates]');
  await p.waitForSelector('.date-row');
  ok(await rows().count() === 4, 'после перезапуска 4 идеи');

  console.log('Свайп: красная урна и «Вернуть»');
  const target = rows().filter({ hasText: 'Вечер дома' });
  const box = await target.boundingBox(); const y = box.y + box.height / 2;
  await p.mouse.move(box.x + box.width - 30, y); await p.mouse.down(); await p.mouse.move(box.x + box.width - 80, y, { steps: 5 }); await p.mouse.move(box.x + box.width - 140, y, { steps: 5 }); await p.mouse.up();
  await p.waitForSelector('.date-row.swiped');
  ok(await p.locator('.date-row.swiped .row-del').isVisible(), 'после свайпа справа видна красная урна');
  ok(await p.locator('#date-dialog[open]').count() === 0, 'свайп не открыл карточку');
  await shot('07-swipe-390');
  await p.click('.date-row.swiped .row-del');
  await p.waitForFunction(() => document.querySelectorAll('.date-row').length === 3);
  ok((await items())[await idOf('Вечер дома')] === undefined || (await items())[(Object.entries(await items()).find(([, v]) => v.title === 'Вечер дома') || [])[0]].deleted === true, 'идея помечена удалённой');
  await p.click('.toast button');
  await p.waitForFunction(() => document.querySelectorAll('.date-row').length === 4);
  ok(true, '«Вернуть» вернула идею');
  // удаляем окончательно из карточки
  await rows().filter({ hasText: 'Вечер дома' }).click(); await openDlg();
  await p.click('[data-sheet-date=delete]'); await closed();
  await p.waitForFunction(() => document.querySelectorAll('.date-row').length === 3);
  ok(true, 'удаление из карточки (с подтверждением) работает');

  console.log('Новости от второй половинки (два «телефона» — меняем имя в одном браузере)');
  const names = (await store()).settings.who;
  await p.evaluate(() => { localStorage.removeItem('food-who'); localStorage.removeItem('dates-seen'); });
  await p.reload(); await p.waitForSelector('.hero'); await p.click('[data-tab=savings]'); await p.click('[data-sview=dates]'); await p.waitForSelector('.date-cta');
  ok(await p.locator('[data-date=me]').count() === 2, 'пока неизвестно, чей телефон: спрашиваем «Кто пользуется этим телефоном?»');
  await p.click(`[data-date=me][data-v="0"]`);
  ok(await p.evaluate(() => localStorage.getItem('food-who')) === names[0], 'выбранное имя запомнено в телефоне');
  ok(await p.locator('[data-date=me]').count() === 0, 'после выбора вопрос пропал');
  const t0 = await p.evaluate(() => Date.now());
  await p.waitForTimeout(20);
  await addIdea('Свидание на крыше', 'центр', '0', 'other');
  await p.click('.date-cta'); await openDlg(); await p.waitForSelector('.pick-card');
  const offered = await p.innerText('.pick-card .mid');
  await p.click('[data-sheet-date=go]'); await closed();
  const planRec = Object.values(await items()).find((v) => v.title === offered);
  ok(planRec.plannedBy === names[0] && planRec.plannedAt >= t0 && planRec.planned, 'в идее записано, кто и когда предложил субботу');
  ok(await p.locator('.card.news').count() === 0 && await p.locator('#tabs .has-news').count() === 0, 'самому предложившему «новостей» нет');
  // «Второй телефон»: другое имя, последний просмотр — до наших действий
  await p.evaluate(([n, t]) => { localStorage.setItem('food-who', n); localStorage.setItem('dates-seen', String(t - 1)); }, [names[1], t0]);
  await p.reload(); await p.waitForSelector('.hero');
  await p.waitForSelector('#tabs [data-tab=savings].has-news', { timeout: 5000 });
  ok(true, 'у второго на вкладке «Копилка» красная точка «есть новое» (экран «Вдвоём» не открывали)');
  await p.click('[data-tab=savings]'); await p.click('[data-sview=dates]'); await p.waitForSelector('.card.news');
  const newsText = await p.innerText('.card.news');
  ok(newsText.includes(names[0]) && newsText.includes('предлагает') && newsText.includes(offered), `карточка: «${names[0]} предлагает: ${offered}»`);
  ok(newsText.includes('Свидание на крыше') || offered === 'Свидание на крыше', 'новая идея тоже в новостях');
  ok(await p.locator('.news-dot').count() === 1, 'в переключателе «Вдвоём» тоже точка');
  await shot('13-news-390');
  await p.click('[data-date=seen]');
  ok(await p.locator('.card.news').count() === 0 && await p.locator('#tabs .has-news').count() === 0, '«Понятно» убирает карточку и точку');
  await p.reload(); await p.waitForSelector('.hero'); await p.waitForTimeout(300);
  ok(await p.locator('#tabs .has-news').count() === 0, 'после перезапуска новости не возвращаются');
  await p.evaluate((n) => localStorage.setItem('food-who', n), names[0]);
  await p.click('[data-tab=savings]'); await p.click('[data-sview=dates]'); await p.waitForSelector('.date-row');

  console.log('Все места посещены');
  for (const t of ['Парк у реки', 'Кафе-мороженое', 'Свидание на крыше']) {
    await rows().filter({ hasText: t }).click(); await openDlg();
    await p.click('[data-sheet-date=been]'); await p.waitForSelector('#d-file', { state: 'attached' });
    await p.click('.heart[data-v="5"]'); await p.click('[data-sheet-date=save-been]'); await closed();
  }
  ok(await p.locator('.date-cta[disabled]').count() === 1, 'когда везде были, «Что делаем в субботу?» неактивна с подсказкой');
  ok(/Везде были/.test(await p.innerText('.date-cta')), 'подсказка «Везде были! Добавьте новую идею»');
  await rows().filter({ hasText: 'Кафе-мороженое' }).click(); await openDlg();
  await p.click('[data-sheet-date=unbeen]');
  await p.waitForFunction(() => !document.querySelector('[data-sheet-date=unbeen]'));
  await p.click('[data-sheet-date=close]'); await closed();
  ok(await p.locator('.date-cta:not([disabled])').count() === 1, '«Вернуть в Хочу» снова включает выбор субботы');

  console.log('Четыре темы и узкий экран 320 px');
  for (const w of [390, 320]) {
    await p.setViewportSize({ width: w, height: 844 });
    for (const d of ['matcha', 'graphite', 'sakura', 'winter']) {
      await p.evaluate((x) => { document.documentElement.dataset.design = x; }, d);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      ok(!wide, `${w}px, тема ${d}: экран не шире окна`);
      if (SHOTS && (w === 320 || d === 'winter' || d === 'graphite')) await shot(`08-theme-${d}-${w}`);
    }
    await p.evaluate(() => { document.documentElement.dataset.design = 'matcha'; });
    // окна на узком экране
    await p.click('.date-cta'); await openDlg();
    ok(await p.evaluate(() => { const d = document.getElementById('date-dialog'); return d.scrollWidth <= d.clientWidth + 1; }), `${w}px: окно выбора субботы без горизонтальной прокрутки`);
    await shot(`09-pick-${w}`);
    await p.click('[data-sheet-date=close]'); await closed();
    await p.click('[data-date=new]'); await openDlg();
    ok(await p.evaluate(() => { const d = document.getElementById('date-dialog'); return d.scrollWidth <= d.clientWidth + 1; }), `${w}px: окно идеи без горизонтальной прокрутки`);
    await shot(`10-idea-${w}`);
    await p.click('[data-sheet-date=close]'); await closed();
    await rows().filter({ hasText: 'Кино' }).click(); await openDlg();
    await p.click('[data-sheet-date=been]'); await p.waitForSelector('#d-file', { state: 'attached' });
    ok(await p.evaluate(() => { const d = document.getElementById('date-dialog'); return d.scrollWidth <= d.clientWidth + 1; }), `${w}px: окно «Были» без горизонтальной прокрутки`);
    ok(await p.evaluate(() => [...document.querySelectorAll('#date-dialog button')].every((x) => x.getBoundingClientRect().height >= 44 || x.hidden || x.getBoundingClientRect().height === 0)), `${w}px: все кнопки в окне не ниже 44 px`);
    await shot(`11-been-${w}`);
    await p.click('[data-sheet-date=close]'); await closed();
    await p.click('[data-date=filter][data-v=all]');
    ok(await p.evaluate(() => { const b = document.querySelector('.date-pills'); return b.scrollWidth <= b.clientWidth + 1; }), `${w}px: все пять фильтров помещаются без сдвига полосы`);
    ok(await p.evaluate(() => [...document.querySelectorAll('.date-row')].every((r) => r.scrollWidth <= r.clientWidth + 1)), `${w}px: строки списка ничего не выпирают`);
    await shot(`12-list-${w}`);
  }

  ok(errors.length === 0, 'ошибок в консоли нет' + (errors.length ? ': ' + errors[0] : ''));
  await b.close(); server.close();
  console.log(failed ? `\nПровалено: ${failed}` : '\nВсе проверки прошли'); process.exit(failed ? 1 : 0);
})();
