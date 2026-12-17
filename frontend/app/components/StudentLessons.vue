<script setup lang="ts">
// Historia lekcji ucznia: dodawanie, edycja w miejscu, oznaczanie płatności.
const props = defineProps<{ student: any, files?: any[] }>()
const s = computed(() => props.student)

const { startLesson } = useStartLesson()

// tablice ucznia (pliki *.tablica.json) do powiązania z lekcją
const boardItems = computed(() => [
  { label: '— brak —', value: '' },
  ...(props.files || [])
    .filter(f => isBoardJson(f.name))
    .map(f => ({ label: boardBase(f.name), value: boardBase(f.name) })),
])

// szczegóły lekcji z miniaturkami tablic
const detail = ref<any | null>(null)
const detailBoards = computed(() => (detail.value?.tablice || []).map((base: string) => {
  const png = (props.files || []).find(f => f.name.toLowerCase() === (base + '.tablica.png').toLowerCase())
  return { base, png: png ? fileUrl(s.value.id, png.name) + '?v=' + Math.round(png.added || 0) : null }
}))

const lekcje = computed<any[]>(() => s.value.lekcje || [])
const sorted = computed(() => [...lekcje.value].sort((a, b) => (b.data + b.id).localeCompare(a.data + a.id)))
const t = computed(() => totals(lekcje.value))

const adding = ref(false)
const nf = reactive({ data: todayStr(), czas: 60, kwota: (parseRate(props.student) || '') as number | '', temat: '', zadane: '' })

async function add() {
  try {
    const l = await lessonApi(s.value, 'POST', null, { ...nf, zaplacone: false })
    if (!s.value.lekcje) s.value.lekcje = []
    s.value.lekcje.push(l)
    nf.temat = ''; nf.zadane = ''
    adding.value = false
    notify('Lekcja dodana')
  } catch (e: any) { notify('Błąd: ' + e.message, 'error') }
}

async function save(l: any, patch: any) {
  try { Object.assign(l, await lessonApi(s.value, 'PUT', l.id, patch)) }
  catch (e: any) { notify('Błąd zapisu: ' + e.message, 'error') }
}

async function remove(l: any) {
  if (!await confirmDialog({ title: 'Usunąć lekcję?', text: `Lekcja z dnia ${l.data}`, label: 'Usuń lekcję' })) return
  await lessonApi(s.value, 'DELETE', l.id)
  s.value.lekcje = lekcje.value.filter(x => x.id !== l.id)
}

async function removeDetail() {
  const l = detail.value
  if (!l) return
  await remove(l)
  if (!lekcje.value.some(x => x.id === l.id)) detail.value = null
}

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru']
const dayOf = (d: string) => (d || '').slice(8, 10)
const monthYear = (d: string) => `${MONTHS[+(d || '').slice(5, 7) - 1] ?? ''} ${(d || '').slice(0, 4)}`

async function payAll() {
  const unpaid = lekcje.value.filter(x => !x.zaplacone)
  if (!await confirmDialog({
    title: 'Oznaczyć wszystkie jako zapłacone?',
    text: `${unpaid.length} lekcji na kwotę ${money(t.value.doZaplaty)}`, label: 'Oznacz jako zapłacone', color: 'primary',
  })) return
  for (const l of unpaid) await save(l, { zaplacone: true })
}
</script>

