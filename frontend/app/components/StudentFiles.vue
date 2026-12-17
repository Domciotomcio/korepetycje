<script setup lang="ts">
// Tablice i pliki ucznia. Tablica (whiteboard) to osobny skrypt /tablica.js (window.Whiteboard).
const props = defineProps<{ student: any, files: any[] }>()
const emit = defineEmits<{ reload: [], upload: [files: File[]] }>()

const boards = computed(() => props.files.filter(f => isBoardJson(f.name)))
const pngs = computed(() => new Map(props.files.filter(f => isBoardPng(f.name)).map(f => [f.name.toLowerCase(), f])))
const plain = computed(() => props.files.filter(f => !isBoardJson(f.name) && !isBoardPng(f.name)))

function openBoard(base: string | null) {
  const wb = (window as any).Whiteboard
  if (!wb) return notify('Tablica jeszcze się wczytuje – spróbuj za chwilę', 'error')
  const imageNames = props.files.filter(f => isImg(f.name) && !isBoardPng(f.name)).map(f => f.name)
  wb.open({ studentId: props.student.id, studentName: fullName(props.student), name: base, imageNames, onClose: () => emit('reload') })
}
const boardPng = (base: string) => pngs.value.get((base + '.tablica.png').toLowerCase())

async function removeFile(name: string) {
  await api(`/students/${props.student.id}/files/${encodeURIComponent(name)}`, { method: 'DELETE' })
}
async function removeBoard(b: any) {
  const base = boardBase(b.name), p = boardPng(base)
  if (!await confirmDialog({ title: `Usunąć tablicę „${base}”?`, text: 'Trafi do folderu dane/kosz.', label: 'Usuń tablicę' })) return
  await removeFile(b.name)
  if (p) await removeFile(p.name).catch(() => {})
  emit('reload')
}
async function removePlain(f: any) {
  if (!await confirmDialog({ title: 'Usunąć plik?', text: `${f.name} trafi do folderu dane/kosz.`, label: 'Usuń plik' })) return
  await removeFile(f.name)
  emit('reload')
}

// zmiana nazwy
const rename = reactive({ open: false, from: '', to: '' })
function askRename(f: any) { Object.assign(rename, { open: true, from: f.name, to: f.name }) }
async function doRename() {
  if (!rename.to.trim() || rename.to === rename.from) { rename.open = false; return }
  try {
    await api(`/students/${props.student.id}/files/${encodeURIComponent(rename.from)}`, { method: 'PATCH', body: { name: rename.to } })
    rename.open = false
    emit('reload')
  } catch (e: any) { notify('Błąd: ' + e.message, 'error') }
}

// podgląd obrazu
const lb = reactive({ open: false, url: '', name: '' })
function openFile(f: any) {
  const url = fileUrl(props.student.id, f.name)
  if (isImg(f.name)) Object.assign(lb, { open: true, url, name: f.name })
  else window.open(url, '_blank')
}

// wysyłanie
const picker = ref<HTMLInputElement>()
const over = ref(false)
function onDrop(e: DragEvent) { over.value = false; emit('upload', [...(e.dataTransfer?.files || [])]) }
function onPick() { const el = picker.value!; emit('upload', [...(el.files || [])]); el.value = '' }
</script>

