-- Korepetycje – schemat bazy D1 (SQLite).
-- Wgranie: npx wrangler d1 execute korepetycje --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS uczniowie (
  id         TEXT PRIMARY KEY,           -- 12 znaków hex
  imie       TEXT NOT NULL DEFAULT '',
  nazwisko   TEXT NOT NULL DEFAULT '',
  przedmiot  TEXT NOT NULL DEFAULT '',
  klasa      TEXT NOT NULL DEFAULT '',
  link       TEXT NOT NULL DEFAULT '',
  notatki    TEXT NOT NULL DEFAULT '',
  stawka     REAL NOT NULL DEFAULT 0,    -- zł za 60 min
  utworzono  INTEGER NOT NULL,           -- ms od 1970
  usunieto   INTEGER                     -- NULL = aktywny, liczba = w koszu
);

CREATE TABLE IF NOT EXISTS lekcje (
  id         TEXT PRIMARY KEY,
  uczen_id   TEXT NOT NULL REFERENCES uczniowie(id),
  data       TEXT NOT NULL,              -- RRRR-MM-DD
  czas       INTEGER NOT NULL DEFAULT 0,
  temat      TEXT NOT NULL DEFAULT '',
  zadane     TEXT NOT NULL DEFAULT '',
  kwota      REAL NOT NULL DEFAULT 0,
  zaplacone  INTEGER NOT NULL DEFAULT 0, -- 0/1
  tablica    TEXT                        -- nazwa tablicy (bez .tablica.json), max 1 na lekcję
);
CREATE INDEX IF NOT EXISTS lekcje_uczen ON lekcje(uczen_id);

CREATE TABLE IF NOT EXISTS terminy (
  id         TEXT PRIMARY KEY,
  uczen_id   TEXT NOT NULL REFERENCES uczniowie(id),
  data       TEXT NOT NULL,
  godzina    TEXT NOT NULL,              -- GG:MM
  czas       INTEGER NOT NULL DEFAULT 60,
  temat      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS terminy_uczen ON terminy(uczen_id);

-- Pliki w R2: klucz = "<id ucznia>/<nazwa>", w koszu "kosz/<id>-<czas>-<nazwa>".
CREATE TABLE IF NOT EXISTS pliki (
  klucz      TEXT PRIMARY KEY,
  uczen_id   TEXT NOT NULL,
  nazwa      TEXT NOT NULL,
  rozmiar    INTEGER NOT NULL,
  dodano     INTEGER NOT NULL,           -- ms od 1970
  usunieto   INTEGER                     -- NULL = aktywny, liczba = w koszu
);
CREATE INDEX IF NOT EXISTS pliki_uczen ON pliki(uczen_id, usunieto);
