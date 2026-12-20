// Вкладка «Продукты» через облачное хранилище. Firebase подменён «облаком в памяти»
// (документы хранятся в localStorage страницы, чтобы пережить перезагрузку).
// Проверяем: запись отдельными полями, правки со «второго телефона», работу без сети,
// очередь неотправленного и то, что без сети «готовый набор» не может ничего затереть.
// Запуск: node tests/browser/food-cloud.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0]; const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(d); } });
});
const FAKE = {
  'firebase-app.js': `export const initializeApp = () => ({});`,
  'firebase-auth.js': `export const getAuth = () => ({});
    export const onAuthStateChanged = (a, cb) => { cb({ uid: 'u1', email: 'a@b.c' }); return () => {}; };
    export const createUserWithEmailAndPassword = async () => ({ user: { uid: 'u1', email: 'a@b.c' } });
    export const signInWithEmailAndPassword = async () => ({ user: { uid: 'u1', email: 'a@b.c' } });
    export const signOut = async () => {};`,
  'firebase-firestore.js': `
    const KEY = 'fake-db';
    const db = JSON.parse(localStorage.getItem(KEY) || '{}');
    db['users/u1'] = { familyCode: 'FAM1' };
    const offline = () => localStorage.getItem('fake-offline') === '1';
    const save = () => localStorage.setItem(KEY, JSON.stringify(db));
    const clone = (x) => JSON.parse(JSON.stringify(x));
    const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    const merge = (a, b) => { const o = { ...(isObj(a) ? a : {}) }; for (const [k, v] of Object.entries(b)) o[k] = isObj(v) ? merge(o[k], v) : v; return o; };
    const noUndefined = (v) => { if (v === undefined) throw new Error('Unsupported field value: undefined'); if (isObj(v)) Object.values(v).forEach(noUndefined); if (Array.isArray(v)) v.forEach(noUndefined); };
    const listeners = [];
    const isCol = (p) => p.split('/').length % 2 === 1;
    // без сети не закэшированы документы продуктов, рецептов и меню (настройки и записи «в кэше»)
    const uncached = (p) => offline() && /\\/meta\\/(products|recipes|menu-)/.test(p);
    const docSnap = (p) => { const has = p in db && !uncached(p); return { id: p.split('/').pop(), exists: () => has, data: () => clone(db[p]), metadata: { fromCache: offline() } }; };
    const colSnap = (p) => ({ docs: Object.keys(db).filter((k) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map((k) => docSnap(k)) });
    const fire = (l) => l.ok(l.col ? colSnap(l.p) : docSnap(l.p));
    const notify = (p) => listeners.forEach((l) => { if (l.p === p || (l.col && p.startsWith(l.p + '/') && !p.slice(l.p.length + 1).includes('/'))) fire(l); });
    globalThis.__fs = { db, merge: (p, data) => { db[p] = merge(db[p], data); save(); notify(p); } };
    export const initializeFirestore = () => ({}); export const memoryLocalCache = () => ({});
    export const collection = (...a) => ({ p: a.slice(1).join('/') });
    export const doc = (...a) => (a.length === 1 ? { p: a[0].p + '/auto' + Math.random().toString(36).slice(2, 8) } : { p: a.slice(1).join('/') });
    export const query = (ref) => ref; export const where = () => ({});
    export const getDoc = async (ref) => { if (offline()) throw Object.assign(new Error('client is offline'), { code: 'unavailable' }); return docSnap(ref.p); };
    export const getDocFromCache = async () => { throw new Error('no cache'); };
    export const getDocs = async (ref) => colSnap(ref.p);
    export const onSnapshot = (ref, ok) => { const l = { p: ref.p, col: isCol(ref.p), ok }; listeners.push(l); setTimeout(() => fire(l), 0); return () => { listeners.splice(listeners.indexOf(l), 1); }; };
    export const setDoc = (ref, data, opts) => {
      noUndefined(data);
      if (offline()) return new Promise(() => {}); // без сети подтверждение не приходит
      db[ref.p] = opts && opts.merge ? merge(db[ref.p], clone(data)) : clone(data);
      save(); notify(ref.p); return Promise.resolve();
    };
    export const deleteDoc = async (ref) => { if (offline()) return new Promise(() => {}); delete db[ref.p]; save(); notify(ref.p); };
    export const updateDoc = async () => {};
    export const writeBatch = () => ({ set() {}, update() {}, commit: async () => {} }); export const arrayUnion = (x) => x;`,
};

let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.log('  ✗ ПРОВАЛ:', msg); } else console.log('  ✓', msg); };

