// Защита от забытого файла: всё, что приложение импортирует у себя же, должно быть в офлайн-кэше (sw.js).
// Иначе без сети приложение не запустится.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('все локальные файлы-модули перечислены в sw.js', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const listed = new Set([...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]));
  const files = readdirSync(new URL('..', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'sw.js' && f !== 'debug.js');
  const imported = new Set();
  for (const f of files) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/(?:from\s+|import\()\s*'\.\/([^']+\.js)'/g)) imported.add(m[1]);
  }
  imported.add('app.js'); // подключается из index.html
  for (const name of imported) assert.ok(listed.has(name), `${name} не указан в FILES в sw.js`);
});
