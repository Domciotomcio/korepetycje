// Wgrywa pliki z dane/pliki/<id>/ do R2 i tworzy SQL z listą plików (tabela "pliki").
// Użycie: node scripts/wgraj-pliki.mjs ../dane/pliki korepetycje-pliki [--dry]
// Wymaga wcześniejszego: npx wrangler login
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const [,, root, bucket, flag] = process.argv;
if (!root || !bucket) { console.error('Użycie: node wgraj-pliki.mjs <dane/pliki> <bucket> [--dry]'); process.exit(1); }
const q = v => `'${String(v).replace(/'/g, "''")}'`;
const sql = [];
let n = 0;
for (const id of readdirSync(root)) {
  if (!/^[a-f0-9]{12}$/.test(id)) continue;
  for (const name of readdirSync(join(root, id))) {
    const full = join(root, id, name), st = statSync(full);
    if (!st.isFile()) continue;
    const key = `${id}/${name}`;
    if (flag !== '--dry') {
      const r = spawnSync('npx', ['wrangler', 'r2', 'object', 'put', `${bucket}/${key}`, '--file', full, '--remote'], { stdio: 'inherit', shell: process.platform === 'win32' });
      if (r.status !== 0) { console.error('Błąd przy', key); process.exit(1); }
    }
    sql.push(`INSERT OR REPLACE INTO pliki (klucz,uczen_id,nazwa,rozmiar,dodano) VALUES (${q(key)},${q(id)},${q(name)},${st.size},${Math.round(st.mtimeMs)});`);
    n++;
  }
}
writeFileSync(join(root, '..', 'migracja-pliki.sql'), sql.join('\n') + '\n');
console.log(`${flag === '--dry' ? 'Test (bez wgrywania): ' : 'Wgrano '}${n} plików. SQL: dane/migracja-pliki.sql`);
