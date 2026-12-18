# Семейный бюджет — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Общий бюджет на двоих как PWA: траты/доходы, лимиты по категориям, цель накопления, итоги месяца.

**Architecture:** Чистая логика расчётов (`logic.js`) отделена от хранилища (`store.js` — интерфейс, две реализации: localStorage и Firebase) и от интерфейса (`app.js`). Сначала всё работает на localStorage, затем подключается Firebase с тем же интерфейсом.

**Tech Stack:** Простой JavaScript (ES-модули, без фреймворков, комментарии на русском), HTML/CSS, Firebase Auth + Firestore + Hosting (SDK по CDN), тесты логики через `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-18-family-budget-design.md`

## Global Constraints

- Интерфейс на русском; код простой, с подробными комментариями простыми словами.
- Без сборщиков и фреймворков; запуск = открыть `index.html` через любой статический сервер.
- Работает на iPhone (Safari) и Android (Chrome), ширина от 375px, без горизонтального скролла.
- Внести трату — не больше 10 секунд (одна кнопка «+», сумма, категория, «Сохранить»).
- Суммы хранятся целыми числами в минимальных единицах валюты (копейки/баны), чтобы не было ошибок округления.
- Валюта выбирается в настройках, не зашита в код.
- Работа без интернета: записи копятся и отправляются позже.

## Review Focus

- Трата с суммой 0, отрицательной или пустой: форма не сохраняет, показывает понятную подсказку.
- Ввод суммы с запятой («1250,50») и точкой: оба считаются верно.
- Месяц без записей: главный экран показывает нули и пустое состояние с кнопкой «Добавить», не ошибку.
- Трата, внесённая 31-го в 23:59 по местному времени, попадает в свой месяц, а не в следующий.
- Расходы превысили доход/лимит: «Осталось» становится отрицательным и красным, полоса не вылезает за рамку.

## Структура файлов

- `index.html`, `style.css` — каркас и стили.
- `logic.js` — чистые функции расчётов (без доступа к DOM и сети).
- `store.js` — интерфейс хранилища + `createLocalStore()`.
- `firebase-store.js` — `createFirebaseStore(config)` с тем же интерфейсом, вход и код семьи.
- `app.js` — экраны и обработчики.
- `manifest.json`, `sw.js`, `icons/` — установка на главный экран и офлайн.
- `tests/logic.test.js` — тесты логики.
- `SETUP.md` — пошаговая инструкция по Firebase для пользователя.

---

### Task 1: Логика расчётов

**Files:** Create `logic.js`, `tests/logic.test.js`

**Interfaces:**
- Produces:
  - `parseAmount(text: string): number|null` — «1250,50» → `125050`; пусто/0/отрицательное/нечисло → `null`.
  - `monthKey(date: Date): string` — `"2026-12"` по местному времени.
  - `monthTotals(entries: Entry[], month: string): {income, expense, left}` (в минимальных единицах).
  - `categoryStatus(entries: Entry[], month: string, limits: Record<string, number>): Array<{category, spent, limit, ratio, state: 'ok'|'warn'|'over'}>` (`warn` при ≥80% лимита, `over` при >100%).
  - `savingsProgress(entries: Entry[], month: string, goal: {monthlyAmount: number}): {saved, target, ratio, onTrack}`; `ratio` не больше 1 для полосы.
  - `Entry = {id, type: 'income'|'expense'|'saving', amount, category, who, date: 'YYYY-MM-DD'}`.

- [ ] **Step 1: Тесты** в `tests/logic.test.js`: `parseAmount('1250,50') === 125050`, `parseAmount('1250.5') === 125050`, `parseAmount('0') === null`, `parseAmount('-5') === null`, `parseAmount('') === null`; `monthKey(new Date(2026, 11, 31, 23, 59)) === '2026-12'`; `monthTotals` на пустом списке даёт `{income:0, expense:0, left:0}`; расход больше дохода даёт отрицательный `left`; `categoryStatus` даёт `ok` на 50%, `warn` на 80%, `over` на 101%; `savingsProgress` с `saved` больше цели возвращает `ratio === 1`.
- [ ] **Step 2: Запустить `node --test tests/`**, ожидается FAIL (функции не определены).
- [ ] **Step 3: Реализовать функции** в `logic.js` по сигнатурам выше (экспорт через `export`; `node --test` с `"type": "module"` в `package.json`).
- [ ] **Step 4: Запустить `node --test tests/`**, ожидается PASS всех тестов.
- [ ] **Step 5: Commit** `logic.js`, `tests/logic.test.js`, `package.json`.

### Task 2: Хранилище (локальное)

**Files:** Create `store.js`, `tests/store.test.js`

**Interfaces:**
- Produces: `createLocalStore(storage = localStorage)` возвращает объект с методами:
  - `addEntry(entry: Omit<Entry,'id'>): Promise<Entry>`, `deleteEntry(id): Promise<void>`
  - `listEntries(): Promise<Entry[]>`
  - `getSettings(): Promise<{currency, limits, goal, who}>`, `saveSettings(settings): Promise<void>`
  - `subscribe(callback: () => void): () => void` — вызывается при любом изменении, возвращает функцию отписки.