<template>
  <UCard>
    <template #header>
      <div class="flex flex-wrap items-center gap-2">
        <span class="font-semibold">Lekcje ({{ lekcje.length }})</span>
        <span class="flex-1" />
        <UButton color="neutral" variant="outline" :icon="adding ? 'i-lucide-x' : 'i-lucide-plus'" :label="adding ? 'Anuluj' : 'Dodaj lekcję'" @click="adding = !adding" />
        <UButton icon="i-lucide-play" label="Rozpocznij lekcję" @click="startLesson(s, props.files || [])" />
        <span class="text-sm text-muted">godzin: <b class="text-default">{{ +t.godz.toFixed(2) }}</b></span>
        <UBadge color="primary" variant="subtle" :label="`zapłacono ${money(t.zaplacono)}`" />
        <UBadge :color="t.doZaplaty > 0 ? 'error' : 'neutral'" variant="subtle" :label="`do zapłaty ${money(t.doZaplaty)}${t.nDo ? ` (${t.nDo})` : ''}`" />
        <UButton v-if="t.nDo" size="xs" color="neutral" variant="outline" icon="i-lucide-check-check" label="Oznacz wszystkie jako zapłacone" @click="payAll" />
      </div>
    </template>

    <form v-if="adding" class="mb-5 grid grid-cols-2 items-end gap-3 md:grid-cols-[150px_90px_110px_1fr_1fr_auto]" @submit.prevent="add">
      <UFormField label="Data"><UInput v-model="nf.data" type="date" class="w-full" /></UFormField>
      <UFormField label="Minuty"><UInput v-model.number="nf.czas" type="number" min="0" step="5" class="w-full" /></UFormField>
      <UFormField label="Kwota (zł)"><UInput v-model.number="nf.kwota" type="number" min="0" step="5" class="w-full" /></UFormField>
      <UFormField label="Temat"><UInput v-model="nf.temat" placeholder="Co przerobiono" class="w-full" /></UFormField>
      <UFormField label="Zadane"><UInput v-model="nf.zadane" placeholder="Co zadane" class="w-full" /></UFormField>
      <UButton type="submit" icon="i-lucide-plus" label="Dodaj lekcję" />
    </form>

    <ul v-if="sorted.length" class="-mx-4 divide-y divide-default border-t border-default sm:-mx-6">
      <li v-for="l in sorted" :key="l.id">
        <button
          type="button"
          class="flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-elevated/60 focus-visible:bg-elevated/60 focus-visible:outline-none sm:px-6"
          @click="detail = l"
        >
          <span class="w-14 shrink-0 text-center leading-tight">
            <span class="block text-xl font-semibold">{{ dayOf(l.data) }}</span>
            <span class="block text-xs text-muted">{{ monthYear(l.data) }}</span>
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate font-medium">{{ l.temat || 'Bez tematu' }}</span>
            <span class="mt-0.5 flex items-center gap-1.5 text-sm" :class="l.zadane ? 'text-toned' : 'text-muted'">
              <UIcon :name="l.zadane ? 'i-lucide-house' : 'i-lucide-minus'" class="size-4 shrink-0" />
              <span class="truncate">{{ l.zadane || 'Brak zadania domowego' }}</span>
            </span>
          </span>
          <UBadge v-if="l.tablice?.[0]" color="neutral" variant="subtle" icon="i-lucide-presentation" label="Tablica" class="hidden sm:inline-flex" />
          <span class="shrink-0 text-right">
            <span class="block text-sm">{{ l.czas }} min · {{ money(l.kwota) }}</span>
            <UBadge :color="l.zaplacone ? 'success' : 'warning'" variant="subtle" size="sm" :label="l.zaplacone ? 'opłacona' : 'do zapłaty'" />
          </span>
          <UIcon name="i-lucide-chevron-right" class="size-5 shrink-0 text-muted" />
        </button>
      </li>
    </ul>
    <p v-else class="py-4 text-muted">Brak lekcji. Dodaj pierwszą powyżej.</p>

    <USlideover
      :open="!!detail" :title="detail ? `Lekcja z ${detail.data}` : ''" description="Zmiany zapisują się automatycznie."
      @update:open="(v: boolean) => { if (!v) detail = null }"
    >
      <template #body>
        <div v-if="detail" class="space-y-4">
          <div class="grid grid-cols-3 gap-3">
            <UFormField label="Data" class="col-span-3 sm:col-span-1"><UInput v-model="detail.data" type="date" class="w-full" @change="save(detail, { data: detail.data })" /></UFormField>
            <UFormField label="Minuty"><UInput v-model="detail.czas" type="number" min="0" step="5" class="w-full" @change="save(detail, { czas: detail.czas })" /></UFormField>
            <UFormField label="Kwota (zł)"><UInput v-model="detail.kwota" type="number" min="0" step="5" class="w-full" @change="save(detail, { kwota: detail.kwota })" /></UFormField>
          </div>
          <UFormField label="Temat"><UTextarea v-model="detail.temat" :rows="2" autoresize class="w-full" @change="save(detail, { temat: detail.temat })" /></UFormField>
          <UFormField label="Zadane"><UTextarea v-model="detail.zadane" :rows="3" autoresize class="w-full" @change="save(detail, { zadane: detail.zadane })" /></UFormField>
          <USwitch :model-value="!!detail.zaplacone" label="Zapłacone" @update:model-value="(v: boolean) => save(detail, { zaplacone: !!v })" />

          <UFormField label="Tablica">
            <USelectMenu
              :model-value="detail.tablice?.[0] ?? ''" :items="boardItems" value-key="value" class="w-full"
              @update:model-value="(v: any) => save(detail, { tablice: v ? [v] : [] })"
            />
          </UFormField>
          <div v-if="detailBoards.length" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <a
              v-for="b in detailBoards" :key="b.base"
              :href="b.png || undefined" target="_blank"
              class="block overflow-hidden rounded-lg ring ring-default"
            >
              <img v-if="b.png" :src="b.png" :alt="b.base" class="h-40 w-full bg-elevated object-contain">
              <div v-else class="grid h-40 place-items-center bg-elevated text-muted">brak podglądu</div>
              <div class="truncate p-2 text-sm font-medium">{{ b.base }}</div>
            </a>
          </div>
        </div>
      </template>
      <template #footer>
        <div v-if="detail" class="flex w-full justify-between">
          <UButton color="error" variant="ghost" icon="i-lucide-trash-2" label="Usuń lekcję" @click="removeDetail" />
          <UButton color="neutral" variant="outline" label="Zamknij" @click="detail = null" />
        </div>
      </template>
    </USlideover>
  </UCard>
</template>
