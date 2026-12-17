// Korepetycje – wersja na Cloudflare Workers.
// Te same adresy co server.js (/api/students..., /pliki/<id>/<nazwa>), ale dane są w D1,
// a pliki i tablice w R2. Interfejs (folder ../public) serwują Static Assets.
// Dostęp: Cloudflare Access przed całym Workerem + sprawdzenie tokenu Access tutaj (auth.js).
import { checkAccess } from './auth.js';

const MAX_UPLOAD = 100 * 1024 * 1024;           // limit darmowego planu na jedno zapytanie
const STORAGE_LIMIT = 9 * 1024 * 1024 * 1024;   // bezpiecznik: R2 jest darmowe do 10 GB

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

const json = (code, body, headers = {}) => new Response(JSON.stringify(body), {
  status: code,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...headers },
});
const text = (code, body) => new Response(body, {
  status: code, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
});

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8',
};
const extOf = n => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i).toLowerCase() : ''; };

// ---------- czyszczenie danych (jak w server.js) ----------
function toRate(v) {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.').match(/\d+(\.\d+)?/)?.[0] ?? '');
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n * 100) / 100, 0), 100000) : 0;
}
function safeName(name) {
  let n = String(name || 'plik').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().replace(/^\.+/, '');
  if (!n) n = 'plik';
  return n.slice(0, 150);
}
const validId = id => /^[a-f0-9]{12}$/.test(id);
const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');

const STUDENT_FIELDS = ['imie', 'nazwisko', 'przedmiot', 'klasa', 'link', 'notatki', 'stawka'];
function cleanStudent(input) {
  const out = {};
  for (const f of STUDENT_FIELDS) {
    out[f] = f === 'stawka' ? toRate(input[f]) : String(input[f] ?? '').slice(0, f === 'notatki' ? 20000 : 500);
  }
  return out;
}
function todayWarsaw() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(new Date()); // RRRR-MM-DD
}
function cleanLesson(input) {
  const data = /^\d{4}-\d{2}-\d{2}$/.test(String(input.data)) ? String(input.data) : todayWarsaw();
  const num = (v, max) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0; };
  return {
    data,
    czas: Math.round(num(input.czas, 600)),
    temat: String(input.temat ?? '').slice(0, 2000),
    zadane: String(input.zadane ?? '').slice(0, 2000),
    kwota: Math.round(num(input.kwota, 100000) * 100) / 100,
    zaplacone: input.zaplacone === true || input.zaplacone === 'true',
    tablice: (Array.isArray(input.tablice) ? input.tablice : [])
      .map(x => String(x).slice(0, 200)).filter(Boolean).slice(0, 1),
  };
}
function cleanAppt(input) {
  const base = cleanLesson({ data: input.data, czas: input.czas == null || input.czas === '' ? 60 : input.czas });
  return {
    data: base.data,
    godzina: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.godzina)) ? String(input.godzina) : '16:00',
    czas: base.czas || 60,
    temat: String(input.temat ?? '').slice(0, 500),
  };
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ---------- wiersze bazy -> JSON jak w db.json ----------
const lessonOut = r => ({
  id: r.id, data: r.data, czas: r.czas, temat: r.temat, zadane: r.zadane, kwota: r.kwota,
  zaplacone: !!r.zaplacone, tablice: r.tablica ? [r.tablica] : [],
});
const apptOut = r => ({ id: r.id, data: r.data, godzina: r.godzina, czas: r.czas, temat: r.temat });
const studentOut = (r, lekcje = [], terminy = []) => ({
  id: r.id, imie: r.imie, nazwisko: r.nazwisko, przedmiot: r.przedmiot, klasa: r.klasa, link: r.link,
  notatki: r.notatki, stawka: r.stawka, utworzono: r.utworzono, terminy, lekcje,
});

async function readJson(req, limit = 1e6) {
  const t = await req.text();
  if (t.length > limit) throw new HttpError(413, 'Za duże dane');
  try { return JSON.parse(t || '{}'); } catch { throw new HttpError(400, 'Złe dane JSON'); }
}

