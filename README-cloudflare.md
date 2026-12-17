# Korepetycje na Cloudflare

Folder `worker/` to wersja aplikacji na Cloudflare Workers: API przepisane z `server.js` na D1 (baza) i R2 (pliki, tablice).
Interfejs to ten sam build z `public/`. Lokalna wersja (`start.bat`) działa jak dotąd.

Plan, limity i kolejność kroków: dokument „Plan wdrożenia Korepetycji na Cloudflare” w projekcie.

## Co jest w `worker/`

- `src/index.js` – API (`/api/students...`, `/pliki/<id>/<nazwa>`) na D1 i R2, blokada uploadu przy 9 GB.
- `src/auth.js` – sprawdza token Cloudflare Access; wpuszcza tylko `ALLOWED_EMAIL` i (opcjonalnie) tokeny serwisowe. Brak konfiguracji = odmowa.
- `schema.sql` – tabele D1.
- `scripts/eksport-d1.mjs`, `scripts/wgraj-pliki.mjs` – migracja `dane/` (uruchamiana na Twoim komputerze).
- `wrangler.jsonc` – konfiguracja; `database_id`, `TEAM_DOMAIN`, `POLICY_AUD` do uzupełnienia po utworzeniu zasobów.

## Test lokalny

```powershell
cd worker
npm install
copy .dev.vars.example .dev.vars     # DEV_NO_AUTH=1, tylko lokalnie
npx wrangler d1 execute korepetycje --local --file=schema.sql
npx wrangler dev                     # http://localhost:8787
```

## Wdrożenie (po zgodzie, krok po kroku w planie)

1. `npx wrangler login`
2. `npx wrangler d1 create korepetycje` i wpisanie `database_id` do `wrangler.jsonc`
3. `npx wrangler r2 bucket create korepetycje-pliki`
4. `npx wrangler d1 execute korepetycje --remote --file=schema.sql`
5. `npx wrangler secret put ALLOWED_EMAIL` (adres wpuszczany przez Access)
6. `npx wrangler deploy`, potem włączenie Access na Workerze i uzupełnienie `TEAM_DOMAIN`, `POLICY_AUD`
7. Migracja: `npm run migracja:sql`, `npx wrangler d1 execute korepetycje --remote --file=../dane/migracja.sql`, `npm run migracja:pliki`, potem `--file=../dane/migracja-pliki.sql`
