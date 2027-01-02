// sms-logic.js — разбор СМС от банка (Агропромбанк, номер 1661). Тут только текст и цифры, без кнопок.
// Понимает три вида сообщений:
//   «Покупка на сумму 165,00 RUB по карте **1234 Баланс …»  -> трата
//   «Наличные по карте **1234 на сумму 318,50 RUB Баланс …» -> трата (снятие наличных)
//   «Перевод на сумму 1,00 RUB по карте **1234 Баланс …» -> трата (исходящий перевод)
//   «Перевод на карту *1234 от Иван И. зачислен, 150,00 RUB» и «Пополнение счета по карте …, 150,00 RUB» -> доход
// Всё остальное (что мы не знаем) не угадываем: возвращаем null, человек введёт вручную.
// Суммы — целые копейки (165,00 -> 16500).

// Текст «3 482,73» или «12,00» -> 348273 / 1200. Пробелы внутри числа (тысячи) разрешены.
const NUM = '(\\d{1,3}(?:[\\s\\u00a0]\\d{3})+|\\d+)[.,](\\d{2})';
const toKop = (whole, frac) => Number(String(whole).replace(/\D/g, '')) * 100 + Number(frac);

// Один текст одного СМС -> { kind, amount, cur, from } или null.
// kind: 'expense' (покупка), 'cash' (наличные), 'transfer' (исходящий перевод), 'income' (пополнение)
export function parseSms(raw) {
  // Чистим текст: одинаковые пробелы, без всего, что после слова «Баланс» (баланс — не сумма операции)
  const text = String(raw ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
  const body = text.split(/баланс/i)[0];
  const cur = (body.match(/\b(RUB|USD|EUR|MDL)\b/) || [])[1] || '';

  if (/^(покупка|наличные)(?!\p{L})/iu.test(body) || /^перевод на сумму/i.test(body)) {
    const m = body.match(new RegExp(`на сумму\\s+${NUM}`, 'i'));
    if (!m) return null;
    const amount = toKop(m[1], m[2]);
    const kind = /^наличные/i.test(body) ? 'cash' : /^перевод/i.test(body) ? 'transfer' : 'expense';
    return amount > 0 ? { kind, amount, cur, from: '' } : null;
  }
  if (/зачислен|пополнение/i.test(body)) {
    // Сумма — число с копейками, за которым идёт валюта (номер карты «0563» копеек не имеет, его не заденет)
    const m = body.match(new RegExp(`${NUM}\\s*(?:RUB|USD|EUR|MDL)\\b`));
    if (!m) return null;
    const amount = toKop(m[1], m[2]);
    const f = body.match(/(?:^|\s)от\s+(.+?)\s+зачислен/i);
    return amount > 0 ? { kind: 'income', amount, cur, from: f ? f[1].trim() : '' } : null;
  }
  return null;
}

// Вставили сразу несколько СМС подряд — разбираем каждое (непонятные пропускаем).
export function parseSmsAll(raw) {
  const text = String(raw ?? '');
  const parts = text.split(/(?=(?:покупка|наличные|перевод на карту|перевод на сумму|пополнение счета)(?!\p{L}))/iu);
  return parts.map(parseSms).filter(Boolean);
}
