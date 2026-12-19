// scripts/update-data.mjs — раз в день обновляет два файла для приложения:
//   fuel.json  — цена бензина А-95 (Тирасполь, рубли) со страницы Шерифа;
//   rates.json — официальный курс USD и EUR Приднестровского республиканского банка (cbpmr.net).
// Запускается автоматически (.github/workflows/update-data.yml). Вручную: node scripts/update-data.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const URL_PAGE = 'https://sheriff.md/activities/nefteprodukty/ceny_po_regionam/';

// Достаёт из страницы цену А-95 в копейках (25,90 -> 2590). На странице цена разбита на «рубли» и «копейки».
// Берём первый город (Тирасполь), блок «руб». Если вёрстка изменилась — бросаем ошибку, старый fuel.json не трогаем.
export function parseA95(html) {
  const city = String(html).split('city-01-view')[1];
  const ru = city?.split('p-inner ru')[1]?.split('p-inner en')[0];
  const m = ru?.match(/class="item f-95">\s*<span class="first">(\d+)<\/span>[\s\S]*?<span class="last">(\d+)<\/span>/);
  if (!m) throw new Error('Не нашёл цену А-95 на странице');
  const kop = Number(m[1]) * 100 + Number(m[2]);
  if (!(kop >= 1000 && kop <= 10000)) throw new Error(`Странная цена А-95: ${kop} коп.`);
  return kop;
}

const URL_RATES = 'https://cbpmr.net/';

// Достаёт официальный курс USD и EUR (в копейках за единицу: 16,1000 -> 1610) и дату курса со страницы банка.
// Курс на странице с 4 знаками после точки, округляем до копейки.
export function parseRates(html) {
  const text = String(html);
  const at = text.indexOf('Официальный курс');
  const block = at >= 0 ? text.slice(at, at + 3000) : '';
  const get = (cur) => {
    const m = block.match(new RegExp(`<h12>${cur}</h12>[\\s\\S]*?<h12>(\\d+(?:\\.\\d+)?)</h12>`));
    const kop = m ? Math.round(parseFloat(m[1]) * 100) : 0;
    if (!(kop >= 500 && kop <= 5000)) throw new Error(`Странный курс ${cur}: ${kop}`);
    return kop;
  };
  const d = block.match(/(\d\d)\.(\d\d)\.(\d{4})/);
  return { USD: get('USD'), EUR: get('EUR'), date: d ? `${d[3]}-${d[2]}-${d[1]}` : '' };
}

async function load(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'family-budget-updater' } });
  if (!res.ok) throw new Error(`Сайт ${url} ответил ${res.status}`);
  return res.text();
}
// Записывает файл, если данные изменились (или день сменился). Ошибка одного источника не мешает другому.
function save(name, data) {
  const file = new URL(`../${name}`, import.meta.url);
  let old = {}; try { old = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { /* файла ещё нет */ }
  if (JSON.stringify(old) === JSON.stringify(data)) return console.log(`${name}: без изменений`);
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  console.log(`${name}: обновлён`, JSON.stringify(data));
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  let failed = 0;
  try { save('fuel.json', { a95: parseA95(await load(URL_PAGE)), updated: today, source: 'sheriff.md, Тирасполь' }); } catch (e) { failed++; console.error('Бензин:', e.message); }
  try { save('rates.json', { ...parseRates(await load(URL_RATES)), updated: today, source: 'cbpmr.net, официальный курс' }); } catch (e) { failed++; console.error('Курс:', e.message); }
  if (failed === 2) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
