// scripts/update-fuel.mjs — берёт цену бензина А-95 (Тирасполь, рубли) со страницы Шерифа и пишет fuel.json.
// Запускается автоматически раз в день (.github/workflows/update-fuel.yml). Вручную: node scripts/update-fuel.mjs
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

// Главная часть: скачать, разобрать, записать (только если цена изменилась или файла нет)
async function main() {
  const res = await fetch(URL_PAGE, { headers: { 'user-agent': 'family-budget-fuel-updater' } });
  if (!res.ok) throw new Error(`Сайт ответил ${res.status}`);
  const a95 = parseA95(await res.text());
  const file = new URL('../fuel.json', import.meta.url);
  let old = {}; try { old = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { /* файла ещё нет */ }
  const today = new Date().toISOString().slice(0, 10);
  if (old.a95 === a95 && old.updated === today) return console.log('Без изменений');
  writeFileSync(file, JSON.stringify({ a95, updated: today, source: 'sheriff.md, Тирасполь' }, null, 2) + '\n');
  console.log(`А-95: ${a95 / 100} руб (было ${old.a95 ? old.a95 / 100 : '—'})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