(async () => {
  await new Promise((r) => server.listen(8143, r));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 375, height: 800 }, serviceWorkers: 'block' })).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|^Продукты: Error: client is offline/.test(m.text())) errors.push('console: ' + m.text().slice(0, 160)); });
  await p.route('https://www.gstatic.com/firebasejs/**', (r) => {
    const name = r.request().url().split('/').pop();
    r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE[name] });
  });
  const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('fake-db')));
  const ls = (k) => p.evaluate((key) => localStorage.getItem(key), k);
  const text = (sel) => p.innerText(sel);
  const MENU = 'families/FAM1/meta/menu-' + new Date().toISOString().slice(0, 7);
  const openFood = async (seg) => { await p.click('[data-tab=food]'); if (seg) await p.click(`[data-food=seg][data-v=${seg}]`); };
  const stats = async () => (await text('.shop-head')).replace(/\s+/g, ' ');
  const boot = async () => { await p.goto('http://localhost:8143/'); await p.waitForSelector('#view .hero, #set-currency, #view .card', { timeout: 8000 }); };

  console.log('Онлайн: готовый набор и отметка');
  await boot();
  await p.waitForSelector('#set-currency');
  await p.selectOption('#set-currency', 'PRB'); await p.click('#save-settings'); await p.waitForSelector('.hero');
  await openFood();
  p.once('dialog', (d) => d.accept());
  await p.click('[data-food=starter]');
  await p.waitForSelector('.hero-day');
  let d = await db();
  ok(Object.keys(d['families/FAM1/meta/products'].items).length === 60, "в облако записан каталог из 60 продуктов");
  ok(Object.keys(d['families/FAM1/meta/recipes'].items).length === 113, "записано 113 рецептов");
  ok(Object.keys(d[MENU].days).length === 30 && d[MENU].startDate, 'записано меню на 30 дней с датой начала');
  await p.click('[data-food=seg][data-v=shop]');
  await p.waitForSelector('.shop-row');
  await p.click('[data-food=check][data-key=p-peas]');
  await p.waitForFunction(() => /Куплено 1 из 20/.test(document.querySelector('.shop-head').textContent));
  d = await db();
  ok(d[MENU].shopping['p-peas'].checked === true && d[MENU].shopping['p-milk'].qty === 7, 'отметка записана отдельными полями, ручное «молоко 7» цело');
  const eid = Object.keys(d).find((k) => k.includes('/entries/food-') && k.endsWith('-p-peas'));
  ok(eid && d[eid].amount === 1540 && d[eid].id === undefined, 'трата записана под номером позиции (без поля id внутри)');

  console.log('Правка со «второго телефона»');
  await p.evaluate((m) => globalThis.__fs.merge(m, { shopping: { 'p-rice': { checked: true, boughtQty: 1, boughtKop: 2350, factKop: 2350 } } }), MENU);
  await p.waitForFunction(() => /Куплено 2 из 20/.test(document.querySelector('.shop-head').textContent));
  ok(true, 'отметка с другого телефона появилась на экране сама');
  d = await db();
  ok(d[MENU].shopping['p-peas'].checked === true, 'и не затёрла отметку первого телефона');

  console.log('Перезапуск онлайн');
  await boot(); await openFood('shop');
  await p.waitForSelector('.shop-row');
  ok(/Куплено 2 из 20/.test(await stats()), 'после перезапуска всё на месте');

  console.log('Без сети: данные из копии в телефоне, отметка ждёт в очереди');
  await p.evaluate(() => localStorage.setItem('fake-offline', '1'));
  await boot(); await openFood('shop');
  await p.waitForSelector('.shop-row');
  ok(/Куплено 2 из 20/.test(await stats()), 'без сети список покупок открывается из копии');
  ok(!(await p.$('[data-food=starter]')), 'без сети нет кнопки «готовый набор» (нечему затереть данные)');
  await p.click('[data-food=check][data-key=p-venger]');
  await p.waitForFunction(() => /Куплено 3 из 20/.test(document.querySelector('.shop-head').textContent));
  ok(JSON.parse(await ls('food-pending-FAM1')).length === 1, 'неотправленная отметка лежит в очереди');
  d = await db();
  ok(!d[MENU].shopping['p-venger'], 'в облако она пока не ушла');

  console.log('Сеть вернулась');
  await p.evaluate(() => localStorage.setItem('fake-offline', '0'));
  await boot(); await openFood('shop');
  await p.waitForSelector('.shop-row');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('food-pending-FAM1')).length === 0);
  d = await db();
  ok(d[MENU].shopping['p-venger'].checked === true, 'очередь отправлена: отметка появилась в облаке');
  ok(d[MENU].shopping['p-peas'].checked && d[MENU].shopping['p-rice'].checked, 'старые отметки не пострадали');

  console.log('Без сети и без копии');
  await p.evaluate(() => { localStorage.setItem('fake-offline', '1'); localStorage.removeItem('food-cache-FAM1'); });
  await boot(); await openFood();
  await p.waitForSelector('[data-food=retry], [data-food=starter]');
  ok(!!(await p.$('[data-food=retry]')) && !(await p.$('[data-food=starter]')), 'вместо «готового набора» понятная ошибка и «Повторить»');
  d = await db();
  ok(Object.keys(d['families/FAM1/meta/products'].items).length === 60 && d[MENU].shopping['p-peas'].checked, 'данные в облаке остались целыми');
  await p.evaluate(() => localStorage.setItem('fake-offline', '0'));
  await p.click('[data-food=retry]');
  await p.waitForSelector('.hero-day');
  ok(true, 'после «Повторить» с сетью вкладка открывается');

  console.log('Ошибок в консоли:', errors.length ? errors : 'нет');
  if (errors.length) failed++;
  await b.close(); server.close();
  console.log(failed ? `\nПРОВАЛЕНО: ${failed}` : '\nВсе проверки прошли');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