async function getStudent(db, id) {
  const s = await db.prepare('SELECT * FROM uczniowie WHERE id = ? AND usunieto IS NULL').bind(id).first();
  if (!s) return null;
  const [l, t] = await db.batch([
    db.prepare('SELECT * FROM lekcje WHERE uczen_id = ? ORDER BY rowid').bind(id),
    db.prepare('SELECT * FROM terminy WHERE uczen_id = ? ORDER BY rowid').bind(id),
  ]);
  return studentOut(s, l.results.map(lessonOut), t.results.map(apptOut));
}

// ---------- pliki ----------
const fileKey = (id, name) => `${id}/${name}`;
async function listFiles(db, id) {
  const { results } = await db.prepare(
    'SELECT nazwa, rozmiar, dodano FROM pliki WHERE uczen_id = ? AND usunieto IS NULL ORDER BY dodano DESC',
  ).bind(id).all();
  return results.map(r => ({ name: r.nazwa, size: r.rozmiar, added: r.dodano }));
}
async function fileExists(db, id, name) {
  return !!(await db.prepare('SELECT 1 FROM pliki WHERE klucz = ? AND usunieto IS NULL').bind(fileKey(id, name)).first());
}
async function uniqueName(db, id, name) {
  if (!(await fileExists(db, id, name))) return name;
  const ext = extOf(name), base = ext ? name.slice(0, -ext.length) : name;
  for (let i = 2; ; i++) {
    const cand = `${base} (${i})${ext}`;
    if (!(await fileExists(db, id, cand))) return cand;
  }
}
async function checkStorage(db, req, replacingSize = 0) {
  const len = Number(req.headers.get('content-length'));
  if (!Number.isFinite(len)) throw new HttpError(411, 'Brak rozmiaru pliku');
  if (len > MAX_UPLOAD) throw new HttpError(413, 'Za duży plik (maks. 100 MB)');
  const row = await db.prepare('SELECT COALESCE(SUM(rozmiar), 0) AS suma FROM pliki').first();
  if (row.suma - replacingSize + len > STORAGE_LIMIT) {
    throw new HttpError(507, 'Brak miejsca: pliki zajmują już prawie 9 GB. Usuń stare pliki z kosza.');
  }
  return len;
}

