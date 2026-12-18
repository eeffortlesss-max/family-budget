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
  const db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache() });

  let user = null; // { uid, email }
  let familyCode = null;
  let entries = [];
  let settings = DEFAULT_SETTINGS;
  const listeners = new Set();
  let stopWatching = [];
  const notify = () => listeners.forEach((fn) => fn());

  // Ждём, пока Firebase сообщит, вошёл ли человек (при открытии приложения).
  await new Promise((resolve) => {
    const off = auth.onAuthStateChanged(a, (u) => { user = u; off(); resolve(); });
  });
  if (user) await loadFamilyCode();

  async function loadFamilyCode() {
    const snap = await fs.getDoc(fs.doc(db, 'users', user.uid));
    familyCode = snap.exists() ? snap.data().familyCode : null;
    if (familyCode) startWatching();
  }

  // Следим за записями и настройками семьи: любое изменение с любого телефона приходит сюда.
  function startWatching() {
    stopWatching.forEach((f) => f());
    const entriesRef = fs.collection(db, 'families', familyCode, 'entries');
    const settingsRef = fs.doc(db, 'families', familyCode, 'meta', 'settings');
    stopWatching = [
      fs.onSnapshot(entriesRef, (snap) => { entries = snap.docs.map((d) => ({ ...d.data(), id: d.id })); notify(); }),
      fs.onSnapshot(settingsRef, (snap) => { settings = { ...DEFAULT_SETTINGS, ...(snap.exists() ? snap.data() : {}) }; notify(); }),
    ];
  }

  return {
    // ----- вход и семья -----
    currentUser: () => (user ? { email: user.email, familyCode } : null),
    async signUp(email, password) { user = (await auth.createUserWithEmailAndPassword(a, email, password)).user; familyCode = null; },
    async signIn(email, password) { user = (await auth.signInWithEmailAndPassword(a, email, password)).user; await loadFamilyCode(); },
    async signOut() { stopWatching.forEach((f) => f()); await auth.signOut(a); user = null; familyCode = null; },
    // Создать семью: возвращает код, который нужно сообщить второму человеку.
    async createFamily() {
      const code = makeCode();
      await fs.setDoc(fs.doc(db, 'families', code), { members: [user.uid] });
      await fs.setDoc(fs.doc(db, 'users', user.uid), { familyCode: code });
      familyCode = code; startWatching();
      return code;
    },
    // Вступить в семью по коду.
    async joinFamily(code) {
      const clean = code.trim().toUpperCase();
      await fs.updateDoc(fs.doc(db, 'families', clean), { members: fs.arrayUnion(user.uid) });
      await fs.setDoc(fs.doc(db, 'users', user.uid), { familyCode: clean });
      familyCode = clean; startWatching();
    },

    // ----- те же методы, что у локального хранилища -----
    async addEntry(entry) {
      const ref = await fs.addDoc(fs.collection(db, 'families', familyCode, 'entries'), entry);
      return { ...entry, id: ref.id };
    },
    async deleteEntry(id) { await fs.deleteDoc(fs.doc(db, 'families', familyCode, 'entries', id)); },
    async listEntries() { return entries; },
    async getSettings() { return settings; },
    async saveSettings(s) { await fs.setDoc(fs.doc(db, 'families', familyCode, 'meta', 'settings'), s); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
