<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })
const form = reactive({ imie: '', nazwisko: '', przedmiot: '', klasa: '', stawka: '' })
const busy = ref(false)

watch(open, (o) => { if (o) Object.assign(form, { imie: '', nazwisko: '', przedmiot: '', klasa: '', stawka: '' }) })

async function submit() {
  if (!form.imie.trim() && !form.nazwisko.trim()) return notify('Podaj imię lub nazwisko', 'error')
  busy.value = true
  try {
    const s = await api<any>('/students', { method: 'POST', body: { ...form } })
    await loadStudents()
    open.value = false
    notify('Uczeń dodany')
    await navigateTo(`/uczen/${s.id}`)
  } catch (e: any) {
    notify('Błąd: ' + e.message, 'error')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" title="Nowy uczeń" description="Resztę danych (link do spotkania, notatki) uzupełnisz na karcie ucznia.">
    <template #body>
      <form class="grid grid-cols-2 gap-4" @submit.prevent="submit">
        <UFormField label="Imię"><UInput v-model="form.imie" autofocus class="w-full" /></UFormField>
        <UFormField label="Nazwisko"><UInput v-model="form.nazwisko" class="w-full" /></UFormField>
        <UFormField label="Przedmiot / zakres"><UInput v-model="form.przedmiot" placeholder="np. matematyka" class="w-full" /></UFormField>
        <UFormField label="Klasa"><UInput v-model="form.klasa" placeholder="np. 2 LO" class="w-full" /></UFormField>
        <UFormField label="Stawka" class="col-span-2"><UInput v-model="form.stawka" type="number" min="0" step="5" placeholder="np. 100" class="w-full"><template #trailing><span class="text-xs text-muted">zł / 60 min</span></template></UInput></UFormField>
        <button type="submit" class="hidden" tabindex="-1" aria-hidden="true" />
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Anuluj" @click="open = false" />
        <UButton label="Dodaj ucznia" :loading="busy" @click="submit" />
      </div>
    </template>
  </UModal>
</template>
