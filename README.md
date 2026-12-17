# Korepetycje

Jednoosobowa aplikacja do prowadzenia korepetycji. Działa lokalnie, bez kont i haseł.
Wymaga tylko Node.js.

## Uruchomienie

Dwukrotnie kliknij `start.bat` (otworzy się `http://localhost:3000`). Okno konsoli musi zostać otwarte.

## Interfejs (Nuxt + Nuxt UI)

Interfejs to aplikacja Nuxt 4 z biblioteką Nuxt UI, w folderze `frontend\` (tryb SPA, bez serwera Nuxt).
Do **codziennego używania nic nie trzeba instalować**: `start.bat` serwuje gotowe pliki z folderu `public\`.

Zmiany w wyglądzie (wymagają Node.js; pierwszy raz zainstaluj zależności):

```powershell
cd frontend
npm install          # tylko za pierwszym razem (folder node_modules ma kilkaset MB)
npm run build        # buduje i kopiuje wynik do ..\public (potem odśwież stronę)
npm run dev          # opcjonalnie: podgląd na żywo na http://localhost:3001 (serwer na :3000 musi działać)
```

- `frontend\app\pages` – ekrany (kalendarz, rozliczenia, karta ucznia), `components` – okna i panele,
  `layouts\default.vue` – menu boczne, `utils\format.ts` – daty i kwoty.
- `frontend\public\tablica.js` – tablica (whiteboard), osobny skrypt bez zależności.
- Adresy mają postać `/#/kalendarz`, `/#/rozliczenia`, `/#/uczen/<id>`.
- `stary-interfejs\` – poprzednia wersja (jeden plik HTML), zachowana na wszelki wypadek.
  Żeby do niej wrócić, skopiuj jej zawartość do `public\`.

## Gdzie są dane

Wszystko w folderze `dane\` (kopia folderu = kopia zapasowa):

- `dane\db.json` – uczniowie, lekcje, terminy,
- `dane\pliki\<id ucznia>\` – pliki i tablice (`*.tablica.json` + `*.tablica.png`),
- `dane\kosz\` – usunięci uczniowie i pliki (można odzyskać ręcznie).

## Serwer MCP (dostęp dla agenta)

`mcp-server.js` udostępnia agentowi uczniów, lekcje, kalendarz, rozliczenia, pliki i tablice
(21 narzędzi). Jeśli aplikacja nie działa, serwer MCP uruchamia ją sam w tle.
Adres aplikacji można zmienić zmienną `KOREPETYCJE_URL` (domyślnie `http://localhost:3000`).

**Claude Code – w tym folderze:** plik `.mcp.json` jest gotowy (Claude Code zapyta o zgodę przy pierwszym użyciu).

**Claude Code – z dowolnego miejsca:**

```powershell
claude mcp add korepetycje --scope user -- node "C:\Users\Dominik\Documents\repos\Korepetycje\mcp-server.js"
```

**Inny klient MCP (np. Claude Desktop)** – dodaj do konfiguracji:

```json
{
  "mcpServers": {
    "korepetycje": {
      "command": "node",
      "args": ["C:\\Users\\Dominik\\Documents\\repos\\Korepetycje\\mcp-server.js"]
    }
  }
}
```

Narzędzia: `list_students`, `get_student`, `create_student`, `update_student`, `delete_student`,
`add_lesson`, `update_lesson`, `delete_lesson`, `list_appointments`, `add_appointment`,
`update_appointment`, `delete_appointment`, `complete_appointment`, `get_billing`,
`list_files`, `add_file`, `get_file`, `delete_file`, `list_boards`, `get_board`, `create_board`.
