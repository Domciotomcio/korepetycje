// Dostęp do API (server.js) i wspólny stan: uczniowie, "teraz", okna dialogowe.

export async function api<T = any>(path: string, opts: any = {}): Promise<T> {
  try {
    return await $fetch<T>('/api' + path, opts)
  } catch (e: any) {
    throw new Error(e?.data?.error || e?.statusMessage || 'Brak połączenia z serwerem')
  }
}

export const useStudents = () => useState<any[]>('students', () => [])
export const useNow = () => useState<Date>('now', () => new Date())

export async function loadStudents() {
  const list = await api<any[]>('/students')
  list.sort((a, b) => fullName(a).localeCompare(fullName(b), 'pl'))
  useStudents().value = list
}

export const lessonApi = (s: any, method: string, lid: string | null, body?: any) =>
  api(`/students/${s.id}/lessons${lid ? '/' + lid : ''}`, { method, body })
export const apptApi = (s: any, method: string, aid: string | null, body?: any) =>
  api(`/students/${s.id}/appointments${aid ? '/' + aid : ''}`, { method, body })

export function notify(title: string, color: 'success' | 'error' | 'neutral' = 'success') {
  useToast().add({ title, color, icon: color === 'error' ? 'i-lucide-circle-alert' : 'i-lucide-check' })
}

// ---- potwierdzenia (zamiast confirm() przeglądarki) ----
interface ConfirmState { open: boolean; title: string; text: string; label: string; color: string; resolve: ((v: boolean) => void) | null }
export const useConfirmState = () => useState<ConfirmState>('confirm', () => ({ open: false, title: '', text: '', label: 'Usuń', color: 'error', resolve: null }))
export function confirmDialog(o: { title: string; text?: string; label?: string; color?: string }) {
  const st = useConfirmState()
  return new Promise<boolean>((resolve) => {
    st.value = { open: true, title: o.title, text: o.text || '', label: o.label || 'Usuń', color: o.color || 'error', resolve }
  })
}

// ---- okno planowania / edycji terminu (otwierane z kilku miejsc) ----
export const useApptModal = () => useState<any>('apptModal', () => ({ open: false, edit: null, date: '', studentId: '' }))
export function openApptModal(o: { edit?: { s: any, a: any } | null, date?: string, studentId?: string } = {}) {
  Object.assign(useApptModal().value, { open: true, edit: o.edit || null, date: o.date || '', studentId: o.studentId || '' })
}

export async function completeAppt(s: any, a: any) {
  await lessonApi(s, 'POST', null, { data: a.data, czas: a.czas, kwota: parseRate(s), temat: a.temat, zadane: '', zaplacone: false })
  await apptApi(s, 'DELETE', a.id)
  notify('Lekcja dodana do historii i rozliczeń')
  await loadStudents()
}
export async function deleteAppt(s: any, a: any) {
  const ok = await confirmDialog({ title: 'Usunąć termin?', text: `${fullName(s)}, ${a.data} ${a.godzina}`, label: 'Usuń termin' })
  if (!ok) return false
  await apptApi(s, 'DELETE', a.id)
  await loadStudents()
  return true
}
