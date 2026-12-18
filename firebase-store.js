// firebase-store.js — общее облачное хранилище на двоих. Методы те же, что у createLocalStore,
// плюс вход по почте и код семьи. Файлы Firebase подгружаются с серверов Google.
import { deepMerge, createPendingQueue } from './food-data.js';

const V = '10.14.1';
const BASE = `https://www.gstatic.com/firebasejs/${V}`;

const DEFAULT_SETTINGS = {
  currency: null,
  limits: {},
  goal: { monthlyAmount: 0 },
  bigGoal: { name: '', target: 0, date: '' },
  who: ['Я', 'Вторая половинка'],
  categories: ['продукты', 'транспорт', 'кафе', 'дом', 'дети', 'здоровье', 'другое'],
};

// Случайный код семьи из 10 символов (без похожих букв вроде 0/O и 1/I).
function makeCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return [...bytes].map((b) => letters[b % letters.length]).join('');
}

export async function createFirebaseStore(config) {
  const [{ initializeApp }, auth, fs] = await Promise.all([
    import(`${BASE}/firebase-app.js`),
    import(`${BASE}/firebase-auth.js`),
    import(`${BASE}/firebase-firestore.js`),
  ]);
  const app = initializeApp(config);
  const a = auth.getAuth(app);
  // Офлайн-кэш: записи без интернета копятся и отправляются позже.
  // Кэш с поддержкой нескольких вкладок (браузер + установленное приложение одновременно).
  // «Длинные запросы» вместо WebSocket: на iPhone и в мобильных сетях это надёжнее и быстрее подключается.
  const db = fs.initializeFirestore(app, {
    // Кэш только в памяти: постоянный кэш (IndexedDB) в Safari и встроенных браузерах может зависать при повторном
    // открытии. Надёжность важнее: без интернета запись не сохранится после закрытия вкладки.
    localCache: fs.memoryLocalCache(),
    experimentalForceLongPolling: true,
  });
  // Если облако не отвечает дольше ms миллисекунд — понятная ошибка вместо вечного ожидания.
  const withTimeout = (promise, ms = 30000) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms)),
  ]);

  let user = null; // { uid, email }
  let familyCode = null;
  let entries = [];
  let settings = DEFAULT_SETTINGS;
  const listeners = new Set();
  let stopWatching = [];
  const notify = () => listeners.forEach((fn) => fn());

  // Ждём, пока Firebase сообщит, вошёл ли человек (при открытии приложения).
  await new Promise((resolve) => {
    const off = auth.onAuthStateChanged(a, (u) => { user = u; resolve(); setTimeout(() => off(), 0); });
  });

  // Код семьи запоминаем на телефоне: так приложение открывается сразу, не дожидаясь облака.
  const memoKey = () => `family-code-${user.uid}`;
  const remember = (code) => { try { localStorage.setItem(memoKey(), code); } catch (e) { /* не страшно */ } };
  const recall = () => { try { return localStorage.getItem(memoKey()); } catch (e) { return null; } };

  async function loadFamilyCode() {
    familyCode = recall();
    if (!familyCode) {
      // Первый вход на этом телефоне: спрашиваем облако (если не отвечает — смотрим в локальный кэш).
      let snap;
      try { snap = await withTimeout(fs.getDoc(fs.doc(db, 'users', user.uid))); }
      catch (e) { snap = await fs.getDocFromCache(fs.doc(db, 'users', user.uid)).catch(() => { throw e; }); }
      familyCode = snap.exists() ? snap.data().familyCode : null;
      if (familyCode) remember(familyCode);
    }
    if (familyCode) await startWatching();
  }

  // ЭКОНОМИМ ЧТЕНИЯ. Раньше мы читали все записи за всё время при каждом открытии.
  // Теперь следим только за двумя небольшими наборами:
  //  1) записи выбранного месяца (для экранов «Главная», «Бюджет», «Итоги»);
  //  2) все «накопления» за всё время (для большой цели; их мало).
  // Оба запроса простые (одно поле), отдельные индексы в Firebase создавать не нужно.
  const nowDate = new Date();
  let watchedMonth = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}`; // 'ГГГГ-ММ'
  let monthEntries = [];
  let savingEntries = [];
  let stopMonth = () => {};
  const rebuild = () => {
    const byId = new Map();
    [...monthEntries, ...savingEntries].forEach((e) => byId.set(e.id, e));
    entries = [...byId.values()];
  };
  const entriesRef = () => fs.collection(db, 'families', familyCode, 'entries');
  const toList = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));

  // Подписка на записи выбранного месяца. Дата хранится текстом «2026-12-05», поэтому границы — тоже текст.
  function watchMonth(onFirst) {
    stopMonth();
    const q = fs.query(entriesRef(), fs.where('date', '>=', `${watchedMonth}-01`), fs.where('date', '<=', `${watchedMonth}-31`));
    stopMonth = fs.onSnapshot(q,
      (snap) => { monthEntries = toList(snap); rebuild(); notify(); onFirst?.(); },
      (err) => { console.error('entries(month):', err); onFirst?.(); });
  }

  // ----- «Продукты»: документы meta/products, meta/recipes, meta/menu-ГГГГ-ММ -----
  // Все три живут в одной папке meta (правила Firebase менять не нужно).
  // Копия последних данных лежит в localStorage: экран открывается сразу, даже без сети.
  let metaDocs = {}; // id документа → данные
  let stopMeta = {}; // id документа → функция «отписаться»
  let metaLoaded = {}; // id документа → true, когда пришли настоящие данные (а не пустой снимок без сети)
  let pending = null; // очередь записей, не подтверждённых облаком
  const metaRef = (id) => fs.doc(db, 'families', familyCode, 'meta', id);
  const cacheKey = () => `food-cache-${familyCode}`;
  const saveMetaCache = () => { try { localStorage.setItem(cacheKey(), JSON.stringify(metaDocs)); } catch (e) { /* не страшно */ } };
  const stopFood = () => { Object.values(stopMeta).forEach((f) => f()); stopMeta = {}; metaLoaded = {}; };
  const menuId = () => `menu-${watchedMonth}`;
  // Если облако навсегда отказало (нет прав, неверные данные), задание из очереди убираем, иначе оно будет повторяться вечно.
  const sendFailed = (qid) => (err) => {
    report(err);
    if (['permission-denied', 'invalid-argument'].includes(err?.code)) pending.done(qid);
  };
  function watchMeta(id) {
    if (stopMeta[id]) return; // уже следим
    stopMeta[id] = fs.onSnapshot(metaRef(id),
      (snap) => {
        // Без сети и без кэша Firestore присылает «документа нет» из кэша. Этому верить нельзя:
        // иначе мы затрём сохранённую копию и кнопка «готовый набор» решит, что данных нет.
        if (!snap.exists() && snap.metadata?.fromCache) return;
        metaDocs[id] = snap.exists() ? snap.data() : {};
        metaLoaded[id] = true;
        saveMetaCache(); notify();
      },
      (err) => { console.error(`meta(${id}):`, err); delete stopMeta[id]; }); // подписка умерла: можно подписаться заново
  }
  // Начинаем следить за каталогом, рецептами и меню текущего месяца
  function startFood() {
    stopFood();
    try { metaDocs = JSON.parse(localStorage.getItem(cacheKey())) || {}; } catch (e) { metaDocs = {}; }
    pending = createPendingQueue(localStorage, `food-pending-${familyCode}`);
    ['products', 'recipes', menuId()].forEach(watchMeta);
    // Не дошедшее до облака с прошлого раза (например, отметки в магазине без сети) отправляем снова
    for (const job of pending.list()) {
      fs.setDoc(metaRef(job.id), job.changes, { merge: true }).then(() => pending.done(job.qid)).catch(sendFailed(job.qid));
    }
  }

  // Следим за данными семьи: любое изменение с любого телефона приходит сюда.
  // Возвращает обещание, которое выполнится, когда пришли ПЕРВЫЕ данные (записи и настройки).
  // Так приложение не покажет пустой экран и не затрёт настройки значениями по умолчанию.
  function startWatching() {
    stopWatching.forEach((f) => f());
    stopMonth();
    monthEntries = []; savingEntries = []; entries = [];
    startFood(); // каталог, рецепты и меню «Продуктов»
    const settingsRef = fs.doc(db, 'families', familyCode, 'meta', 'settings');
    const got = { m: false, a: false, s: false };
    return new Promise((resolve) => {
      const check = () => { if (got.m && got.a && got.s) resolve(); };
      setTimeout(resolve, 8000); // не держим экран «Загрузка», данные дойдут позже сами
      watchMonth(() => { got.m = true; check(); });
      stopWatching = [
        () => stopMonth(),
        fs.onSnapshot(fs.query(entriesRef(), fs.where('type', '==', 'saving')),
          (snap) => { savingEntries = toList(snap); rebuild(); got.a = true; notify(); check(); },
          (err) => { console.error('entries(saving):', err); got.a = true; check(); }),
        fs.onSnapshot(settingsRef,
          (snap) => { settings = { ...DEFAULT_SETTINGS, ...(snap.exists() ? snap.data() : {}) }; got.s = true; notify(); check(); },
          (err) => { console.error('settings:', err); got.s = true; check(); }),
      ];
    });
  }
  // Запись в облако НЕ ждём: без интернета Firestore подтверждает её только потом.
  // Запись уже сразу видна на экране, а отправится сама, когда появится сеть.
  const report = (err) => console.error('Не удалось отправить в облако:', err);

  // Вызываем только теперь: к этому моменту все нужные функции и переменные уже объявлены.
  if (user) await loadFamilyCode();

  return {
    // ----- вход и семья -----
    currentUser: () => (user ? { email: user.email, familyCode } : null),
    async signUp(email, password) { user = (await auth.createUserWithEmailAndPassword(a, email, password)).user; familyCode = null; },
    async signIn(email, password) { user = (await auth.signInWithEmailAndPassword(a, email, password)).user; await loadFamilyCode(); },
    async signOut() { stopWatching.forEach((f) => f()); stopFood(); await auth.signOut(a); user = null; familyCode = null; },
    // Создать семью: возвращает код, который нужно сообщить второму человеку.
    async createFamily() {
      const code = makeCode();
      // Один «пакет»: либо записалось всё, либо ничего (не будет семьи-сироты).
      const batch = fs.writeBatch(db);
      batch.set(fs.doc(db, 'families', code), { members: [user.uid] });
      batch.set(fs.doc(db, 'users', user.uid), { familyCode: code });
      await withTimeout(batch.commit());
      familyCode = code; remember(code); await startWatching();
      return code;
    },
    // Вступить в семью по коду.
    async joinFamily(code) {
      const clean = code.trim().toUpperCase();
      const batch = fs.writeBatch(db);
      batch.update(fs.doc(db, 'families', clean), { members: fs.arrayUnion(user.uid) });
      batch.set(fs.doc(db, 'users', user.uid), { familyCode: clean });
      await withTimeout(batch.commit());
      familyCode = clean; remember(clean); await startWatching();
    },

    // ----- те же методы, что у локального хранилища -----
    async addEntry(entry) {
      // id создаётся сразу, без сети. Если номер передан заранее (покупки из «Продуктов»), берём его:
      // тогда отметка с двух телефонов превратится в одну и ту же запись, а не в две.
      const { id: wanted, ...fields } = entry;
      const ref = wanted ? fs.doc(db, 'families', familyCode, 'entries', wanted) : fs.doc(fs.collection(db, 'families', familyCode, 'entries'));
      const full = { ...fields, createdAt: Date.now() };
      fs.setDoc(ref, full).catch(report);
      return { ...full, id: ref.id };
    },
    // Меняем поля записи; merge:true оставляет остальные поля (например createdAt) как были.
    async updateEntry(id, changes) { fs.setDoc(fs.doc(db, 'families', familyCode, 'entries', id), changes, { merge: true }).catch(report); },
    async deleteEntry(id) { fs.deleteDoc(fs.doc(db, 'families', familyCode, 'entries', id)).catch(report); },
    async listEntries() { return entries; },
    // Одна запись по номеру (или null, если её нет). В памяти лежит только выбранный месяц, поэтому при необходимости спрашиваем облако.
    async getEntry(id) {
      const known = entries.find((e) => e.id === id);
      if (known) return known;
      const snap = await withTimeout(fs.getDoc(fs.doc(db, 'families', familyCode, 'entries', id)), 10000);
      return snap.exists() ? { ...snap.data(), id } : null;
    },
    // Выбрали другой месяц на экране — переключаем подписку на него.
    setMonth(key) {
      if (key !== watchedMonth && familyCode) {
        watchedMonth = key; watchMonth();
      }
    },
    // Все записи за всё время: читаем один раз по кнопке «Выгрузить» (а не при каждом открытии).
    async listAllEntries() { return toList(await withTimeout(fs.getDocs(entriesRef()))); },
    async getSettings() { return settings; },
    async saveSettings(s) { settings = { ...DEFAULT_SETTINGS, ...s }; fs.setDoc(fs.doc(db, 'families', familyCode, 'meta', 'settings'), s).catch(report); notify(); },
    // ----- «Продукты» -----
    // Документ целиком (пустой {}, если его правда нет). Возвращаем копию, чтобы её случайно не испортили.
    // Если данных ещё нет совсем (первый запуск, подписка не успела ответить), спрашиваем облако напрямую.
    // Нет связи — будет ошибка, а не «пусто»: так «готовый набор» никогда не затрёт чужие данные.
    async getMeta(id) {
      watchMeta(id); // дальше следим и за этим документом (например, меню прошлого месяца)
      const have = metaDocs[id] && Object.keys(metaDocs[id]).length > 0;
      if (!have && !metaLoaded[id]) {
        const snap = await withTimeout(fs.getDoc(metaRef(id)), 10000);
        metaDocs[id] = snap.exists() ? snap.data() : {};
        metaLoaded[id] = true;
      }
      return JSON.parse(JSON.stringify(metaDocs[id] ?? {}));
    },
    // Дописать часть полей документа. Отдельные поля (merge), поэтому два телефона не затирают друг друга.
    // На экране видно сразу; если сети нет, запись лежит в очереди и уйдёт позже (в том числе после перезапуска).
    async patchMeta(id, changes) {
      if (!pending) throw new Error('Сначала нужно войти в семью'); // без семьи писать некуда
      const clean = JSON.parse(JSON.stringify(changes)); // Firestore не принимает undefined
      metaDocs[id] = deepMerge(metaDocs[id], clean);
      saveMetaCache(); notify();
      const qid = pending.add({ id, changes: clean });
      fs.setDoc(metaRef(id), clean, { merge: true }).then(() => pending.done(qid)).catch(sendFailed(qid));
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
