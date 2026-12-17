// Test dymny Workera: uruchamia `wrangler dev` z lokalną D1 i R2 (bez logowania, DEV_NO_AUTH=1)
// i sprawdza podstawowe ścieżki API. Dane są tymczasowe, lokalne (.wrangler/), nic nie idzie do chmury.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 8791, B = `http://localhost:${PORT}`;
const run = (args) => { const r = spawnSync('npx', ['wrangler', ...args], { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }); if (r.status) process.exit(r.status); };

rmSync('.wrangler/state', { recursive: true, force: true });
writeFileSync('.dev.vars', 'DEV_NO_AUTH=1\n');
run(['d1', 'execute', 'korepetycje', '--local', '--file=schema.sql']);

const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT)], { stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${ok ? '' : extra}`); if (!ok) failed++; };
const j = async (path, opt = {}) => { const r = await fetch(B + path, opt); const t = await r.text(); let d; try { d = JSON.parse(t) } catch { d = t } return { s: r.status, d }; };
const post = (path, body) => j(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(B + '/api/students')).ok) break } catch {} await sleep(1000); }
  let r = await j('/api/students'); check('lista uczniów jest pusta', r.s === 200 && Array.isArray(r.d) && r.d.length === 0, JSON.stringify(r));
  r = await post('/api/students', { imie: 'Ola', stawka: '80 zł' }); check('dodanie ucznia', r.s === 201 && r.d.stawka === 80, JSON.stringify(r));
  const id = r.d.id;
  r = await post(`/api/students/${id}/appointments`, { data: '2026-12-20', godzina: '17:00', powtorz: 3 }); check('3 terminy co tydzień', r.s === 201 && r.d.length === 3 && r.d[2].data === '2027-01-03', JSON.stringify(r));
  r = await post(`/api/students/${id}/lessons`, { data: '2026-12-20', czas: 60, kwota: 80, tablice: ['T1'] }); check('dodanie lekcji', r.s === 201 && r.d.tablice[0] === 'T1', JSON.stringify(r));
  const lid = r.d.id;
  r = await j(`/api/students/${id}/files?name=a.txt`, { method: 'POST', body: 'hello' }); check('upload pliku', r.s === 201 && r.d.name === 'a.txt', JSON.stringify(r));
  r = await j(`/api/students/${id}/files?name=a.txt`, { method: 'POST', body: 'hello' }); check('duplikat nazwy dostaje (2)', r.s === 201 && r.d.name === 'a (2).txt', JSON.stringify(r));
  r = await j(`/pliki/${id}/a.txt`); check('pobranie pliku', r.s === 200 && r.d === 'hello', JSON.stringify(r));
  r = await j(`/api/students/${id}/files/a.txt`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'b.txt' }) }); check('zmiana nazwy pliku', r.s === 200 && r.d.name === 'b.txt', JSON.stringify(r));
  r = await j(`/api/students/${id}/files/b.txt`, { method: 'DELETE' }); check('usunięcie pliku (kosz)', r.s === 200, JSON.stringify(r));
  r = await j(`/api/students/${id}/files`); check('lista plików bez usuniętego', r.s === 200 && r.d.length === 1 && r.d[0].name === 'a (2).txt', JSON.stringify(r));
  r = await j(`/api/students/${id}/lessons/${lid}`, { method: 'DELETE' }); check('usunięcie lekcji', r.s === 200, JSON.stringify(r));
  r = await j('/api/students'); check('uczeń ma 3 terminy, 0 lekcji, 1 plik', r.d[0].terminy.length === 3 && r.d[0].lekcje.length === 0 && r.d[0].liczbaPlikow === 1, JSON.stringify(r));
  r = await j(`/api/students/${id}`, { method: 'DELETE' }); check('usunięcie ucznia (kosz)', r.s === 200, JSON.stringify(r));
  r = await j('/api/students'); check('lista znów pusta', r.d.length === 0, JSON.stringify(r));
} finally {
  dev.kill();
  spawnSync('pkill', ['-f', `wrangler dev --port ${PORT}`]);
  rmSync('.dev.vars', { force: true });
}
console.log(failed ? `${failed} testów nie przeszło` : 'Wszystkie testy dymne przeszły');
process.exit(failed ? 1 : 0);
