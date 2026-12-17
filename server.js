// Korepetycje – lokalny serwer (bez zależności, wymaga tylko Node.js)
// Dane: dane/db.json, pliki uczniów: dane/pliki/<id ucznia>/...
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1'; // tylko ten komputer
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'dane');
const FILES = path.join(DATA, 'pliki');
const TRASH = path.join(DATA, 'kosz');
const DB = path.join(DATA, 'db.json');
const MAX_UPLOAD = 200 * 1024 * 1024;

for (const d of [DATA, FILES, TRASH]) fs.mkdirSync(d, { recursive: true });

// Stawka = liczba (zł za lekcję 60 min). Starsze wpisy tekstowe ("70 zł / 60 min") zamieniamy na liczbę.
function toRate(v) {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.').match(/\d+(\.\d+)?/)?.[0] ?? '');
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n * 100) / 100, 0), 100000) : 0;
}
function loadDb() {
  let db;
  try { db = JSON.parse(fs.readFileSync(DB, 'utf8')); }
  catch { return { students: [] }; }
  for (const s of db.students || []) s.stawka = toRate(s.stawka);
  return db;
}
function saveDb(db) {
  const tmp = DB + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.map': 'application/json',
};

function send(res, code, body, headers = {}) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  const data = isObj ? JSON.stringify(body) : body;
  res.writeHead(code, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(data);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Za duży plik'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function safeName(name) {
  let n = String(name || 'plik').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().replace(/^\.+/, '');
  if (!n) n = 'plik';
  return n.slice(0, 150);
}
function uniqueName(dir, name) {
  if (!fs.existsSync(path.join(dir, name))) return name;
  const ext = path.extname(name), base = path.basename(name, ext);
  for (let i = 2; ; i++) {
    const cand = `${base} (${i})${ext}`;
    if (!fs.existsSync(path.join(dir, cand))) return cand;
  }
}
const validId = id => /^[a-f0-9]{12}$/.test(id);

function studentDir(id) { return path.join(FILES, id); }

function listFiles(id) {
  const dir = studentDir(id);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isFile())
    .map(e => {
      const st = fs.statSync(path.join(dir, e.name));
      return { name: e.name, size: st.size, added: st.mtimeMs };
    })
    .sort((a, b) => b.added - a.added);
}

const STUDENT_FIELDS = ['imie', 'nazwisko', 'przedmiot', 'klasa', 'link', 'notatki', 'stawka'];
function cleanStudent(input) {
  const out = {};
  for (const f of STUDENT_FIELDS) {
    out[f] = f === 'stawka' ? toRate(input[f]) : String(input[f] ?? '').slice(0, f === 'notatki' ? 20000 : 500);
  }
  return out;
}

