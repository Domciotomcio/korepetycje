<script setup lang="ts">
const route = useRoute()
const students = useStudents()
const id = computed(() => route.params.id as string)
const s = computed(() => students.value.find(x => x.id === id.value))

const { files, reload, upload } = useStudentFiles(id)
const { startLesson } = useStartLesson()

const tabs = [
  { label: 'Przegląd', value: 'przeglad', icon: 'i-lucide-layout-dashboard' },
  { label: 'Lekcje', value: 'lekcje', icon: 'i-lucide-book-open' },
  { label: 'Pliki i tablice', value: 'pliki', icon: 'i-lucide-folder-open' },
]
const tab = ref('przeglad')

// ---- formularz z automatycznym zapisem ----
const KEYS = ['imie', 'nazwisko', 'przedmiot', 'klasa', 'stawka', 'link', 'notatki'] as const
const pick = (o: any) => Object.fromEntries(KEYS.map(k => [k, o?.[k] ?? '']))
const form = reactive<Record<string, any>>(pick({}))
const loadedFor = ref('')
const status = ref<'' | 'saving' | 'ok' | 'err'>('')
let timer: ReturnType<typeof setTimeout> | null = null
let pending: { sid: string, body: any } | null = null

async function flush() {
  if (timer) { clearTimeout(timer); timer = null }
  const p = pending; pending = null
  if (!p) return
  try {
    const u = await api<any>('/students/' + p.sid, { method: 'PUT', body: p.body })
    const i = students.value.findIndex(x => x.id === p.sid)
    if (i >= 0) students.value[i] = { ...students.value[i], ...u }
    if (!pending) status.value = 'ok'
  } catch (e: any) { status.value = 'err'; notify('Błąd zapisu: ' + e.message, 'error') }
}

// przy zmianie ucznia: dokończ zapis poprzedniego i wczytaj dane nowego
watch([id, s], async ([newId, student], [oldId]) => {
  if (oldId && newId !== oldId) { await flush(); tab.value = 'przeglad'; status.value = '' }
  if (student && loadedFor.value !== newId) {
    Object.assign(form, pick(student))
    loadedFor.value = newId
  }
}, { immediate: true })

watch(form, () => {
  if (!s.value || loadedFor.value !== id.value) return
  if (JSON.stringify(pick(form)) === JSON.stringify(pick(s.value))) return // bez zmian
  status.value = 'saving'
  pending = { sid: id.value, body: { ...form } }
  if (timer) clearTimeout(timer)
  timer = setTimeout(flush, 600)
}, { deep: true })

onBeforeUnmount(() => { flush() })

// ---- dane pomocnicze ----
const title = computed(() => `${form.imie} ${form.nazwisko}`.trim() || 'Nowy uczeń')
const t = computed(() => totals(s.value?.lekcje || []))
const now = useNow()
const upcoming = computed(() => (s.value?.terminy || []).filter((a: any) => endOf(a) >= now.value).sort((a: any, b: any) => startOf(a).getTime() - startOf(b).getTime()).slice(0, 6))

async function copyLink() {
  const u = normUrl(form.link)
  if (!u) return
  await navigator.clipboard.writeText(u)
  notify('Link skopiowany')
}

async function removeStudent() {
  if (!s.value) return
  const ok = await confirmDialog({
    title: `Usunąć ucznia: ${fullName(s.value)}?`,
    text: 'Jego pliki trafią do folderu dane/kosz (nie znikną bezpowrotnie).', label: 'Usuń ucznia',
  })
  if (!ok) return
  await api('/students/' + s.value.id, { method: 'DELETE' })
  timer && clearTimeout(timer); pending = null
  await loadStudents()
  notify('Uczeń usunięty')
  await navigateTo('/kalendarz')
}

// wklejanie zrzutów ekranu (gdy tablica jest zamknięta)
function onPaste(e: ClipboardEvent) {
  if ((window as any).__wbOpen) return // wklejanie obsługuje tablica
  const list = [...(e.clipboardData?.files || [])]
  if (list.length && s.value) { e.preventDefault(); upload(list) }
}
onMounted(() => document.addEventListener('paste', onPaste))
onBeforeUnmount(() => document.removeEventListener('paste', onPaste))
</script>

