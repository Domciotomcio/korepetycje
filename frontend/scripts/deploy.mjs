// Kopiuje wynik `nuxt generate` (.output/public) do ../public, skąd serwuje go server.js.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const from = join(here, '..', '.output', 'public')
const to = join(here, '..', '..', 'public')

if (!existsSync(join(from, 'index.html'))) {
  console.error('Brak .output/public/index.html – najpierw uruchom `nuxt generate`.')
  process.exit(1)
}
mkdirSync(to, { recursive: true })
for (const f of readdirSync(to)) rmSync(join(to, f), { recursive: true, force: true })
cpSync(from, to, { recursive: true })
console.log('Interfejs skopiowany do', to)
