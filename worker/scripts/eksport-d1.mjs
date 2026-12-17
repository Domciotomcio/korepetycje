// Zamienia dane/db.json na polecenia SQL dla D1.
// Użycie: node scripts/eksport-d1.mjs ../dane/db.json ../dane/migracja.sql
import { readFileSync, writeFileSync } from 'node:fs';
const [,, src, dst] = process.argv;
if (!src || !dst) { console.error('Użycie: node eksport-d1.mjs <db.json> <wynik.sql>'); process.exit(1); }
const db = JSON.parse(readFileSync(src, 'utf8'));
const q = v => v == null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.').match(/\d+(\.\d+)?/)?.[0] ?? ''); return Number.isFinite(n) ? n : 0; };
const out = [];
let u = 0, l = 0, t = 0;
for (const s of db.students || []) {
  out.push(`INSERT OR REPLACE INTO uczniowie (id,imie,nazwisko,przedmiot,klasa,link,notatki,stawka,utworzono) VALUES (${[s.id, s.imie ?? '', s.nazwisko ?? '', s.przedmiot ?? '', s.klasa ?? '', s.link ?? '', s.notatki ?? ''].map(q).join(',')},${num(s.stawka)},${Number(s.utworzono) || Date.now()});`);
  u++;
  for (const x of s.lekcje || []) {
    out.push(`INSERT OR REPLACE INTO lekcje (id,uczen_id,data,czas,temat,zadane,kwota,zaplacone,tablica) VALUES (${[x.id, s.id, x.data].map(q).join(',')},${Number(x.czas) || 0},${q(x.temat ?? '')},${q(x.zadane ?? '')},${num(x.kwota)},${x.zaplacone ? 1 : 0},${q((x.tablice || [])[0] ?? null)});`);
    l++;
  }
  for (const a of s.terminy || []) {
    out.push(`INSERT OR REPLACE INTO terminy (id,uczen_id,data,godzina,czas,temat) VALUES (${[a.id, s.id, a.data, a.godzina].map(q).join(',')},${Number(a.czas) || 60},${q(a.temat ?? '')});`);
    t++;
  }
}
writeFileSync(dst, out.join('\n') + '\n');
console.log(`Zapisano ${dst}: uczniowie ${u}, lekcje ${l}, terminy ${t}`);