// ---------- API ----------
async function api(req, env, url) {
  const db = env.DB;
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // bez "api"
  const method = req.method;
  if (parts[0] !== 'students') return json(404, { error: 'Nie ma takiego adresu' });

  // /api/students
  if (parts.length === 1) {
    if (method === 'GET') {
      const [s, l, t, f] = await db.batch([
        db.prepare('SELECT * FROM uczniowie WHERE usunieto IS NULL ORDER BY rowid'),
        db.prepare('SELECT * FROM lekcje ORDER BY rowid'),
        db.prepare('SELECT * FROM terminy ORDER BY rowid'),
        db.prepare('SELECT uczen_id, COUNT(*) AS n FROM pliki WHERE usunieto IS NULL GROUP BY uczen_id'),
      ]);
      const by = (rows, map) => rows.reduce((m, r) => ((m[r.uczen_id] ||= []).push(map(r)), m), {});
      const L = by(l.results, lessonOut), T = by(t.results, apptOut);
      const F = Object.fromEntries(f.results.map(r => [r.uczen_id, r.n]));
      return json(200, s.results.map(r => ({ ...studentOut(r, L[r.id] || [], T[r.id] || []), liczbaPlikow: F[r.id] || 0 })));
    }
    if (method === 'POST') {
      const body = await readJson(req);
      const s = { id: newId(), ...cleanStudent(body), utworzono: Date.now() };
      if (!s.imie && !s.nazwisko) return json(400, { error: 'Podaj imię lub nazwisko' });
      await db.prepare(
        'INSERT INTO uczniowie (id, imie, nazwisko, przedmiot, klasa, link, notatki, stawka, utworzono) VALUES (?,?,?,?,?,?,?,?,?)',
      ).bind(s.id, s.imie, s.nazwisko, s.przedmiot, s.klasa, s.link, s.notatki, s.stawka, s.utworzono).run();
      return json(201, s);
    }
  }

  const id = parts[1];
  if (!validId(id)) return json(400, { error: 'Zły identyfikator' });
  const st = await getStudent(db, id);
  if (!st) return json(404, { error: 'Nie ma takiego ucznia' });

  // /api/students/:id
  if (parts.length === 2) {
    if (method === 'GET') return json(200, st);
    if (method === 'PUT') {
      const body = await readJson(req);
      const c = cleanStudent({ ...st, ...body });
      await db.prepare(
        'UPDATE uczniowie SET imie=?, nazwisko=?, przedmiot=?, klasa=?, link=?, notatki=?, stawka=? WHERE id=?',
      ).bind(c.imie, c.nazwisko, c.przedmiot, c.klasa, c.link, c.notatki, c.stawka, id).run();
      return json(200, { ...st, ...c });
    }
    if (method === 'DELETE') {
      // do kosza: uczeń i jego pliki zostają, tylko są ukryte (można odzyskać w bazie)
      const now = Date.now();
      await db.batch([
        db.prepare('UPDATE uczniowie SET usunieto = ? WHERE id = ?').bind(now, id),
        db.prepare('UPDATE pliki SET usunieto = ? WHERE uczen_id = ? AND usunieto IS NULL').bind(now, id),
      ]);
      return json(200, { ok: true });
    }
  }

  // /api/students/:id/files[/:name]
  if (parts[2] === 'files') {
    if (parts.length === 3) {
      if (method === 'GET') return json(200, await listFiles(db, id));
      if (method === 'POST') {
        const len = await checkStorage(db, req);
        if (!len) return json(400, { error: 'Pusty plik' });
        const name = await uniqueName(db, id, safeName(url.searchParams.get('name')));
        const key = fileKey(id, name);
        await env.PLIKI.put(key, req.body);
        await db.prepare('INSERT INTO pliki (klucz, uczen_id, nazwa, rozmiar, dodano) VALUES (?,?,?,?,?)')
          .bind(key, id, name, len, Date.now()).run();
        return json(201, { name, size: len });
      }
    }
    if (parts.length === 4) {
      const name = safeName(decodeURIComponent(parts[3]));
      const key = fileKey(id, name);
      const row = await db.prepare('SELECT * FROM pliki WHERE klucz = ? AND usunieto IS NULL').bind(key).first();
      if (method === 'PUT') { // zapis z nadpisaniem (tablice)
        const len = await checkStorage(db, req, row?.rozmiar || 0);
        await env.PLIKI.put(key, req.body);
        await db.prepare(
          `INSERT INTO pliki (klucz, uczen_id, nazwa, rozmiar, dodano) VALUES (?,?,?,?,?)
           ON CONFLICT(klucz) DO UPDATE SET rozmiar = excluded.rozmiar, dodano = excluded.dodano, usunieto = NULL`,
        ).bind(key, id, name, len, Date.now()).run();
        return json(200, { name, size: len });
      }
      if (!row) return json(404, { error: 'Nie ma pliku' });
      if (method === 'DELETE') { // do kosza w R2
        const now = Date.now();
        const trashKey = `kosz/${id}-${now}-${name}`;
        await moveObject(env.PLIKI, key, trashKey);
        await db.batch([
          db.prepare('DELETE FROM pliki WHERE klucz = ?').bind(key),
          db.prepare('INSERT INTO pliki (klucz, uczen_id, nazwa, rozmiar, dodano, usunieto) VALUES (?,?,?,?,?,?)')
            .bind(trashKey, id, name, row.rozmiar, row.dodano, now),
        ]);
        return json(200, { ok: true });
      }
      if (method === 'PATCH') { // zmiana nazwy
        const body = await readJson(req, 1e5);
        const to = await uniqueName(db, id, safeName(body.name));
        const toKey = fileKey(id, to);
        await moveObject(env.PLIKI, key, toKey);
        await db.prepare('UPDATE pliki SET klucz = ?, nazwa = ? WHERE klucz = ?').bind(toKey, to, key).run();
        return json(200, { name: to });
      }
    }
  }

  // /api/students/:id/lessons[/:lid]
  if (parts[2] === 'lessons') {
    if (parts.length === 3 && method === 'POST') {
      const l = { id: newId(), ...cleanLesson(await readJson(req)) };
      await db.prepare(
        'INSERT INTO lekcje (id, uczen_id, data, czas, temat, zadane, kwota, zaplacone, tablica) VALUES (?,?,?,?,?,?,?,?,?)',
      ).bind(l.id, id, l.data, l.czas, l.temat, l.zadane, l.kwota, l.zaplacone ? 1 : 0, l.tablice[0] ?? null).run();
      return json(201, l);
    }
    if (parts.length === 4) {
      const cur = st.lekcje.find(l => l.id === parts[3]);
      if (!cur) return json(404, { error: 'Nie ma takiej lekcji' });
      if (method === 'PUT') {
        const l = { id: cur.id, ...cleanLesson({ ...cur, ...(await readJson(req)) }) };
        await db.prepare(
          'UPDATE lekcje SET data=?, czas=?, temat=?, zadane=?, kwota=?, zaplacone=?, tablica=? WHERE id=? AND uczen_id=?',
        ).bind(l.data, l.czas, l.temat, l.zadane, l.kwota, l.zaplacone ? 1 : 0, l.tablice[0] ?? null, l.id, id).run();
        return json(200, l);
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM lekcje WHERE id = ? AND uczen_id = ?').bind(cur.id, id).run();
        return json(200, { ok: true });
      }
    }
  }

  // /api/students/:id/appointments[/:aid]
  if (parts[2] === 'appointments') {
    if (parts.length === 3 && method === 'POST') {
      const body = await readJson(req);
      const base = cleanAppt(body);
      const weeks = Math.min(Math.max(parseInt(body.powtorz, 10) || 1, 1), 52); // co tydzień przez N tygodni
      const created = [];
      for (let i = 0; i < weeks; i++) created.push({ id: newId(), ...base, data: addDays(base.data, 7 * i) });
      await db.batch(created.map(a => db.prepare(
        'INSERT INTO terminy (id, uczen_id, data, godzina, czas, temat) VALUES (?,?,?,?,?,?)',
      ).bind(a.id, id, a.data, a.godzina, a.czas, a.temat)));
      return json(201, created);
    }
    if (parts.length === 4) {
      const cur = st.terminy.find(a => a.id === parts[3]);
      if (!cur) return json(404, { error: 'Nie ma takiego terminu' });
      if (method === 'PUT') {
        const a = { id: cur.id, ...cleanAppt({ ...cur, ...(await readJson(req)) }) };
        await db.prepare('UPDATE terminy SET data=?, godzina=?, czas=?, temat=? WHERE id=? AND uczen_id=?')
          .bind(a.data, a.godzina, a.czas, a.temat, a.id, id).run();
        return json(200, a);
      }
      if (method === 'DELETE') {
        await db.prepare('DELETE FROM terminy WHERE id = ? AND uczen_id = ?').bind(cur.id, id).run();
        return json(200, { ok: true });
      }
    }
  }
  return json(405, { error: 'Niedozwolona operacja' });
}

