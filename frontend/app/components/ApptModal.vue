<script setup lang="ts">
// Okno "Zaplanuj lekcję" / "Edytuj termin". Stan w useApptModal(), otwieranie: openApptModal().
const m = useApptModal()
const students = useStudents()
const weekStart = useState<Date>('weekStart', () => mondayOf(new Date()))
const busy = ref(false)

const form = reactive({ studentId: '', data: '', godzina: '16:00', czas: 60, powtorz: 1, temat: '' })
const studentItems = computed(() => students.value.map(s => ({ label: fullName(s), value: s.id })))

watch(() => m.value.open, (open) => {
  if (!open) return
  const e = m.value.edit
  if (e) Object.assign(form, { studentId: e.s.id, data: e.a.data, godzina: e.a.godzina, czas: e.a.czas, powtorz: 1, temat: e.a.temat || '' })
  else Object.assign(form, { studentId: m.value.studentId || students.value[0]?.id || '', data: m.value.date || todayStr(), godzina: '16:00', czas: 60, powtorz: 1, temat: '' })
})

async function submit() {
  const s = students.value.find(x => x.id === form.studentId)
  if (!s) return notify('Najpierw dodaj ucznia', 'error')
  if (!form.data) return notify('Podaj datę', 'error')
  const body: any = { data: form.data, godzina: form.godzina || '16:00', czas: form.czas, temat: form.temat }
  busy.value = true
  try {
    if (m.value.edit) await apptApi(s, 'PUT', m.value.edit.a.id, body)
    else await apptApi(s, 'POST', null, { ...body, powtorz: form.powtorz })
  } catch (e: any) {
    busy.value = false
    return notify('Błąd: ' + e.message, 'error')
  }
  busy.value = false
  notify(m.value.edit ? 'Termin zapisany' : (form.powtorz > 1 ? `Dodano terminy: ${form.powtorz}` : 'Termin dodany'))
  const [y, mo, d] = form.data.split('-').map(Number)
  weekStart.value = mondayOf(new Date(y!, mo! - 1, d))
  m.value.open = false
  await loadStudents()
}

async function remove() {
  const e = m.value.edit
  if (e && await deleteAppt(e.s, e.a)) m.value.open = false
}
</script>

<template>
  <UModal v-model:open="m.open" :title="m.edit ? `Edytuj termin – ${fullName(m.edit.s)}` : 'Zaplanuj lekcję'">
    <template #body>
      <p v-if="!students.length" class="text-muted">Najpierw dodaj ucznia (przycisk w menu po lewej).</p>
      <form v-else class="grid grid-cols-3 gap-4" @submit.prevent="submit">
        <UFormField label="Uczeń" class="col-span-3">
          <USelect v-model="form.studentId" :items="studentItems" :disabled="!!m.edit" class="w-full" />
        </UFormField>
        <UFormField label="Data"><UInput v-model="form.data" type="date" class="w-full" /></UFormField>
        <UFormField label="Godzina"><UInput v-model="form.godzina" type="time" class="w-full" /></UFormField>
        <UFormField label="Minuty"><UInput v-model.number="form.czas" type="number" min="5" step="5" class="w-full" /></UFormField>
        <UFormField v-if="!m.edit" label="Tygodni" help="Co 7 dni">
          <UInput v-model.number="form.powtorz" type="number" min="1" max="52" class="w-full" />
        </UFormField>
        <UFormField label="Notatka" :class="m.edit ? 'col-span-3' : 'col-span-2'">
          <UInput v-model="form.temat" placeholder="np. powtórka przed sprawdzianem" class="w-full" />
        </UFormField>
        <button type="submit" class="hidden" tabindex="-1" aria-hidden="true" />
      </form>
    </template>
    <template #footer>
      <div class="flex w-full items-center gap-2">
        <UButton v-if="m.edit" color="error" variant="soft" icon="i-lucide-trash-2" label="Usuń termin" @click="remove" />
        <span class="flex-1" />
        <UButton color="neutral" variant="ghost" label="Anuluj" @click="m.open = false" />
        <UButton v-if="students.length" :label="m.edit ? 'Zapisz' : 'Dodaj'" :loading="busy" @click="submit" />
      </div>
    </template>
  </UModal>
</template>
