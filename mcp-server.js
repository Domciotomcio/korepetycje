#!/usr/bin/env node
// Korepetycje – serwer MCP (stdio). Daje agentowi dostęp do uczniów, lekcji, terminów,
// rozliczeń, plików i tablic. Bez zależności – wystarczy Node.js.
//
// Rozmawia z lokalnym API aplikacji (domyślnie http://localhost:3000). Jeśli aplikacja
// nie działa, uruchamia ją w tle (server.js). Adres można zmienić: KOREPETYCJE_URL.
'use strict';
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = __dirname;
const BASE = (process.env.KOREPETYCJE_URL || 'http://localhost:3000').replace(/\/$/, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => process.stderr.write('[korepetycje-mcp] ' + a.join(' ') + '\n');

// ---------- dostęp do aplikacji ----------
async function ping() { try { return (await fetch(BASE + '/api/students')).ok; } catch { return false; } }
let starting = null;
async function ensureServer() {
  if (await ping()) return;
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error(`Aplikacja nie odpowiada pod ${BASE}`);
  if (!starting) {
    starting = (async () => {
      log('uruchamiam aplikację w tle…');
      const port = new URL(BASE).port || '80';
      spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: port } }).unref();
      for (let i = 0; i < 40; i++) { await sleep(250); if (await ping()) return; }
      throw new Error('Nie udało się uruchomić aplikacji Korepetycje (sprawdź, czy port nie jest zajęty).');
    })().finally(() => { starting = null; });
  }
  await starting;
}
async function api(method, p, body, raw) {
  await ensureServer();
  const opts = { method, headers: {} };
  if (raw !== undefined) { opts.body = raw; opts.headers['Content-Type'] = 'application/octet-stream'; }
  else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(BASE + '/api' + p, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Błąd ${r.status}`);
  return data;
}
async function fetchFile(sid, name) {
  await ensureServer();
  const r = await fetch(`${BASE}/pliki/${sid}/${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error(`Nie ma pliku „${name}”`);
  return Buffer.from(await r.arrayBuffer());
}

// ---------- pomocnicze ----------
const fullName = s => `${s.imie} ${s.nazwisko}`.trim();
const p2 = n => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const parseRate = s => { const n = Number(s.stawka); return Number.isFinite(n) ? n : 0; };
const round2 = n => Math.round(n * 100) / 100;
const startOf = a => new Date(`${a.data}T${a.godzina}`);
const endOf = a => new Date(startOf(a).getTime() + (a.czas || 0) * 60000);
const isBoardJson = n => /\.tablica\.json$/i.test(n);
const isBoardPng = n => /\.tablica\.png$/i.test(n);
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const TEXT_EXT = new Set(['.txt', '.md', '.json', '.csv', '.tsv', '.html', '.xml', '.log']);

function totals(list) {
  const t = { lekcji: list.length, godzin: 0, razem: 0, zaplacono: 0, doZaplaty: 0, lekcjiDoZaplaty: 0 };
  for (const l of list) {
    t.godzin += (l.czas || 0) / 60; t.razem += l.kwota || 0;
    if (l.zaplacone) t.zaplacono += l.kwota || 0; else { t.doZaplaty += l.kwota || 0; t.lekcjiDoZaplaty++; }
  }
  for (const k of ['godzin', 'razem', 'zaplacono', 'doZaplaty']) t[k] = round2(t[k]);
  return t;
}

async function resolveStudent(ref) {
  const list = await api('GET', '/students');
  const q = String(ref ?? '').trim().toLowerCase();
  if (!q) throw new Error('Podaj ucznia (id albo imię i nazwisko).');
  let m = list.filter(s => s.id === q);
  if (!m.length) m = list.filter(s => fullName(s).toLowerCase() === q || `${s.nazwisko} ${s.imie}`.toLowerCase() === q);
  if (!m.length) m = list.filter(s => fullName(s).toLowerCase().includes(q) || `${s.nazwisko} ${s.imie}`.toLowerCase().includes(q));
  if (m.length === 1) return m[0];
  if (!m.length) throw new Error(`Nie znaleziono ucznia „${ref}”. Uczniowie: ${list.map(fullName).join(', ') || '(brak)'}`);
  throw new Error(`„${ref}” pasuje do kilku uczniów: ${m.map(s => `${fullName(s)} [${s.id}]`).join(', ')}. Podaj id.`);
}
const filesDir = sid => path.join(ROOT, 'dane', 'pliki', sid);
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.slice(0, 4).toString() === 'GIF8') return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const mk = buf[i + 1];
      if (mk >= 0xc0 && mk <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mk)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  throw new Error('Nieobsługiwany format obrazu (obsługiwane: PNG, JPEG, GIF).');
}

