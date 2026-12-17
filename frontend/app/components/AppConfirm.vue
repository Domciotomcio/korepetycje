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
  <UModal v-model:open="c.open" :title="c.title" :description="c.text || undefined">
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Anuluj" @click="done(false)" />
        <UButton :color="(c.color as any)" :label="c.label" @click="done(true)" />
      </div>
    </template>
  </UModal>
</template>
