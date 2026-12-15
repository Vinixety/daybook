// Writes merge test cases computed by the web app's own store.merge(), so the Kotlin port can be
// checked against it: node android/tools/merge-fixtures.mjs
import { merge, COLS } from '../../js/store.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'test', 'resources', 'merge');
mkdirSync(dir, { recursive: true });
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const now = Date.now(), DAY = 864e5;
const ids = Array.from({ length: 12 }, (_, i) => 'r' + i);
function doc() {
  // seededTreats: the web app adds its Sunday reminder once; the Android copy doesn't need to.
  const d = { v: 1, updated: Math.floor(now - rnd() * DAY), settings: { u: Math.floor(now - rnd() * DAY), name: rnd() > .5 ? 'A' : 'B', theme: 'system', seededTreats: true } };
  if (rnd() < .3) d.extra = 'x' + Math.floor(rnd() * 9); // a field from a newer version
  for (const c of COLS) {
    d[c] = [];
    for (const id of ids) {
      if (rnd() < .45) continue;
      const x = { id, u: Math.floor(now - rnd() * 200 * DAY), title: 't' + Math.floor(rnd() * 100) };
      if (rnd() < .25) x.del = 1;
      d[c].push(x);
    }
  }
  return d;
}
for (let i = 0; i < 25; i++) {
  const a = doc(), b = doc();
  const m = merge(a, b);
  const pick = d => Object.fromEntries([['settings_u', d.settings.u], ['updated', d.updated], ['extra', d.extra ?? null], ...COLS.map(c => [c, Object.fromEntries(d[c].map(x => [x.id, [x.u, x.title, x.del ? 1 : 0]]))])]);
  writeFileSync(path.join(dir, `case${i}.json`), JSON.stringify({ now, a, b, expected: pick(m) }));
}
console.log('wrote 25 cases to', dir);