<template>
  <UDashboardPanel>
    <template #header>
      <UDashboardNavbar>
        <template #title>
          <div v-if="s" class="flex items-center gap-2">
            <UAvatar :text="initials(form)" size="md" :ui="{ root: 'bg-primary/15 text-primary' }" />
            <span class="font-bold">{{ title }}</span>
            <UBadge v-if="subline(form)" color="neutral" variant="outline" :label="subline(form)" class="hidden sm:inline-flex" />
          </div>
          <span v-else>Uczeń</span>
        </template>
        <template v-if="s" #right>
          <span class="text-sm" :class="status === 'ok' ? 'text-success' : status === 'err' ? 'text-error' : 'text-muted'">
            {{ status === 'saving' ? 'Zapisywanie…' : status === 'ok' ? '✓ Zapisano' : status === 'err' ? 'Błąd zapisu' : '' }}
          </span>
        </template>
      </UDashboardNavbar>
      <UDashboardToolbar v-if="s">
        <UTabs v-model="tab" :items="tabs" :content="false" variant="link" size="md" class="w-full" />
      </UDashboardToolbar>
    </template>

    <template #body>
      <div v-if="!s" class="mx-auto mt-16 max-w-md text-center text-muted">
        <p>{{ students.length ? 'Nie znaleziono takiego ucznia.' : 'Wczytywanie…' }}</p>
        <UButton v-if="students.length" class="mt-4" to="/kalendarz" label="Wróć do kalendarza" color="neutral" variant="outline" />
      </div>

      <div v-else class="mx-auto w-full max-w-5xl space-y-5">
        <!-- Przegląd -->
        <template v-if="tab === 'przeglad'">
          <div class="grid grid-cols-3 gap-3">
            <UCard :ui="{ body: 'p-4 sm:p-4' }"><div class="text-sm text-muted">Lekcji</div><div class="text-2xl font-bold">{{ t.n }}</div></UCard>
            <UCard :ui="{ body: 'p-4 sm:p-4' }"><div class="text-sm text-muted">Zapłacono</div><div class="text-2xl font-bold text-primary">{{ money(t.zaplacono) }}</div></UCard>
            <UCard :ui="{ body: 'p-4 sm:p-4' }">
              <div class="text-sm text-muted">Do zapłaty</div>
              <div class="text-2xl font-bold" :class="t.doZaplaty > 0 ? 'text-error' : ''">{{ money(t.doZaplaty) }}</div>
            </UCard>
          </div>

          <UCard>
            <template #header><span class="font-semibold">Spotkanie online</span></template>
            <UFormField label="Stały link do spotkania">
              <div class="flex gap-2">
                <UInput v-model="form.link" placeholder="np. https://meet.google.com/abc-defg-hij" class="flex-1" />
                <UButton color="neutral" variant="outline" icon="i-lucide-copy" label="Kopiuj" :disabled="!form.link.trim()" @click="copyLink" />
                <UButton icon="i-lucide-video" label="Dołącz" :disabled="!form.link.trim()" @click="openLink(form.link)" />
                <UButton icon="i-lucide-play" label="Rozpocznij lekcję" @click="startLesson(s, files)" />
              </div>
            </UFormField>
          </UCard>

          <UCard>
            <template #header><span class="font-semibold">Dane ucznia</span></template>
            <div class="space-y-4">
              <div class="grid gap-4 sm:grid-cols-2">
                <UFormField label="Imię"><UInput v-model="form.imie" class="w-full" /></UFormField>
                <UFormField label="Nazwisko"><UInput v-model="form.nazwisko" class="w-full" /></UFormField>
              </div>
              <div class="grid gap-4 sm:grid-cols-3">
                <UFormField label="Przedmiot / zakres"><UInput v-model="form.przedmiot" placeholder="np. matematyka podstawowa" class="w-full" /></UFormField>
                <UFormField label="Klasa"><UInput v-model="form.klasa" placeholder="np. 2 LO" class="w-full" /></UFormField>
                <UFormField label="Stawka"><UInput v-model="form.stawka" type="number" min="0" step="5" placeholder="np. 100" class="w-full"><template #trailing><span class="text-xs text-muted">zł / 60 min</span></template></UInput></UFormField>
              </div>
              <UFormField label="Notatki">
                <UTextarea v-model="form.notatki" :rows="5" autoresize placeholder="Co przerobione, co zadane, na co uważać…" class="w-full" />
              </UFormField>
            </div>
          </UCard>

          <UCard>
            <template #header>
              <div class="flex items-center gap-2">
                <span class="flex-1 font-semibold">Najbliższe terminy</span>
                <UButton color="neutral" variant="outline" icon="i-lucide-calendar" label="Kalendarz" to="/kalendarz" />
                <UButton icon="i-lucide-plus" label="Zaplanuj lekcję" @click="openApptModal({ studentId: s.id })" />
              </div>
            </template>
            <ul v-if="upcoming.length" class="divide-y divide-default">
              <li v-for="a in upcoming" :key="a.id" class="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2 text-base tabular-nums">
                <span class="w-48 font-semibold text-highlighted">{{ dowOf(startOf(a)) }} {{ dm(startOf(a)) }}.{{ startOf(a).getFullYear() }}</span>
                <span class="text-default">{{ a.godzina }}–{{ hm(endOf(a)) }}</span>
                <span v-if="a.temat" class="text-default">{{ a.temat }}</span>
              </li>
            </ul>
            <p v-else class="text-muted">Brak zaplanowanych terminów.</p>
          </UCard>
        </template>

        <!-- Lekcje -->
        <StudentLessons v-else-if="tab === 'lekcje'" :student="s" :files="files" />

        <!-- Pliki i tablice -->
        <StudentFiles v-else :student="s" :files="files" @reload="reload().then(loadStudents)" @upload="upload" />

        <div class="flex justify-end border-t border-default pt-4">
          <UButton color="error" variant="ghost" size="sm" icon="i-lucide-trash-2" label="Usuń ucznia" aria-label="Usuń ucznia" @click="removeStudent" />
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
