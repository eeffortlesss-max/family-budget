// store.js — хранилище данных. Сейчас всё лежит в телефоне (localStorage).
// Позже файл firebase-store.js даст такой же набор методов, но с общим облаком.

import { deepMerge } from './food-data.js';

const KEY = 'family-budget-v1';

const DEFAULT_SETTINGS = {
  currency: null, // выбирается при первом запуске
  limits: {}, // лимиты по категориям в копейках
  goal: { monthlyAmount: 0 }, // сколько откладываем в месяц
  bigGoal: { name: '', target: 0, date: '' }, // одна большая цель
  who: ['Я', 'Вторая половинка'],
  categories: ['продукты', 'транспорт', 'кафе', 'дом', 'дети', 'здоровье', 'другое'],
};

export function createLocalStore(storage = globalThis.localStorage) {
  const listeners = new Set();

  // Читаем всё из хранилища; если пусто — начинаем с чистого листа.
  function load() {
    const raw = storage.getItem(KEY);
    return raw ? JSON.parse(raw) : { entries: [], settings: DEFAULT_SETTINGS, meta: {} };
  }
  function save(data) {
    storage.setItem(KEY, JSON.stringify(data));
    listeners.forEach((fn) => fn()); // сообщаем экранам, что данные изменились
  }

  return {
    async addEntry(entry) {
      const data = load();
      // Если номер (id) передан заранее, повторная запись с тем же номером заменяет прежнюю, а не дублирует её.
      const id = entry.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const full = { ...entry, createdAt: Date.now(), id };
      data.entries = data.entries.filter((e) => e.id !== id);
      data.entries.push(full);
      save(data);
      return full;
    },
    // Меняем часть полей записи (сумму, категорию…), остальное не трогаем.
    async updateEntry(id, changes) {
      const data = load();
      data.entries = data.entries.map((e) => (e.id === id ? { ...e, ...changes, id: e.id, createdAt: e.createdAt } : e));
      save(data);
    },
    async deleteEntry(id) {
      const data = load();
      data.entries = data.entries.filter((e) => e.id !== id);
      save(data);
    },
    async listEntries() {
      return load().entries;
    },
    // Одна запись по номеру (или null, если её нет).
    async getEntry(id) {
      return load().entries.find((e) => e.id === id) || null;
    },
    // Все записи за всё время (для выгрузки). Здесь всё и так лежит в телефоне.
    async listAllEntries() {
      return load().entries;
    },
    setMonth() {}, // в облачной версии нужен, здесь данные и так все под рукой
    async getSettings() {
      return { ...DEFAULT_SETTINGS, ...load().settings };
    },
    async saveSettings(settings) {
      const data = load();
      data.settings = settings;
      save(data);
    },
    // ----- «Продукты»: документы products, recipes, menu-ГГГГ-ММ (в облаке это папка meta) -----
    // Вернуть документ целиком (пустой {}, если ещё нет). Это копия: править её напрямую нельзя.
    async getMeta(id) {
      return JSON.parse(JSON.stringify(load().meta?.[id] ?? {}));
    },
    // Дописать часть полей документа, остальное не трогаем (как merge в облаке).
    async patchMeta(id, changes) {
      const data = load();
      data.meta = data.meta || {}; // у старых данных этого раздела ещё нет
      data.meta[id] = deepMerge(data.meta[id], JSON.parse(JSON.stringify(changes)));
      save(data);
    },
    // Подписка на изменения. Возвращает функцию «отписаться».
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