// ---------- narzędzia ----------
const S = (description, extra = {}) => ({ type: 'string', description, ...extra });
const N = (description, extra = {}) => ({ type: 'number', description, ...extra });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const STU = S('Uczeń: id albo imię i nazwisko (wystarczy fragment, jeśli jest jednoznaczny).');
const STUDENT_FIELDS = {
  imie: S('Imię'), nazwisko: S('Nazwisko'), przedmiot: S('Przedmiot / zakres, np. „matematyka podstawowa”'),
  klasa: S('Klasa, np. „2 LO”'), link: S('Stały link do spotkania online'), stawka: N('Stawka w zł za lekcję 60 min, np. 100 (domyślna kwota lekcji)'), notatki: S('Notatki'),
};
const LESSON_FIELDS = {
  data: S('Data lekcji, RRRR-MM-DD (domyślnie dzisiaj)'), czas: N('Czas trwania w minutach (domyślnie 60)'),
  kwota: N('Kwota w zł (domyślnie z pola „stawka” ucznia)'), temat: S('Co przerobiono'), zadane: S('Co zadane'), zaplacone: { type: 'boolean', description: 'Czy zapłacone' },
};
const APPT_FIELDS = {
  data: S('Data, RRRR-MM-DD'), godzina: S('Godzina rozpoczęcia, GG:MM (domyślnie 16:00)'), czas: N('Czas trwania w minutach (domyślnie 60)'), temat: S('Notatka do terminu'),
};

