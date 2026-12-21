// Замер скорости приложения: размер файлов, время запуска и переключения вкладок на «слабом телефоне».
// Запуск: NODE_PATH=/opt/node-tools/node_modules node scripts/perf-check.cjs
// Что делает: открывает приложение в Chromium (процессор замедлен в 4 раза, как у недорогого телефона),
// кладёт в бюджет 300 записей для нагрузки и по очереди открывает вкладки.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const root = path.resolve(__dirname, '..');
const server = http.createServer((req, res) => { const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } }); });

(async () => {
  // 1. Размеры файлов (то, что телефон скачивает при первом запуске)
  console.log('Размер файлов (КБ: как есть / после сжатия):');
  let total = 0, totalGz = 0;
  const files = fs.readdirSync(root).filter((f) => /\.(js|css|html|json)$/.test(f) && !/^(package|firebase)\.json$/.test(f) && f !== 'sw.js' || f === 'sw.js');
  for (const f of files.sort((a, b) => fs.statSync(path.join(root, b)).size - fs.statSync(path.join(root, a)).size)) {
    const buf = fs.readFileSync(path.join(root, f)); const gz = zlib.gzipSync(buf).length;
    total += buf.length; totalGz += gz;
    console.log(`  ${f.padEnd(20)} ${(buf.length / 1024).toFixed(1).padStart(7)} / ${(gz / 1024).toFixed(1).padStart(6)}`);
  }
  console.log(`  ${'ИТОГО'.padEnd(20)} ${(total / 1024).toFixed(1).padStart(7)} / ${(totalGz / 1024).toFixed(1).padStart(6)}\n`);

  // 2. Запуск и вкладки на замедленном процессоре
  await new Promise((r) => server.listen(8170, r));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.route('**/firebase-config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const firebaseConfig = {};' }));
  await p.route('https://www.gstatic.com/**', (r) => r.abort());
  await p.goto('http://localhost:8170/'); await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');
  // Нагрузка: 300 записей за последние месяцы
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('family-budget-v1')); const cats = d.settings.categories;
    d.entries = Array.from({ length: 300 }, (_, i) => { const t = new Date(); t.setDate(t.getDate() - (i % 90));
      return { id: 'x' + i, type: 'expense', amount: 1000 + (i * 137) % 9000, category: cats[i % cats.length], who: 'Я', date: t.toISOString().slice(0, 10), note: i % 3 ? '' : 'заметка ' + i, createdAt: i }; });
    localStorage.setItem('family-budget-v1', JSON.stringify(d));
  });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.addInitScript(() => { window.__long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] }); });

  const t0 = Date.now(); await p.reload(); await p.waitForSelector('.hero'); const boot = Date.now() - t0;
  const nav = await p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const fcp = performance.getEntriesByName('first-contentful-paint')[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null }; });
  console.log('Запуск (процессор медленнее в 4 раза, 300 записей в бюджете):');
  console.log(`  до готового экрана «Главная»: ${boot} мс; DOMContentLoaded ${nav.dcl} мс; первая отрисовка ${nav.fcp} мс`);

  console.log('\nПереключение вкладок (клик -> экран нарисован) и число элементов на странице:');
  const tabs = [['home', 'Главная'], ['budget', 'Бюджет'], ['savings', 'Копилка'], ['food', 'Продукты'], ['settings', 'Настройки']];
  for (const [tab, name] of tabs) {
    const ms = await p.evaluate(async (t) => {
      const s = performance.now(); document.querySelector(`[data-tab=${t}]`).click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return Math.round(performance.now() - s);
    }, tab);
    await p.waitForTimeout(600);
    const nodes = await p.evaluate(() => document.getElementById('view').querySelectorAll('*').length);
    console.log(`  ${name.padEnd(10)} ${String(ms).padStart(5)} мс   элементов: ${nodes}`);
    if (tab === 'savings') { // «Вдвоём» отдельно
      const ms2 = await p.evaluate(async () => { const s = performance.now(); document.querySelector('[data-sview=dates]').click(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return Math.round(performance.now() - s); });
      await p.waitForTimeout(400);
      console.log(`  ${'Вдвоём'.padEnd(10)} ${String(ms2).padStart(5)} мс   элементов: ${await p.evaluate(() => document.getElementById('view').querySelectorAll('*').length)}`);
    }
  }
  const long = await p.evaluate(() => window.__long);
  console.log(`\nДолгие задачи (>50 мс, замораживают экран): ${long.length ? long.join(', ') + ' мс' : 'нет'}`);
  const heap = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
  if (heap) console.log(`Память JS: ${heap} МБ`);
  console.log(`Ошибок в консоли: ${errors.length}${errors.length ? ' — ' + errors[0] : ''}`);
  await b.close(); server.close();
})();