function cleanLesson(input) {
  const today = new Date(); const p = n => String(n).padStart(2, '0');
  const data = /^\d{4}-\d{2}-\d{2}$/.test(String(input.data)) ? String(input.data) : `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
  const num = (v, max) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0; };
  return {
    data,
    czas: Math.round(num(input.czas, 600)),
    temat: String(input.temat ?? '').slice(0, 2000),
    zadane: String(input.zadane ?? '').slice(0, 2000),
    kwota: Math.round(num(input.kwota, 100000) * 100) / 100,
    zaplacone: input.zaplacone === true || input.zaplacone === 'true',
    // nazwa tablicy (bez .tablica.json) powiązanej z lekcją; relacja 1 lekcja -> 1 tablica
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

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // bez "api"
  const method = req.method;
  const db = loadDb();

  if (parts[0] !== 'students') return send(res, 404, { error: 'Nie ma takiego adresu' });

  // /api/students
  if (parts.length === 1) {
    if (method === 'GET') {
      return send(res, 200, db.students.map(s => ({ ...s, liczbaPlikow: listFiles(s.id).length })));
    }
    if (method === 'POST') {
      const body = JSON.parse((await readBody(req, 1e6)).toString() || '{}');
      const s = { id: crypto.randomBytes(6).toString('hex'), ...cleanStudent(body), utworzono: Date.now() };
      if (!s.imie && !s.nazwisko) return send(res, 400, { error: 'Podaj imię lub nazwisko' });
      db.students.push(s); saveDb(db);
      return send(res, 201, s);
    }
  }

  const id = parts[1];
  if (!validId(id)) return send(res, 400, { error: 'Zły identyfikator' });
  const idx = db.students.findIndex(s => s.id === id);
  if (idx < 0) return send(res, 404, { error: 'Nie ma takiego ucznia' });

  // /api/students/:id
  if (parts.length === 2) {
    if (method === 'GET') return send(res, 200, db.students[idx]);
    if (method === 'PUT') {
      const body = JSON.parse((await readBody(req, 1e6)).toString() || '{}');
      db.students[idx] = { ...db.students[idx], ...cleanStudent({ ...db.students[idx], ...body }) };
      saveDb(db);
      return send(res, 200, db.students[idx]);
    }
    if (method === 'DELETE') {
      // do kosza (dane/kosz), nie kasujemy na zawsze
      const dir = studentDir(id);
      if (fs.existsSync(dir)) fs.renameSync(dir, path.join(TRASH, `${id}-${Date.now()}`));
      fs.writeFileSync(path.join(TRASH, `${id}-${Date.now()}.json`), JSON.stringify(db.students[idx], null, 2));
      db.students.splice(idx, 1); saveDb(db);
      return send(res, 200, { ok: true });
    }
  }

  // /api/students/:id/files[/:name]
  if (parts[2] === 'files') {
    const dir = studentDir(id);
    if (parts.length === 3) {
      if (method === 'GET') return send(res, 200, listFiles(id));
      if (method === 'POST') {
        const name = safeName(url.searchParams.get('name'));
        const buf = await readBody(req, MAX_UPLOAD);
        if (!buf.length) return send(res, 400, { error: 'Pusty plik' });
        fs.mkdirSync(dir, { recursive: true });
        const finalName = uniqueName(dir, name);
        fs.writeFileSync(path.join(dir, finalName), buf);
        return send(res, 201, { name: finalName, size: buf.length });
      }
    }
    if (parts.length === 4) {
      const name = safeName(decodeURIComponent(parts[3]));
      const full = path.join(dir, name);
      if (path.dirname(full) !== dir) return send(res, 400, { error: 'Zła nazwa pliku' });
      if (method === 'PUT') { // zapis z nadpisaniem (tablice)
        const buf = await readBody(req, MAX_UPLOAD);
        fs.mkdirSync(dir, { recursive: true });
        const tmp = path.join(DATA, `.tmp-${crypto.randomBytes(4).toString('hex')}`);
        fs.writeFileSync(tmp, buf);
        fs.renameSync(tmp, full);
        return send(res, 200, { name, size: buf.length });
      }
      if (!fs.existsSync(full)) return send(res, 404, { error: 'Nie ma pliku' });
      if (method === 'DELETE') {
        fs.mkdirSync(TRASH, { recursive: true });
        fs.renameSync(full, path.join(TRASH, `${id}-${Date.now()}-${name}`));
        return send(res, 200, { ok: true });
      }
      if (method === 'PATCH') { // zmiana nazwy
        const body = JSON.parse((await readBody(req, 1e5)).toString() || '{}');
        const to = uniqueName(dir, safeName(body.name));
        fs.renameSync(full, path.join(dir, to));
        return send(res, 200, { name: to });
      }
    }
  }
  // /api/students/:id/lessons[/:lid]
  if (parts[2] === 'lessons') {
    const st = db.students[idx]; st.lekcje = st.lekcje || [];
    if (parts.length === 3 && method === 'POST') {
      const body = JSON.parse((await readBody(req, 1e6)).toString() || '{}');
      const l = { id: crypto.randomBytes(6).toString('hex'), ...cleanLesson(body) };
      st.lekcje.push(l); saveDb(db);
      return send(res, 201, l);
    }
    if (parts.length === 4) {
      const li = st.lekcje.findIndex(l => l.id === parts[3]);
      if (li < 0) return send(res, 404, { error: 'Nie ma takiej lekcji' });
      if (method === 'PUT') {
        const body = JSON.parse((await readBody(req, 1e6)).toString() || '{}');
        st.lekcje[li] = { id: st.lekcje[li].id, ...cleanLesson({ ...st.lekcje[li], ...body }) };
        saveDb(db);
        return send(res, 200, st.lekcje[li]);
      }
      if (method === 'DELETE') { st.lekcje.splice(li, 1); saveDb(db); return send(res, 200, { ok: true }); }
    }
  }
  // /api/students/:id/appointments[/:aid]  (terminy w kalendarzu)
  if (parts[2] === 'appointments') {
    const st = db.students[idx]; st.terminy = st.terminy || [];
    if (parts.length === 3 && method === 'POST') {
      const body = JSON.parse((await readBody(req, 1e6)).toString() || '{}');
      const base = cleanAppt(body);
      const weeks = Math.min(Math.max(parseInt(body.powtorz, 10) || 1, 1), 52); // co tydzień przez N tygodni
      const created = [];
      for (let i = 0; i < weeks; i++) created.push({ id: crypto.randomBytes(6).toString('hex'), ...base, data: addDays(base.data, 7 * i) });
      st.terminy.push(...created); saveDb(db);
      return send(res, 201, created);
    }
    if (parts.length === 4) {
      const ai = st.terminy.findIndex(a => a.id === parts[3]);
      if (ai < 0) return send(res, 404, { error: 'Nie ma takiego terminu' });
      if (method === 'PUT') {
        const body = JSON.parse((await readBody(req, 1e6)).toString() || '{}');
        st.terminy[ai] = { id: st.terminy[ai].id, ...cleanAppt({ ...st.terminy[ai], ...body }) };
        saveDb(db);
        return send(res, 200, st.terminy[ai]);
      }
      if (method === 'DELETE') { st.terminy.splice(ai, 1); saveDb(db); return send(res, 200, { ok: true }); }
    }
  }
  return send(res, 405, { error: 'Niedozwolona operacja' });
}

function serveFile(res, full, extra = {}) {
  fs.readFile(full, (err, data) => {
    if (err) return send(res, 404, 'Nie znaleziono');
    const ext = path.extname(full).toLowerCase();
    send(res, 200, data, { 'Content-Type': MIME[ext] || 'application/octet-stream', ...extra });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    // ochrona przed obcymi stronami: tylko localhost
    const host = (req.headers.host || '').split(':')[0];
    if (host !== 'localhost' && host !== '127.0.0.1') return send(res, 403, 'Zabronione');
    if (req.headers.origin) {
      const o = new URL(req.headers.origin);
      if (o.hostname !== 'localhost' && o.hostname !== '127.0.0.1') return send(res, 403, 'Zabronione');
    }

    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);

    // /pliki/<id>/<nazwa>
    if (url.pathname.startsWith('/pliki/')) {
      const [, , id, ...rest] = url.pathname.split('/');
      if (!validId(id)) return send(res, 400, 'Zły adres');
      const name = safeName(decodeURIComponent(rest.join('/')));
      const dir = studentDir(id);
      const full = path.join(dir, name);
      if (path.dirname(full) !== dir) return send(res, 400, 'Zły adres');
      const ext = path.extname(name).toLowerCase();
      const inline = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.txt'].includes(ext);
      return serveFile(res, full, {
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      });
    }

    // statyczne
    let rel = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    const full = path.normalize(path.join(PUBLIC, rel));
    if (!full.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Zabronione');
    return serveFile(res, full);
  } catch (e) {
    console.error(e);
    send(res, e.code === 413 ? 413 : 500, { error: e.message || 'Błąd serwera' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Korepetycje działają: http://localhost:${PORT}`);
  console.log(`Dane i pliki: ${DATA}`);
  console.log('Zamknij to okno, żeby zatrzymać aplikację.');
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} jest zajęty – aplikacja chyba już działa: http://localhost:${PORT}`);
  else console.error(e);
  process.exit(1);
});
