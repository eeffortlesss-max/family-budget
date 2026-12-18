// Регрессионный тест: createFirebaseStore не должен падать, если пользователь уже вошёл.
// Firebase SDK подменяется заглушками (без интернета). Запуск: node tests/browser/cloud-start.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
const server = http.createServer((req, res) => {
  const f = path.join(root, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); res.end(d); } });
});
const FAKE = {
  'firebase-app.js': `export const initializeApp = () => ({});`,
  'firebase-auth.js': `export const getAuth = () => ({});
    export const onAuthStateChanged = (a, cb) => { cb({ uid: 'u1', email: 'a@b.c' }); return () => {}; }; // вызывает сразу, как настоящий
    export const createUserWithEmailAndPassword = async () => ({ user: { uid: 'u1', email: 'a@b.c' } });
    export const signInWithEmailAndPassword = async () => ({ user: { uid: 'u1', email: 'a@b.c' } });
    export const signOut = async () => {};`,
  'firebase-firestore.js': `export const initializeFirestore = () => ({}); export const memoryLocalCache = () => ({});
    export const doc = (...a) => ({ p: a.slice(1).join('/') }); export const collection = (...a) => ({ p: a.slice(1).join('/') });
    export const getDoc = async () => ({ exists: () => true, data: () => ({ familyCode: 'FAMILY1234' }) });
    export const getDocFromCache = async () => { throw new Error('no cache'); };
    export const onSnapshot = (ref, ok) => { setTimeout(() => ok(ref.p.endsWith('entries') ? { docs: [] } : { exists: () => false, data: () => ({}) }), 0); return () => {}; };
    export const query = (ref) => ref; export const where = (f, op, v) => { (globalThis.__wh = globalThis.__wh || []).push(f + op + v); return {}; }; export const getDocs = async () => ({ docs: [] });
    export const setDoc = async () => {}; export const deleteDoc = async () => {}; export const updateDoc = async () => {};
    export const writeBatch = () => ({ set() {}, update() {}, commit: async () => {} }); export const arrayUnion = (x) => x;`,
};
(async () => {
  await new Promise((r) => server.listen(8131, r));
  const b = await chromium.launch();
  const p = await (await b.newContext()).newPage();
  await p.route('https://www.gstatic.com/firebasejs/**', (r) => {
    const name = r.request().url().split('/').pop();
    r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE[name] });
  });
  await p.addInitScript(() => { globalThis.__NO_AUTOSTART__ = true; });
  await p.goto('http://localhost:8131/index.html');
  const result = await p.evaluate(async () => {
    try {
      const { createFirebaseStore } = await import('/firebase-store.js');
      const store = await createFirebaseStore({ apiKey: 'x' });
      const first = 'OK family=' + store.currentUser()?.familyCode;
      const code = await store.createFamily(); // создание семьи тоже не должно падать
      await store.signIn('a@b.c', 'x');
      await store.addEntry({ type: 'expense', amount: 100, category: 'x', who: 'я', date: '2026-12-18' });
      globalThis.__wh = [];
      store.setMonth('2026-11'); // выбрали другой месяц: должен появиться запрос с границами ноября
      const okQuery = globalThis.__wh.includes('date>=2026-11-01') && globalThis.__wh.includes('date<=2026-11-31');
      if (!okQuery) return 'BAD QUERY ' + JSON.stringify(globalThis.__wh);
      return code.length === 10 ? first : 'BAD CODE ' + code;
    } catch (e) { return 'THROW: ' + e.message; }
  });
  console.log(result);
  await b.close(); server.close();
  process.exit(result === 'OK family=FAMILY1234' ? 0 : 1);
})();
