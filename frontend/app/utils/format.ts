// Pomocnicze funkcje (daty, kwoty, nazwy). Nuxt importuje je automatycznie.

export const p2 = (n: number) => String(n).padStart(2, '0')
export const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const todayStr = () => ymd(new Date())
export const money = (n: number) => (Math.round(n * 100) / 100).toLocaleString('pl-PL', { maximumFractionDigits: 2 }) + ' zł'

export const DOW = ['pon', 'wt', 'śr', 'czw', 'pt', 'sob', 'niedz']
export const dowOf = (d: Date) => DOW[(d.getDay() + 6) % 7]
export const mondayOf = (d: Date) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - (x.getDay() + 6) % 7)
  return x
}
export const addDaysLocal = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const dm = (d: Date) => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}`
export const hm = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`

export const fullName = (s: any) => `${s.imie} ${s.nazwisko}`.trim()
export const subline = (s: any) => [s.przedmiot, s.klasa].filter(Boolean).join(' · ')
export const initials = (s: any) => ((s.imie?.[0] || '') + (s.nazwisko?.[0] || '')).toUpperCase() || '?'

export function normUrl(u: string) {
  u = (u || '').trim()
  if (!u) return ''
  return /^https?:\/\//i.test(u) ? u : 'https://' + u
}
export const openLink = (u: string) => { const url = normUrl(u); if (url) window.open(url, '_blank', 'noopener') }

export const fmtSize = (b: number) => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'
export const fmtDate = (ms: number) => new Date(ms).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const isImg = (n: string) => /\.(png|jpe?g|gif|webp)$/i.test(n)
export const isBoardJson = (n: string) => /\.tablica\.json$/i.test(n)
export const isBoardPng = (n: string) => /\.tablica\.png$/i.test(n)
export const boardBase = (n: string) => n.replace(/\.tablica\.json$/i, '')
export const fileUrl = (id: string, n: string) => `/pliki/${id}/${encodeURIComponent(n)}`

// ---- lekcje i rozliczenia ----
export function parseRate(s: any) {
  const n = Number(s.stawka)
  return Number.isFinite(n) ? n : 0
}
export function totals(list: any[]) {
  const t = { n: list.length, godz: 0, razem: 0, zaplacono: 0, doZaplaty: 0, nDo: 0 }
  for (const l of list) {
    t.godz += (l.czas || 0) / 60
    t.razem += l.kwota || 0
    if (l.zaplacone) t.zaplacono += l.kwota || 0
    else { t.doZaplaty += l.kwota || 0; t.nDo++ }
  }
  return t
}

// ---- terminy w kalendarzu ----
export const startOf = (a: any) => new Date(`${a.data}T${a.godzina}`)
export const endOf = (a: any) => new Date(startOf(a).getTime() + (a.czas || 0) * 60000)
export const allAppts = (students: any[]) => students.flatMap(s => (s.terminy || []).map((a: any) => ({ s, a })))
export const byStart = (x: any, y: any) => startOf(x.a).getTime() - startOf(y.a).getTime()

export function whenLabel(a: any, now: Date = new Date()) {
  const t = startOf(a)
  const day = a.data === ymd(now) ? 'dziś' : a.data === ymd(addDaysLocal(now, 1)) ? 'jutro' : `${dowOf(t)} ${dm(t)}`
  return `${day} ${a.godzina}`
}
export function nextLabel(s: any, now: Date = new Date()) {
  const a = (s.terminy || []).filter((x: any) => endOf(x) >= now).sort((x: any, y: any) => startOf(x).getTime() - startOf(y).getTime())[0]
  return a ? whenLabel(a, now) : ''
}