const tools = [
  {
    name: 'list_students', description: 'Lista wszystkich uczniów z podsumowaniem: dane, liczba plików i lekcji, kwota do zapłaty, najbliższy termin.',
    inputSchema: obj({}), readOnly: true,
    async run() {
      const list = await api('GET', '/students'), now = new Date();
      return list.map(s => {
        const t = totals(s.lekcje || []);
        const next = (s.terminy || []).filter(a => endOf(a) >= now).sort((a, b) => startOf(a) - startOf(b))[0];
        return { ...pick(s, ['id', 'imie', 'nazwisko', 'przedmiot', 'klasa', 'stawka', 'link']), liczbaPlikow: s.liczbaPlikow, liczbaLekcji: t.lekcji, doZaplaty: t.doZaplaty, nastepnyTermin: next ? `${next.data} ${next.godzina}` : null };
      });
    },
  },
  {
    name: 'get_student', description: 'Pełne dane ucznia: notatki, link, lekcje (historia), terminy, pliki i tablice.',
    inputSchema: obj({ student: STU }, ['student']), readOnly: true,
    async run({ student }) {
      const s = await resolveStudent(student);
      const files = await api('GET', `/students/${s.id}/files`);
      return {
        ...s, lekcje: (s.lekcje || []).sort((a, b) => b.data.localeCompare(a.data)), terminy: (s.terminy || []).sort((a, b) => startOf(a) - startOf(b)),
        podsumowanieRozliczen: totals(s.lekcje || []),
        pliki: files.filter(f => !isBoardJson(f.name) && !isBoardPng(f.name)).map(f => f.name),
        tablice: files.filter(f => isBoardJson(f.name)).map(f => f.name.replace(/\.tablica\.json$/i, '')),
        folderPlikow: filesDir(s.id),
      };
    },
  },
  {
    name: 'create_student', description: 'Dodaje nowego ucznia (wymagane imię lub nazwisko).',
    inputSchema: obj(STUDENT_FIELDS),
    async run(a) { return api('POST', '/students', a); },
  },
  {
    name: 'update_student', description: 'Zmienia dane ucznia. Podaj tylko te pola, które mają się zmienić (pozostałe zostają).',
    inputSchema: obj({ student: STU, ...STUDENT_FIELDS }, ['student']),
    async run({ student, ...fields }) { const s = await resolveStudent(student); return pick(await api('PUT', `/students/${s.id}`, fields), ['id', ...Object.keys(STUDENT_FIELDS)]); },
  },
  {
    name: 'delete_student', description: 'Usuwa ucznia. Jego pliki trafiają do folderu dane/kosz (nie są kasowane na zawsze), ale lekcje i terminy znikają z aplikacji. Wymaga potwierdzenia przez użytkownika – ustaw potwierdzone=true dopiero po jego zgodzie.',
    inputSchema: obj({ student: STU, potwierdzone: { type: 'boolean', description: 'Musi być true' } }, ['student', 'potwierdzone']), destructive: true,
    async run({ student, potwierdzone }) {
      if (potwierdzone !== true) throw new Error('Brak potwierdzenia (potwierdzone=true).');
      const s = await resolveStudent(student); await api('DELETE', `/students/${s.id}`); return { usunieto: fullName(s) };
    },
  },
  {
    name: 'add_lesson', description: 'Dodaje lekcję do historii ucznia (odbytą). Trafia też do rozliczeń.',
    inputSchema: obj({ student: STU, ...LESSON_FIELDS }, ['student']),
    async run({ student, ...l }) {
      const s = await resolveStudent(student);
      if (l.kwota === undefined) l.kwota = parseRate(s);
      if (l.czas === undefined) l.czas = 60;
      return api('POST', `/students/${s.id}/lessons`, l);
    },
  },
  {
    name: 'update_lesson', description: 'Zmienia lekcję w historii (np. oznacza jako zapłaconą). Podaj tylko zmieniane pola. Id lekcji jest w get_student.',
    inputSchema: obj({ student: STU, lesson_id: S('Id lekcji'), ...LESSON_FIELDS }, ['student', 'lesson_id']),
    async run({ student, lesson_id, ...l }) { const s = await resolveStudent(student); return api('PUT', `/students/${s.id}/lessons/${lesson_id}`, l); },
  },
  {
    name: 'delete_lesson', description: 'Trwale usuwa lekcję z historii (bez kosza). Użyj tylko, gdy użytkownik wyraźnie o to prosi.',
    inputSchema: obj({ student: STU, lesson_id: S('Id lekcji') }, ['student', 'lesson_id']), destructive: true,
    async run({ student, lesson_id }) { const s = await resolveStudent(student); return api('DELETE', `/students/${s.id}/lessons/${lesson_id}`); },
  },
  {
    name: 'list_appointments', description: 'Terminy z kalendarza (zaplanowane lekcje), posortowane chronologicznie. Można zawęzić do zakresu dat i ucznia. Terminy, które już minęły, a nie zostały potwierdzone, mają status „do_potwierdzenia”.',
    inputSchema: obj({ od: S('Od daty (RRRR-MM-DD), domyślnie bez ograniczenia'), do: S('Do daty włącznie (RRRR-MM-DD)'), student: STU }), readOnly: true,
    async run({ od, do: doo, student }) {
      const list = await api('GET', '/students'), now = new Date();
      const only = student ? (await resolveStudent(student)).id : null;
      const out = [];
      for (const s of list) {
        if (only && s.id !== only) continue;
        for (const a of s.terminy || []) {
          if ((od && a.data < od) || (doo && a.data > doo)) continue;
          out.push({ ...a, uczen: fullName(s), uczenId: s.id, link: s.link || null, koniec: `${p2(endOf(a).getHours())}:${p2(endOf(a).getMinutes())}`, status: endOf(a) < now ? 'do_potwierdzenia' : 'zaplanowany' });
        }
      }
      return out.sort((x, y) => (x.data + x.godzina).localeCompare(y.data + y.godzina));
    },
  },
  {
    name: 'add_appointment', description: 'Planuje termin lekcji w kalendarzu. Parametr tygodni > 1 dodaje ten sam termin co 7 dni przez podaną liczbę tygodni (np. cykliczne lekcje).',
    inputSchema: obj({ student: STU, ...APPT_FIELDS, tygodni: N('Liczba tygodni (1–52), domyślnie 1') }, ['student', 'data']),
    async run({ student, tygodni, ...a }) { const s = await resolveStudent(student); return api('POST', `/students/${s.id}/appointments`, { ...a, powtorz: tygodni || 1 }); },
  },
  {
    name: 'update_appointment', description: 'Zmienia termin w kalendarzu (np. przenosi na inny dzień lub godzinę). Podaj tylko zmieniane pola.',
    inputSchema: obj({ student: STU, appointment_id: S('Id terminu (z list_appointments)'), ...APPT_FIELDS }, ['student', 'appointment_id']),
    async run({ student, appointment_id, ...a }) { const s = await resolveStudent(student); return api('PUT', `/students/${s.id}/appointments/${appointment_id}`, a); },
  },
  {
    name: 'delete_appointment', description: 'Usuwa termin z kalendarza (np. odwołana lekcja). Nie tworzy wpisu w historii lekcji.',
    inputSchema: obj({ student: STU, appointment_id: S('Id terminu') }, ['student', 'appointment_id']), destructive: true,
    async run({ student, appointment_id }) { const s = await resolveStudent(student); return api('DELETE', `/students/${s.id}/appointments/${appointment_id}`); },
  },
  {
    name: 'complete_appointment', description: 'Potwierdza, że zaplanowana lekcja się odbyła: dodaje ją do historii i rozliczeń (kwota ze stawki ucznia, jeśli nie podano) i usuwa z kalendarza.',
    inputSchema: obj({ student: STU, appointment_id: S('Id terminu'), kwota: N('Kwota w zł (opcjonalnie)'), zadane: S('Co zadane (opcjonalnie)'), zaplacone: { type: 'boolean', description: 'Czy od razu zapłacone' } }, ['student', 'appointment_id']),
    async run({ student, appointment_id, kwota, zadane, zaplacone }) {
      const s = await resolveStudent(student);
      const a = (s.terminy || []).find(x => x.id === appointment_id);
      if (!a) throw new Error('Nie ma takiego terminu.');
      const lekcja = await api('POST', `/students/${s.id}/lessons`, { data: a.data, czas: a.czas, kwota: kwota ?? parseRate(s), temat: a.temat, zadane: zadane || '', zaplacone: !!zaplacone });
      await api('DELETE', `/students/${s.id}/appointments/${appointment_id}`);
      return { dodanaLekcja: lekcja };
    },
  },
  {
    name: 'get_billing', description: 'Zestawienie rozliczeń: dla każdego ucznia liczba lekcji, godziny, razem, zapłacono i do zapłaty; opcjonalnie dla jednego miesiąca.',
    inputSchema: obj({ miesiac: S('Miesiąc RRRR-MM (domyślnie wszystkie)') }), readOnly: true,
    async run({ miesiac }) {
      const list = await api('GET', '/students'), rows = [], all = [];
      for (const s of list) {
        const ls = (s.lekcje || []).filter(l => !miesiac || l.data.startsWith(miesiac));
        if (!ls.length) continue;
        all.push(...ls); rows.push({ uczen: fullName(s), uczenId: s.id, ...totals(ls) });
      }
      rows.sort((a, b) => b.doZaplaty - a.doZaplaty);
      return { miesiac: miesiac || 'wszystkie', uczniowie: rows, razem: totals(all) };
    },
  },
  {
    name: 'list_files', description: 'Pliki ucznia (zrzuty z książek, rozwiązane zadania itd.) – bez plików tablic. Zwraca też lokalną ścieżkę folderu.',
    inputSchema: obj({ student: STU }, ['student']), readOnly: true,
    async run({ student }) {
      const s = await resolveStudent(student);
      const files = (await api('GET', `/students/${s.id}/files`)).filter(f => !isBoardJson(f.name) && !isBoardPng(f.name));
      return { folder: filesDir(s.id), pliki: files.map(f => ({ nazwa: f.name, rozmiarBajtow: f.size, dodano: new Date(f.added).toISOString() })) };
    },
  },
  {
    name: 'add_file', description: 'Dodaje plik do repozytorium ucznia. Źródło: sciezka (plik na dysku), tekst (zawartość tekstowa) albo base64. Przy tekście/base64 podaj nazwę.',
    inputSchema: obj({ student: STU, nazwa: S('Nazwa pliku (domyślnie nazwa z ścieżki)'), sciezka: S('Bezwzględna ścieżka pliku na dysku'), tekst: S('Zawartość tekstowa pliku'), base64: S('Zawartość pliku w base64') }, ['student']),
    async run({ student, nazwa, sciezka, tekst, base64 }) {
      const s = await resolveStudent(student);
      const given = [sciezka, tekst, base64].filter(x => x !== undefined).length;
      if (given !== 1) throw new Error('Podaj dokładnie jedno źródło: sciezka, tekst albo base64.');
      let buf;
      if (sciezka !== undefined) { buf = fs.readFileSync(sciezka); nazwa = nazwa || path.basename(sciezka); }
      else { if (!nazwa) throw new Error('Podaj nazwę pliku.'); buf = tekst !== undefined ? Buffer.from(tekst, 'utf8') : Buffer.from(base64, 'base64'); }
      return api('POST', `/students/${s.id}/files?name=${encodeURIComponent(nazwa)}`, undefined, buf);
    },
  },
  {
    name: 'get_file', description: 'Odczytuje plik ucznia: obrazy (PNG/JPEG/GIF/WebP) zwraca jako obraz, pliki tekstowe jako tekst, pozostałe jako metadane ze ścieżką na dysku.',
    inputSchema: obj({ student: STU, nazwa: S('Nazwa pliku') }, ['student', 'nazwa']), readOnly: true,
    async run({ student, nazwa }) {
      const s = await resolveStudent(student), ext = path.extname(nazwa).toLowerCase();
      const buf = await fetchFile(s.id, nazwa);
      if (MIME[ext] && buf.length <= 8 * 1024 * 1024) return { __content: [{ type: 'text', text: `${nazwa} (${buf.length} B)` }, { type: 'image', data: buf.toString('base64'), mimeType: MIME[ext] }] };
      if (TEXT_EXT.has(ext)) return { nazwa, tekst: buf.toString('utf8').slice(0, 200000) };
      return { nazwa, rozmiarBajtow: buf.length, sciezka: path.join(filesDir(s.id), nazwa), uwaga: 'Nie da się pokazać zawartości tego typu pliku – użyj podanej ścieżki.' };
    },
  },
  {
    name: 'delete_file', description: 'Usuwa plik ucznia (przenosi do dane/kosz, można odzyskać ręcznie).',
    inputSchema: obj({ student: STU, nazwa: S('Nazwa pliku') }, ['student', 'nazwa']), destructive: true,
    async run({ student, nazwa }) { const s = await resolveStudent(student); return api('DELETE', `/students/${s.id}/files/${encodeURIComponent(nazwa)}`); },
  },
  {
    name: 'list_boards', description: 'Lista tablic (whiteboard) ucznia.',
    inputSchema: obj({ student: STU }, ['student']), readOnly: true,
    async run({ student }) {
      const s = await resolveStudent(student), files = await api('GET', `/students/${s.id}/files`);
      return files.filter(f => isBoardJson(f.name)).map(f => ({ nazwa: f.name.replace(/\.tablica\.json$/i, ''), zmieniono: new Date(f.added).toISOString(), maPodgladPng: files.some(g => g.name.toLowerCase() === f.name.replace(/\.json$/i, '.png').toLowerCase()) }));
    },
  },
  {
    name: 'get_board', description: 'Odczytuje tablicę: zwraca opis elementów (teksty, kształty, obrazy) oraz, jeśli istnieje, podgląd PNG.',
    inputSchema: obj({ student: STU, nazwa: S('Nazwa tablicy (z list_boards)') }, ['student', 'nazwa']), readOnly: true,
    async run({ student, nazwa }) {
      const s = await resolveStudent(student);
      const board = JSON.parse((await fetchFile(s.id, `${nazwa}.tablica.json`)).toString('utf8'));
      const objs = board.objs || [];
      const summary = {
        nazwa, tlo: board.bg, liczbaElementow: objs.length,
        teksty: objs.filter(o => o.t === 'text').map(o => ({ x: Math.round(o.x), y: Math.round(o.y), tekst: o.text })),
        obrazy: objs.filter(o => o.t === 'img').map(o => ({ x: Math.round(o.x), y: Math.round(o.y), szerokosc: Math.round(o.w), wysokosc: Math.round(o.h) })),
        rysunki: objs.filter(o => ['pen', 'hl', 'line', 'arrow', 'rect', 'ellipse'].includes(o.t)).length,
      };
      const content = [{ type: 'text', text: JSON.stringify(summary, null, 2) }];
      try { const png = await fetchFile(s.id, `${nazwa}.tablica.png`); if (png.length <= 8 * 1024 * 1024) content.push({ type: 'image', data: png.toString('base64'), mimeType: 'image/png' }); } catch { /* brak podglądu */ }
      return { __content: content };
    },
  },
  {
    name: 'create_board', description: 'Tworzy nową tablicę (whiteboard) ucznia z gotowymi elementami, np. zadaniem do rozwiązania. Układ współrzędnych: x w prawo, y w dół, jednostka ≈ 1 px; kratka ma 30 jednostek; zacznij od ok. (40, 40). Obrazy bierze z plików ucznia. Tablicę można potem otworzyć i edytować w aplikacji.',
    inputSchema: obj({
      student: STU, nazwa: S('Nazwa tablicy (domyślnie z datą)'), tlo: S('Tło', { enum: ['grid', 'lines', 'blank'] }),
      elementy: {
        type: 'array', description: 'Elementy tablicy',
        items: {
          type: 'object', properties: {
            typ: S('Rodzaj elementu', { enum: ['tekst', 'linia', 'strzalka', 'prostokat', 'elipsa', 'obraz'] }),
            x: N('tekst/obraz: lewy górny róg, x'), y: N('tekst/obraz: lewy górny róg, y'),
            tekst: S('tekst: treść (można wieloliniową)'), rozmiar: N('tekst: wysokość liter (domyślnie 30)'),
            x1: N('kształty: początek x'), y1: N('kształty: początek y'), x2: N('kształty: koniec x'), y2: N('kształty: koniec y'),
            kolor: S('Kolor CSS, np. #dc2626 (domyślnie czarny)'), grubosc: N('kształty: grubość linii (domyślnie 4)'),
            plik: S('obraz: nazwa pliku z plików ucznia (PNG/JPEG/GIF)'), szerokosc: N('obraz: szerokość na tablicy (domyślnie min(oryginał, 700))'),
          }, required: ['typ'],
        },
      },
    }, ['student', 'elementy']),
    async run({ student, nazwa, tlo, elementy }) {
      const s = await resolveStudent(student), uid = () => crypto.randomBytes(4).toString('hex');
      const existing = new Set((await api('GET', `/students/${s.id}/files`)).map(f => f.name.toLowerCase()));
      const d = new Date();
      const baseName = (nazwa || `Tablica ${todayStr()} ${p2(d.getHours())}-${p2(d.getMinutes())}`).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().replace(/^\.+/, '').slice(0, 100) || 'Tablica';
      let name = baseName, i = 2;
      while (existing.has(`${name}.tablica.json`.toLowerCase())) name = `${baseName} (${i++})`;

      const objs = [];
      for (const e of elementy) {
        const c = e.kolor || '#111827';
        if (e.typ === 'tekst') {
          if (!e.tekst) throw new Error('Element „tekst” wymaga pola tekst.');
          objs.push({ id: uid(), t: 'text', x: e.x ?? 40, y: e.y ?? 40, text: e.tekst, c, size: e.rozmiar || 30 });
        } else if (['linia', 'strzalka', 'prostokat', 'elipsa'].includes(e.typ)) {
          if ([e.x1, e.y1, e.x2, e.y2].some(v => typeof v !== 'number')) throw new Error(`Element „${e.typ}” wymaga x1, y1, x2, y2.`);
          objs.push({ id: uid(), t: { linia: 'line', strzalka: 'arrow', prostokat: 'rect', elipsa: 'ellipse' }[e.typ], x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, c, w: e.grubosc || 4 });
        } else if (e.typ === 'obraz') {
          if (!e.plik) throw new Error('Element „obraz” wymaga pola plik.');
          const ext = path.extname(e.plik).toLowerCase();
          if (!MIME[ext] || ext === '.webp') throw new Error('Obraz musi być PNG, JPEG lub GIF.');
          const buf = await fetchFile(s.id, e.plik), dim = imageSize(buf);
          const w = e.szerokosc || Math.min(dim.w, 700), h = w * dim.h / dim.w;
          objs.push({ id: uid(), t: 'img', x: e.x ?? 40, y: e.y ?? 40, w, h, src: `data:${MIME[ext]};base64,${buf.toString('base64')}` });
        } else throw new Error(`Nieznany typ elementu: ${e.typ}`);
      }
      const board = { v: 1, bg: tlo || 'grid', view: { x: 40, y: 40, s: 1 }, objs, needsPng: true };
      await api('PUT', `/students/${s.id}/files/${encodeURIComponent(name + '.tablica.json')}`, undefined, Buffer.from(JSON.stringify(board)));
      return { utworzono: name, uczen: fullName(s), elementow: objs.length, uwaga: 'Podgląd PNG powstanie po pierwszym otwarciu i zamknięciu tablicy w aplikacji.' };
    },
  },
];

