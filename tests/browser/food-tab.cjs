// Проверка вкладки «Продукты» в настоящем браузере (локальное хранилище, без облака).
// Запуск: node tests/browser/food-tab.cjs   (нужен Playwright)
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
  await new Promise((r) => server.listen(8141, r));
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

  await p.goto('http://localhost:8141/');
  await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB');
  await p.click('#save-settings');
  await p.waitForSelector('.hero');
  ok(await p.$eval('[data-tab=summary]', () => true).catch(() => false) === false, 'вкладки «Итоги» больше нет');
  ok((await p.$$('#tabs button')).length === 5, 'в нижней панели 5 вкладок');

  console.log('Пустая вкладка и готовый набор');
  await p.click('[data-tab=food]');
  await p.waitForSelector('[data-food=starter]');
  ok(await p.$eval('#add-btn', (e) => e.hidden), 'плавающий «+» скрыт на «Продуктах»');
  const q = await answer(undefined, () => p.click('[data-food=starter]'));
  ok(/готовый набор/.test(q), 'перед загрузкой спрашивает подтверждение');
  await p.waitForSelector('.hero-day');
  ok(/День 1 из 30/.test(await text('.hero-day')), '«День 1 из 30»');
  ok(/Овсянка на молоке/.test(await text('main')), 'завтрак дня 1 — овсянка');
  ok(/Гороховый суп/.test(await text('main')), 'ужин дня 1 — гороховый суп');
  ok(/хранится около 3/.test(await text('main')), 'предупреждение о хранении супа на 4 дня');
  await noOverflow('Сегодня');

  console.log('Съели, месяц');
  await p.click('[data-food=eat][data-slot=breakfast]');
  await p.waitForFunction(() => document.querySelector('[data-food=eat][data-slot=breakfast]').textContent.includes('✓'));
  ok(true, 'отметка «Съели» ставится');
  await p.click('[data-food=month]');
  ok((await p.$$('.month-row')).length === 30, 'в «Весь месяц» 30 дней');
  await p.click('[data-food=month]');

  console.log('Покупки');
  await p.click('[data-food=seg][data-v=shop]');
  await p.waitForSelector('.shop-row');
  ok(/Куплено 0 из 20/.test(await shopStats()) && /1\s198,37/.test(await shopStats()), 'план 1 198,37, позиций 20');
  await noOverflow('Покупки');

  await p.click('[data-food=check][data-key=p-peas]');
  await p.waitForFunction(() => /Куплено 1 из 20/.test(document.querySelector('.shop-head').textContent));
  let s = await store();
  const peas = s.entries.find((e) => e.id.endsWith('-p-peas'));
  ok(peas && peas.amount === 1540 && peas.type === 'expense' && peas.category === 'продукты', 'галочка создала трату «продукты» 15,40');
  ok(s.entries.length === 1, 'ровно одна трата');
  ok(!/\(0/.test(await shopStats()) && !/\(0/.test(await text('main')), 'нулевая разница «(0 …)» не показывается');
  await p.click('[data-food=check][data-key=p-peas]'); // снять
  await p.waitForFunction(() => /Куплено 0 из 20/.test(document.querySelector('.shop-head').textContent));
  s = await store();
  ok(s.entries.length === 0, 'снятие галочки удалило трату');
  ok(await p.isVisible('.toast'), 'появилось «Отменить»');
  await p.click('.toast button');
  await p.waitForFunction(() => /Куплено 1 из 20/.test(document.querySelector('.shop-head').textContent));
  s = await store();
  ok(s.entries.length === 1 && s.entries[0].amount === 1540, '«Отменить» вернуло и отметку, и трату');

  // цена по чеку
  await answer('16', () => p.click('[data-food=price][data-key=p-peas]'));
  await p.waitForFunction(() => /\+0,60/.test(document.querySelector('.shop-head').parentElement.textContent));
  s = await store();
  ok(s.entries.find((e) => e.id.endsWith('-p-peas')).amount === 1600, 'цена по чеку 16 р обновила трату');
  ok(/\+0,60/.test(await text('main')), 'разница «+0,60» показана');

  // весовое: спрашивает сумму по чеку
  const wq = await answer('58,50', () => p.click('[data-food=check][data-key=p-sausage]'));
  ok(/чеку/.test(wq), 'для весового спрашивает сумму по чеку');
  await p.waitForFunction(() => /Куплено 2 из 20/.test(document.querySelector('.shop-head').textContent));
  s = await store();
  ok(s.entries.find((e) => e.id.endsWith('-p-sausage')).amount === 5850, 'весовое: трата 58,50');
  ok(/1\s200,47/.test(await text('main')), 'факт = 1 200,47 (план 1 198,37 + 0,60 + 1,50)');

  // свой количество
  await answer('6', () => p.click('[data-food=qty][data-key=p-milk]'));
  await p.waitForFunction(() => /1\s181,47/.test(document.querySelector('.shop-head').parentElement.textContent));
  ok(true, 'молоко 6 вместо 7: факт уменьшился на 19 р');
  await answer('7', () => p.click('[data-food=qty][data-key=p-milk]'));

  // добавить
  await p.click('[data-food=add]');
  await p.selectOption('#f-prod', 'p-buckwheat');
  await p.fill('#f-qty', '2');
  await p.click('[data-sheet=save-add]');
  await p.waitForFunction(() => /Куплено 2 из 21/.test(document.querySelector('.shop-head').textContent));
  ok(true, 'гречка ×2 добавлена из каталога');
  await p.click('[data-food=add]');
  await p.click('[data-sheet=mode][data-v=outside]');
  await p.fill('#f-xname', 'Лук');
  await p.fill('#f-xsum', '25');
  await p.click('[data-sheet=save-add]');
  await p.waitForFunction(() => /Куплено 2 из 22/.test(document.querySelector('.shop-head').textContent));
  ok(/вне каталога/.test(await text('main')) && /по каталогу/.test(await text('main')), 'позиция вне каталога: расход в день «с ней» и «по каталогу»');
  const xKey = await p.$eval('[data-food=qty][data-key^=x-]', (e) => e.dataset.key);
  await p.click(`[data-food=check][data-key="${xKey}"]`);
  await p.waitForFunction(() => /Куплено 3 из 22/.test(document.querySelector('.shop-head').textContent));
  s = await store();
  ok(s.entries.some((e) => e.amount === 2500), 'трата по позиции вне каталога 25 р');
  // ошибки в форме
  await p.click('[data-food=add]');
  await p.click('[data-sheet=save-add]');
  ok(await p.isVisible('#f-error'), 'пустая форма показывает понятную ошибку');
  await p.click('[data-sheet=cancel]');

  console.log('Замена блюда');
  await p.click('[data-food=seg][data-v=today]');
  await p.click('[data-food=swap][data-slot=dinner]');
  await p.waitForSelector('.picklist');
  const pick = await text('.picklist');
  ok(/Все продукты уже есть|Хватит, если купить|Докупить/.test(pick), 'в списке замены есть «хватит ли продуктов»');
  ok(/всех 4 дней/.test(await text('#food-sheet')), 'сказано, что замена на все 4 дня ужина');
  await p.click('[data-sheet=pick][data-id=d-plov]');
  await p.waitForFunction(() => /Плов с курицей/.test(document.querySelector('main').textContent));
  s = await store();
  const days = s.meta['menu-' + new Date().toISOString().slice(0, 7)]?.days || Object.values(s.meta).find((m) => m.days)?.days;
  ok([1, 2, 3, 4].every((k) => days[k].dinner === 'd-plov'), 'ужин заменён на все дни серии 1–4');

  console.log('Окна: фокус и кнопки на виду');
  await p.setViewportSize({ width: 375, height: 560 }); // низкий экран: окно рецепта не помещается целиком
  await p.click('[data-food=seg][data-v=catalog]');
  await p.click('[data-food=cat][data-v=recipes]');
  ok((await p.$$('details.fold[open]')).length === 0, 'блоки «Ужины» и «Завтраки» свёрнуты');
  ok((await p.$$('details.fold')).length === 3, 'три раскрывающихся блока (завтраки, обеды, ужины)');
  ok((await p.$$('[data-food=edit-recipe]')).length === 111, 'в каталоге 111 рецептов (салаты на отдельной вкладке)');
  await p.click('details.fold[data-fold=dinner] > summary');
  await p.waitForTimeout(100);
  await p.click('[data-food=edit-recipe][data-id=d-pasta]');
  await p.waitForSelector('.ing');
  await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.activeElement.id === 'food-top'), 'окно открылось без выбранного поля (клавиатура не выскакивает)');
  const box = await p.$eval('[data-sheet=save-recipe]', (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
  ok(box.top >= 0 && box.bottom <= 560, `«Сохранить» видна без прокрутки (низ кнопки ${Math.round(box.bottom)} из 560)`);
  await p.click('[data-sheet=cancel]');
  await p.click('[data-food=seg][data-v=today]');
  await p.click('[data-food=swap][data-slot=breakfast]');
  await p.waitForSelector('.picklist');
  ok(await p.evaluate(() => document.activeElement.id === 'food-top'), 'в окне замены первый вариант не подсвечен');
  await p.click('[data-sheet=cancel]');
  await p.setViewportSize({ width: 375, height: 800 });
  await p.click('[data-food=seg][data-v=catalog]');
  await p.click('[data-food=cat][data-v=products]');

  console.log('Каталог');
  await p.click('[data-food=seg][data-v=catalog]');
  ok((await p.$$('[data-food=edit-product]')).length === 60, 'в каталоге 60 продуктов');
  ok((await p.$$('.food-row img.store-badge')).length === 51, 'у 51 продукта Шерифа — логотип слева');
  ok((await p.$$('.food-row .ico.store-badge')).length === 9, 'у 9 рыночных — значок рынка');
  ok((await p.$$('[data-food=starter-new]')).length === 0, 'кнопки «добавить новые» нет, пока всё уже в каталоге');
  await p.click('[data-food=edit-product][data-id=p-peas]');
  await p.fill('#f-price', '17');
  await p.click('[data-sheet=save-product]');
  await p.waitForFunction(() => /17\sPRB за 1 кг/.test(document.querySelector('main').textContent));
  ok(true, 'цена гороха в каталоге изменена');
  await p.click('[data-food=edit-product][data-id=p-mayo]');
  await p.click('[data-sheet=toggle-hide]');
  await p.waitForFunction(() => /скрыт/.test(document.querySelector('main').textContent));
  ok((await p.$$('[data-food=edit-product]')).length === 60, 'скрытый продукт остался (удалить нельзя)');
  // ошибка формы продукта
  await p.click('[data-food=new-product]');
  await p.click('[data-sheet=save-product]');
  ok(await p.isVisible('#f-error'), 'новый продукт без названия: понятная ошибка');
  await p.fill('#f-name', 'Соль');
  await p.fill('#f-price', '5');
  await p.fill('#f-pack', '1');
  await p.selectOption('#f-unit', 'kg');
  await p.click('[data-sheet=save-product]');
  await p.waitForFunction(() => /Соль/.test(document.querySelector('main').textContent));
  s = await store();
  const salt = Object.values(s.meta.products.items).find((x) => x.name === 'Соль');
  ok(salt && salt.packSize === 1000 && salt.unit === 'g' && salt.price === 500, 'Соль: 1 кг = 1000 г, 5 р = 500 коп');

  console.log('Рецепт и новый продукт прямо из рецепта');
  await p.click('[data-food=cat][data-v=recipes]');
  await p.click('[data-food=new-recipe]');
  await p.fill('#f-name', 'Тестовый салат');
  await p.selectOption('.ing [data-ing=p]', '__new__');
  await p.waitForSelector('#f-kind');
  await p.fill('#f-name', 'Огурцы');
  await p.selectOption('#f-kind', 'weight');
  await p.fill('#f-price', '20');
  await p.click('[data-sheet=save-product]');
  await p.waitForSelector('.ing');
  ok((await p.inputValue('#f-name')) === 'Тестовый салат', 'после нового продукта вернулись в рецепт с сохранённым названием');
  ok(/Огурцы/.test(await p.$eval('.ing select', (e) => e.options[e.selectedIndex].text)), 'новый продукт сразу выбран в ингредиентах');
  await p.fill('.ing [data-ing=a]', 'abc');
  await p.click('[data-sheet=save-recipe]');
  ok(await p.isVisible('#f-error'), 'количество не числом: ошибка');
  await p.fill('.ing [data-ing=a]', '300');
  await p.selectOption('#f-slot', 'breakfast');
  await p.click('[data-sheet=save-recipe]');
  await p.waitForFunction(() => /Тестовый салат/.test(document.querySelector('main').textContent));
  s = await store();
  const rec = Object.values(s.meta.recipes.items).find((r) => r.name === 'Тестовый салат');
  ok(rec && rec.slot === 'breakfast' && rec.type === 'day' && rec.ingredients[0].amount === 300, 'рецепт сохранён (завтрак, 300 г)');
  await noOverflow('Каталог');

  console.log('Покупки после правок и перезапуск');
  await p.click('[data-food=seg][data-v=shop]');
  await p.waitForSelector('.shop-row');
  ok(/Изменилось после покупки/.test(await text('main')), 'горох куплен, цену в каталоге поменяли: «Изменилось после покупки»');
  await p.reload();
  await p.waitForSelector('.hero', { timeout: 5000 }).catch(async (e) => { console.log('ПОСЛЕ ПЕРЕЗАПУСКА:', errors, (await p.innerText('body')).slice(0, 300)); throw e; });
  await p.click('[data-tab=food]');
  await p.click('[data-food=seg][data-v=shop]');
  await p.waitForSelector('.shop-row');
  ok(/Куплено 3 из 22/.test(await shopStats()), 'после перезапуска отметки на месте');
  await p.click('[data-food=seg][data-v=today]');
  await p.waitForSelector('.hero-day');
  ok(/Плов с курицей/.test(await text('main')) && /✓ Съели/.test(await text('main')), 'после перезапуска замена и «Съели» на месте');

  console.log('Правки не потерялись');
  await p.click('[data-food=seg][data-v=catalog]');
  s = await store();
  ok(s.meta.products.items['p-peas'].price === 1700, 'правка цены гороха жива');

  console.log('«Отменить» не затирает правку траты');
  await p.click('[data-food=seg][data-v=shop]');
  await p.waitForSelector('.shop-row');
  await p.click('[data-food=check][data-key=p-rice]');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('family-budget-v1')).entries.some((e) => e.id.endsWith('-p-rice')));
  await p.evaluate(() => { // «правка траты отдельно»: меняем сумму прямо в данных и перезапускаем
    const d = JSON.parse(localStorage.getItem('family-budget-v1'));
    d.entries.find((e) => e.id.endsWith('-p-rice')).amount = 9999;
    localStorage.setItem('family-budget-v1', JSON.stringify(d));
  });
  await p.reload();
  await p.waitForSelector('.hero');
  await p.click('[data-tab=food]'); await p.click('[data-food=seg][data-v=shop]');
  await p.waitForSelector('.shop-row');
  const cq = await answer(null, () => p.click('[data-food=check][data-key=p-rice]')); // «Удалить и её?» — нет
  ok(/правили отдельно/.test(cq), 'снятие галочки спрашивает про отдельно правленную трату');
  await p.waitForSelector('.toast');
  s = await store();
  ok(s.entries.find((e) => e.id.endsWith('-p-rice'))?.amount === 9999, 'при отказе трата осталась с правкой');
  await p.click('.toast button');
  await p.waitForFunction(() => /Куплено 4 из 22/.test(document.querySelector('.shop-head').textContent));
  s = await store();
  ok(s.entries.filter((e) => e.id.endsWith('-p-rice')).length === 1 && s.entries.find((e) => e.id.endsWith('-p-rice')).amount === 9999, '«Отменить» вернул галочку, правка траты (99,99) цела, дубля нет');

  console.log('Главная: карточка вместо «Итогов»');
  await p.click('[data-tab=home]');
  ok(/Куда ушли деньги/.test(await text('main')), 'на «Главной» есть «Куда ушли деньги»');
  ok(!(await p.$eval('#add-btn', (e) => e.hidden)), 'плавающий «+» вернулся на других вкладках');
  await noOverflow('Главная');

  console.log('Ошибок в консоли:', errors.length ? errors : 'нет');
  if (errors.length) failed++;
  await b.close(); server.close();
  console.log(failed ? `\nПРОВАЛЕНО: ${failed}` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
