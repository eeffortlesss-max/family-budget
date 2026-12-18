// firebase-store.js — общее облачное хранилище на двоих. Методы те же, что у createLocalStore,
// плюс вход по почте и код семьи. Файлы Firebase подгружаются с серверов Google.
const V = '10.14.1';
const BASE = `https://www.gstatic.com/firebasejs/${V}`;

const DEFAULT_SETTINGS = {
  currency: null,
  limits: {},
  goal: { monthlyAmount: 0 },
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
  // Автоопределение «длинных запросов» помогает, когда Safari или сеть блокируют обычное соединение.
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
    experimentalAutoDetectLongPolling: true,
  });
  // Если облако не отвечает дольше ms миллисекунд — понятная ошибка вместо вечного ожидания.
  const withTimeout = (promise, ms = 15000) => Promise.race([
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
  if (user) await loadFamilyCode();

  async function loadFamilyCode() {
    const snap = await withTimeout(fs.getDoc(fs.doc(db, 'users', user.uid)));
    familyCode = snap.exists() ? snap.data().familyCode : null;
    if (familyCode) await startWatching();
  }

  // Следим за записями и настройками семьи: любое изменение с любого телефона приходит сюда.
  // Возвращает обещание, которое выполнится, когда пришли ПЕРВЫЕ данные (записи и настройки).
  // Так приложение не покажет пустой экран и не затрёт настройки значениями по умолчанию.
  function startWatching() {
    stopWatching.forEach((f) => f());
    const entriesRef = fs.collection(db, 'families', familyCode, 'entries');
    const settingsRef = fs.doc(db, 'families', familyCode, 'meta', 'settings');
    const got = { e: false, s: false };
    return new Promise((resolve) => {
      const check = () => { if (got.e && got.s) resolve(); };
      stopWatching = [
        fs.onSnapshot(entriesRef,
          (snap) => { entries = snap.docs.map((d) => ({ ...d.data(), id: d.id })); got.e = true; notify(); check(); },
          (err) => { console.error('entries:', err); got.e = true; check(); }),
        fs.onSnapshot(settingsRef,
          (snap) => { settings = { ...DEFAULT_SETTINGS, ...(snap.exists() ? snap.data() : {}) }; got.s = true; notify(); check(); },
          (err) => { console.error('settings:', err); got.s = true; check(); }),
      ];
    });
  }
  // Запись в облако НЕ ждём: без интернета Firestore подтверждает её только потом.
  // Запись уже сразу видна на экране, а отправится сама, когда появится сеть.
  const report = (err) => console.error('Не удалось отправить в облако:', err);

  return {
    // ----- вход и семья -----
    currentUser: () => (user ? { email: user.email, familyCode } : null),
    async signUp(email, password) { user = (await auth.createUserWithEmailAndPassword(a, email, password)).user; familyCode = null; },
    async signIn(email, password) { user = (await auth.signInWithEmailAndPassword(a, email, password)).user; await loadFamilyCode(); },
    async signOut() { stopWatching.forEach((f) => f()); await auth.signOut(a); user = null; familyCode = null; },
    // Создать семью: возвращает код, который нужно сообщить второму человеку.
    async createFamily() {
      const code = makeCode();
      // Один «пакет»: либо записалось всё, либо ничего (не будет семьи-сироты).
      const batch = fs.writeBatch(db);
      batch.set(fs.doc(db, 'families', code), { members: [user.uid] });
      batch.set(fs.doc(db, 'users', user.uid), { familyCode: code });
      await withTimeout(batch.commit());
      familyCode = code; await startWatching();
      return code;
    },
    // Вступить в семью по коду.
    async joinFamily(code) {
      const clean = code.trim().toUpperCase();
      const batch = fs.writeBatch(db);
      batch.update(fs.doc(db, 'families', clean), { members: fs.arrayUnion(user.uid) });
      batch.set(fs.doc(db, 'users', user.uid), { familyCode: clean });
      await withTimeout(batch.commit());
      familyCode = clean; await startWatching();
    },

    // ----- те же методы, что у локального хранилища -----
    async addEntry(entry) {
      const ref = fs.doc(fs.collection(db, 'families', familyCode, 'entries')); // id создаётся сразу, без сети
      const full = { ...entry, createdAt: Date.now() };
      fs.setDoc(ref, full).catch(report);
      return { ...full, id: ref.id };
    },
    async deleteEntry(id) { fs.deleteDoc(fs.doc(db, 'families', familyCode, 'entries', id)).catch(report); },
    async listEntries() { return entries; },
    async getSettings() { return settings; },
    async saveSettings(s) { settings = { ...DEFAULT_SETTINGS, ...s }; fs.setDoc(fs.doc(db, 'families', familyCode, 'meta', 'settings'), s).catch(report); notify(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
