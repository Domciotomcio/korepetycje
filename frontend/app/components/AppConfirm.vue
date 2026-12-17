<script setup lang="ts">
const c = useConfirmState()

function done(v: boolean) {
  const r = c.value.resolve
  c.value.resolve = null
  c.value.open = false
  r?.(v)
}
// zamknięcie okna (Esc, kliknięcie obok) = "Anuluj"
watch(() => c.value.open, (o) => { if (!o && c.value.resolve) done(false) })
</script>

<template>
  <!-- z-[100]: potwierdzenie otwiera się nad innymi oknami (np. szczegóły lekcji w panelu bocznym).
       Bez tego jego tło i okno lądują w DOM przed panelem i panel je zasłania. -->
  <UModal
    v-model:open="c.open" :title="c.title" :description="c.text || undefined"
    :ui="{ overlay: 'z-[100]', content: 'z-[100]' }"
  >
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Anuluj" @click="done(false)" />
        <UButton :color="(c.color as any)" :label="c.label" @click="done(true)" />
      </div>
    </template>
  </UModal>
</template>