<template>
  <div class="space-y-5">
    <UCard>
      <template #header>
        <div class="flex items-center gap-2">
          <span class="flex-1 font-semibold">Tablice ({{ boards.length }})</span>
          <UButton icon="i-lucide-plus" label="Nowa tablica" @click="openBoard(null)" />
        </div>
      </template>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
        <div v-for="b in boards" :key="b.name" class="flex flex-col overflow-hidden rounded-lg bg-default ring ring-default">
          <button type="button" class="grid h-32 w-full place-items-center overflow-hidden bg-elevated" @click="openBoard(boardBase(b.name))">
            <img v-if="boardPng(boardBase(b.name))" :src="fileUrl(student.id, boardPng(boardBase(b.name)).name) + '?v=' + Math.round(boardPng(boardBase(b.name)).added)" :alt="boardBase(b.name)" class="size-full object-cover">
            <UIcon v-else name="i-lucide-pen-tool" class="size-8 text-dimmed" />
          </button>
          <div class="flex-1 p-2.5 text-sm">
            <div class="break-words font-semibold">{{ boardBase(b.name) }}</div>
            <div class="text-xs text-muted">{{ fmtDate(b.added) }} · {{ fmtSize(b.size) }}</div>
          </div>
          <div class="flex items-center gap-1.5 px-2.5 pb-2.5">
            <UButton size="xs" color="neutral" variant="outline" label="Otwórz" @click="openBoard(boardBase(b.name))" />
            <UButton
              v-if="boardPng(boardBase(b.name))" size="xs" color="neutral" variant="ghost" label="PNG" icon="i-lucide-download"
              :to="fileUrl(student.id, boardPng(boardBase(b.name)).name)" :download="boardBase(b.name) + '.png'" external
            />
            <span class="flex-1" />
            <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" aria-label="Usuń tablicę" @click="removeBoard(b)" />
          </div>
        </div>
        <p v-if="!boards.length" class="col-span-full text-muted">Brak tablic. Kliknij „Nowa tablica”, wklej zadanie z książki i rozwiązuj.</p>
      </div>
    </UCard>

    <UCard>
      <template #header><span class="font-semibold">Pliki ({{ plain.length }})</span></template>
      <div
        class="mb-4 rounded-xl border-2 border-dashed p-6 text-center text-muted transition"
        :class="over ? 'border-primary bg-primary/10 text-primary' : 'border-accented'"
        @dragenter.prevent="over = true" @dragover.prevent="over = true" @dragleave.prevent="over = false" @drop.prevent="onDrop"
      >
        <div>Przeciągnij tu pliki albo wklej zrzut ekranu ze schowka (Ctrl+V)</div>
        <UButton class="mt-3" color="neutral" variant="outline" icon="i-lucide-upload" label="Wybierz pliki…" @click="picker?.click()" />
        <input ref="picker" type="file" multiple hidden @change="onPick">
      </div>

      <div class="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
        <div v-for="f in plain" :key="f.name" class="flex flex-col overflow-hidden rounded-lg bg-default ring ring-default">
          <button type="button" class="grid h-32 w-full place-items-center overflow-hidden bg-elevated text-2xl font-bold text-dimmed" @click="openFile(f)">
            <img v-if="isImg(f.name)" :src="fileUrl(student.id, f.name)" loading="lazy" :alt="f.name" class="size-full object-cover">
            <template v-else>{{ (f.name.split('.').pop() || 'plik').toUpperCase().slice(0, 4) }}</template>
          </button>
          <div class="flex-1 p-2.5 text-sm">
            <div class="break-words font-semibold">{{ f.name }}</div>
            <div class="text-xs text-muted">{{ fmtDate(f.added) }} · {{ fmtSize(f.size) }}</div>
          </div>
          <div class="flex items-center gap-1.5 px-2.5 pb-2.5">
            <UButton size="xs" color="neutral" variant="outline" label="Zmień nazwę" @click="askRename(f)" />
            <span class="flex-1" />
            <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" aria-label="Usuń plik" @click="removePlain(f)" />
          </div>
        </div>
        <p v-if="!plain.length" class="col-span-full text-muted">Brak plików. Wklej pierwszy zrzut z książki.</p>
      </div>
    </UCard>

    <UModal v-model:open="rename.open" title="Zmień nazwę pliku">
      <template #body>
        <form @submit.prevent="doRename"><UInput v-model="rename.to" autofocus class="w-full" /></form>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" label="Anuluj" @click="rename.open = false" />
          <UButton label="Zapisz" @click="doRename" />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="lb.open" :title="lb.name" :ui="{ content: 'max-w-5xl' }">
      <template #body>
        <img :src="lb.url" :alt="lb.name" class="mx-auto max-h-[75vh] rounded-md">
      </template>
    </UModal>
  </div>
</template>
