// Проверка: никакой текст и цифры не выходят за свои рамки (разные ширины экрана, огромные суммы) (локальное хранилище, без облака).
// Запуск: node tests/browser/overflow.cjs   (нужен Playwright)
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
  await new Promise((r) => server.listen(8143, r));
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

  await p.goto('http://localhost:8143/');
  await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB');
  await p.click('#save-settings');
  await p.waitForSelector('.hero');
  // Огромные суммы и длинные названия: самый тяжёлый случай для вёрстки
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('family-budget-v1'));
    d.settings.who = ['Александр-Константин', 'Вторая половинка'];
    d.settings.categories = [...d.settings.categories, 'Очень-длинная-категория-без-пробелов-для-проверки'];
    d.settings.limits = { продукты: 99999999, транспорт: 12345678 };
    d.settings.mandatory['аренда квартиры'].amount = 123456789;
    d.settings.goal = { monthlyAmount: 98765432 };
    d.settings.bigGoal = { name: 'Накопить на что-то очень-очень-длинное название цели', target: 987654321, date: '2030-01-01' };
    const mk = (type, amount, category, i) => ({ id: 'e' + i, type, amount, category, who: 'Александр-Константин', date: '2026-12-1' + (i % 9), createdAt: i });
    d.entries = [mk('income', 99999999999, 'Доход', 1), mk('expense', 88888888888, 'продукты', 2), mk('expense', 7777777, 'Очень-длинная-категория-без-пробелов-для-проверки', 3), mk('saving', 5555555555, 'Накопление', 4), { ...mk('expense', 987654, 'здоровье', 5), origCur: 'USD', origAmount: 6000000, rate: 1635 }];
    localStorage.setItem('family-budget-v1', JSON.stringify(d));
  });
  await p.reload();
  await p.waitForSelector('.hero');

  // Ищем всё, что вылезает: (1) у блока содержимое шире самого блока; (2) текст выходит за карточку/плитку/кнопку, в которой лежит
  const audit = () => p.evaluate(() => {
    const bad = [];
    const holders = '.card, .bstat, .rt, .chip, button, .stat, .cat-row, .shop-row, .food-row, .field, .entry, .row, dialog, nav';
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw) bad.push('страница шире экрана: ' + document.documentElement.scrollWidth + ' > ' + vw);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement; if (!el || el.closest('[hidden], script, style, option, datalist') ) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const r = document.createRange(); r.selectNodeContents(n); const t = r.getBoundingClientRect();
      if (!t.width) continue;
      const box = el.closest(holders); const b = box ? box.getBoundingClientRect() : null;
      if (t.right > vw + 0.5 || t.left < -0.5) bad.push('за краем экрана: «' + n.textContent.trim().slice(0, 40) + '»');
      else if (b && b.width && (t.right > b.right + 0.5 || t.left < b.left - 0.5) && !el.closest('dialog:not([open])')) bad.push('выходит из «' + box.className.toString().slice(0, 30) + '»: «' + n.textContent.trim().slice(0, 40) + '»');
    }
    for (const el of document.querySelectorAll('main *, nav *, dialog[open] *')) {
      if (el.closest('[hidden], svg') || el.classList.contains('hero')) continue; // у карточки «Осталось» узор намеренно обрезается
      const cs = getComputedStyle(el); if (cs.display === 'inline' || cs.display === 'none') continue;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) { if (el.scrollWidth > el.clientWidth + 1 && el.tagName !== 'INPUT') bad.push('поле шире себя: ' + (el.id || el.className)); continue; }
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') bad.push('прячет лишнее: ' + (el.className.toString().slice(0, 30) || el.tagName) + ' «' + el.textContent.trim().slice(0, 30) + '»');
    }
    return [...new Set(bad)];
  });
  const screens = [['home', 'Главная'], ['budget', 'Бюджет'], ['savings', 'Копилка'], ['settings', 'Настройки']];
  for (const width of [320, 360, 390]) {
    await p.setViewportSize({ width, height: 800 });
    for (const design of ['matcha', 'graphite', 'sakura', 'winter']) {
      await p.evaluate((d) => { localStorage.setItem('design', d); document.documentElement.dataset.design = d; }, design);
      for (const [tab, name] of screens) {
        await p.click(`[data-tab=${tab}]`); await p.waitForTimeout(80);
        if (tab === 'budget') await p.evaluate(() => document.querySelectorAll('.cat-row').forEach((d) => d.setAttribute('open', '')));
        const bad = await audit();
        ok(bad.length === 0, `${width}px, ${design}, «${name}»` + (bad.length ? ': ' + bad.slice(0, 6).join(' ; ') : ''));
      }
    }
  }
  // «Бюджет → Динамика»: 12 месяцев данных, в том числе огромные суммы и отрицательный остаток
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('family-budget-v1')); const now = new Date();
    const mk = (back) => { const x = new Date(now.getFullYear(), now.getMonth() - back, 10); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-10`; };
    for (let i = 0; i < 12; i++) {
      const big = i % 4 === 0; // каждый четвёртый месяц — огромные суммы
      d.entries.push({ id: 'ov-i' + i, type: 'income', amount: big ? 987654321 : 900000 + i * 70000, category: 'зарплата', who: 'Александр-Константин', date: mk(i), createdAt: 1 });
      d.entries.push({ id: 'ov-e' + i, type: 'expense', amount: big ? 1234567890 : 1500000 + i * 90000, category: 'Очень-длинная-категория-без-пробелов-для-проверки', who: 'Александр-Константин', date: mk(i), createdAt: 1 });
      d.entries.push({ id: 'ov-s' + i, type: 'saving', amount: 300000 + i * 10000, category: 'Накопление', who: '', date: mk(i), createdAt: 1 });
    }
    localStorage.setItem('family-budget-v1', JSON.stringify(d));
  });
  await p.reload(); await p.waitForSelector('.hero');
  for (const width of [320, 360, 390]) {
    await p.setViewportSize({ width, height: 800 });
    for (const design of ['matcha', 'graphite', 'sakura', 'winter']) {
      await p.evaluate((d) => { localStorage.setItem('design', d); document.documentElement.dataset.design = d; }, design);
      await p.click('[data-tab=budget]'); await p.click('[data-bview=dyn]');
      for (const n of [3, 6, 12]) {
        await p.click(`[data-dyn="${n}"]`); await p.waitForTimeout(80);
        const bad = await audit();
        ok(bad.length === 0, `${width}px, ${design}, «Динамика» ${n} мес.` + (bad.length ? ': ' + bad.slice(0, 6).join(' ; ') : ''));
      }
    }
  }
  // окно «+» и «Продукты»
  await p.setViewportSize({ width: 320, height: 800 });
  await p.click('[data-tab=home]'); await p.click('#add-btn'); await p.fill('#amount', '99999999999');
  let bad = await audit(); ok(bad.length === 0, 'окно «+», 320px' + (bad.length ? ': ' + bad.slice(0, 6).join(' ; ') : ''));
  await p.click('#cancel-btn');
  await p.click('[data-tab=food]'); await p.waitForSelector('[data-food=starter]');
  p.once('dialog', (d) => d.accept()); await p.click('[data-food=starter]'); await p.waitForSelector('.hero-day');
  for (const seg of ['today', 'shop', 'catalog']) {
    await p.click(`[data-food=seg][data-v=${seg}]`); await p.waitForTimeout(80);
    bad = await audit(); ok(bad.length === 0, `«Продукты» ${seg}, 320px` + (bad.length ? ': ' + bad.slice(0, 6).join(' ; ') : ''));
  }

  console.log(errors.length ? 'Ошибки в консоли:\n' + errors.join('\n') : 'Ошибок в консоли: нет');
  if (errors.length) failed++;
  await b.close(); server.close();
  console.log(failed ? `\nПРОВАЛЕНО: ${failed}` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})();