// R2 nie ma „zmiany nazwy”: kopiujemy obiekt i usuwamy stary.
async function moveObject(bucket, from, to) {
  if (from === to) return;
  const obj = await bucket.get(from);
  if (!obj) throw new HttpError(404, 'Nie ma pliku');
  await bucket.put(to, obj.body, { httpMetadata: obj.httpMetadata });
  await bucket.delete(from);
}

// /pliki/<id>/<nazwa>
async function serveFile(req, env, url) {
  const [, , id, ...rest] = url.pathname.split('/');
  if (!validId(id)) return text(400, 'Zły adres');
  const name = safeName(decodeURIComponent(rest.join('/')));
  const obj = await env.PLIKI.get(fileKey(id, name));
  if (!obj) return text(404, 'Nie znaleziono');
  const ext = extOf(name);
  const inline = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.txt'].includes(ext);
  return new Response(obj.body, {
    headers: {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': String(obj.size),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      // Worker uruchamia się tylko dla /api/* i /pliki/* (run_worker_first w wrangler.jsonc).
      // Interfejs z ../public chroni Cloudflare Access na brzegu sieci.
      const denied = await checkAccess(req, env);
      if (denied) return denied;
      if (url.pathname.startsWith('/api/')) return await api(req, env, url);
      if (url.pathname.startsWith('/pliki/')) return await serveFile(req, env, url);
      return env.ASSETS.fetch(req);
    } catch (e) {
      if (e instanceof HttpError) return json(e.code, { error: e.message });
      console.error(e);
      return json(500, { error: 'Błąd serwera' });
    }
  },
};