- [ ] **Step 1: Тесты** (подставляется простой объект вместо `localStorage`): добавленная запись возвращается из `listEntries` с `id`; `deleteEntry` убирает её; `subscribe` вызывается после `addEntry`; настройки по умолчанию содержат `limits: {}` и валюту `null` (приложение просит выбрать при первом запуске).
- [ ] **Step 2: Запустить** `node --test tests/`, ожидается FAIL.
- [ ] **Step 3: Реализовать** `createLocalStore`; один JSON-ключ в хранилище; `id` — `Date.now().toString(36)` + случайный хвост.
- [ ] **Step 4: Запустить**, ожидается PASS.
- [ ] **Step 5: Commit.**

### Task 3: Экраны и стили

**Files:** Create `index.html`, `style.css`, `app.js`

**Interfaces:**
- Consumes: `logic.js` (все функции), `createLocalStore` из `store.js`.
- Produces: `app.js` с `start(store)` — запускает приложение на любом хранилище с интерфейсом Task 2.

- [ ] **Step 1: Каркас** `index.html` с нижней панелью из 5 вкладок (Главная, Бюджет, Накопления, Итоги, Настройки) и плавающей кнопкой «+»; `style.css` мобильный, от 375px, тёмная и светлая тема по системной.
- [ ] **Step 2: Главный экран:** «Осталось на месяц», полоса к цели накопления, последние 10 записей, пустое состояние с кнопкой «Добавить трату». Отрицательный остаток красный.
- [ ] **Step 3: Форма добавления** (лист снизу): сумма (через `parseAmount`, под полем подпись «Введите сумму больше нуля» при ошибке), доход/трата/накопление, категория (по умолчанию: продукты, транспорт, кафе, дом, дети, здоровье, другое), кто (из настроек), дата (сегодня). Кнопка «Сохранить»; удаление записи со свайпа или кнопкой с подтверждением «Удалить трату 350 ₽?».
- [ ] **Step 4: Бюджет** (лимиты по категориям, цвета `ok/warn/over` из `categoryStatus`), **Накопления** (цель в месяц, `savingsProgress`), **Итоги** (простая столбчатая диаграмма по категориям на `<canvas>` или div-ах без библиотек), **Настройки** (валюта при первом запуске, имена двоих, список категорий).
- [ ] **Step 5: Проверить в браузере** через Playwright на 375px: добавить трату «1250,50», убедиться что остаток изменился; пустой месяц не даёт ошибок в консоли; горизонтального скролла нет. Снять скриншот.
- [ ] **Step 6: Commit.**

### Task 4: Установка на главный экран и офлайн

**Files:** Create `manifest.json`, `sw.js`, `icons/icon-192.png`, `icons/icon-512.png`; Modify `index.html`

- [ ] **Step 1:** `manifest.json` (имя «Семейный бюджет», `display: standalone`, иконки), подключить в `index.html` вместе с `<meta name="apple-mobile-web-app-capable">` и `apple-touch-icon` (нужно для iPhone).
- [ ] **Step 2:** `sw.js` кэширует файлы приложения; `app.js` регистрирует его.
- [ ] **Step 3: Проверить:** в Playwright загрузить страницу, отключить сеть (`context.setOffline(true)`), перезагрузить — страница открывается и запись добавляется.
- [ ] **Step 4: Commit.**

### Task 5: Общие данные через Firebase

**Files:** Create `firebase-store.js`, `firebase-config.js` (шаблон с пустыми полями), `firestore.rules`, `SETUP.md`; Modify `app.js`

**Interfaces:**
- Consumes: интерфейс хранилища из Task 2.
- Produces: `createFirebaseStore(config): Promise<store>` с тем же набором методов плюс `signIn(email, password)`, `signUp(email, password)`, `createFamily(): Promise<string>` (возвращает код семьи), `joinFamily(code): Promise<void>`, `currentUser(): {email, familyCode}|null`.

- [ ] **Step 1:** `firebase-store.js` на Firebase SDK по CDN: данные в `families/{code}/entries` и `families/{code}/settings`; включить офлайн-кэш Firestore.
- [ ] **Step 2:** `firestore.rules`: читать и писать `families/{code}/**` может только участник семьи (его почта/uid записаны в `families/{code}.members`); без входа доступа нет.
- [ ] **Step 3:** Экран входа в `app.js`: «Войти» / «Создать аккаунт», затем «Создать семью» (показать код крупно с кнопкой «Скопировать») или «Ввести код семьи». Если `firebase-config.js` пуст, приложение работает на локальном хранилище и показывает подсказку «Облако не подключено».
- [ ] **Step 4:** `SETUP.md` на русском простыми словами: создать проект Firebase, включить вход по почте, создать Firestore, вставить настройки в `firebase-config.js`, вставить `firestore.rules`, выложить на Hosting; для каждого шага — что нажать.
- [ ] **Step 5: Проверить** с Firebase Emulator (если доступен в окружении) или вручную по `SETUP.md` вместе с пользователем: запись с одного устройства появляется на втором.
- [ ] **Step 6: Commit.**