// ---------- protokół MCP (JSON-RPC po stdio, linia = wiadomość) ----------
const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
const send = o => process.stdout.write(JSON.stringify(o) + '\n');
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

async function callTool(name, args) {
  const t = tools.find(x => x.name === name);
  if (!t) throw Object.assign(new Error(`Nieznane narzędzie: ${name}`), { rpc: -32602 });
  try {
    const res = await t.run(args || {});
    if (res && res.__content) return { content: res.__content };
    return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: 'Błąd: ' + (e.message || e) }] };
  }
}

async function handle(msg) {
  const { id, method, params } = msg;
  const isRequest = id !== undefined && id !== null;
  try {
    switch (method) {
      case 'initialize':
        return reply(id, {
          protocolVersion: SUPPORTED.includes(params?.protocolVersion) ? params.protocolVersion : SUPPORTED[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'korepetycje', version: '1.0.0' },
          instructions: 'Narzędzia do aplikacji Korepetycje (jednoosobowa aplikacja korepetytora): uczniowie, historia lekcji, kalendarz terminów, rozliczenia, pliki i tablice. Ucznia wskazujesz id albo imieniem i nazwiskiem. Daty: RRRR-MM-DD, godziny: GG:MM. Przed trwałym usunięciem czegokolwiek zapytaj użytkownika.',
        });
      case 'ping': return reply(id, {});
      case 'tools/list':
        return reply(id, { tools: tools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: !!t.readOnly, destructiveHint: !!t.destructive } })) });
      case 'tools/call': return reply(id, await callTool(params?.name, params?.arguments));
      default:
        if (isRequest) return fail(id, -32601, `Nieobsługiwana metoda: ${method}`);
    }
  } catch (e) { if (isRequest) fail(id, e.rpc || -32603, e.message || String(e)); }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  if (!line.trim()) return;
  let msg; try { msg = JSON.parse(line); } catch { return fail(null, -32700, 'Zły JSON'); }
  handle(msg);
});
rl.on('close', () => process.exit(0));
log(`gotowy (aplikacja: ${BASE})`);
