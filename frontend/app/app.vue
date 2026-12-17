<script setup lang="ts">
import { pl } from '@nuxt/ui/locale'

const now = useNow()
onMounted(() => {
  loadStudents().catch(e => notify(e.message, 'error'))
  setInterval(() => { now.value = new Date() }, 30000) // odświeża liczniki i "następną lekcję"
})
</script>

<template>
  <UApp :locale="pl">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <AppConfirm />
  </UApp>
</template>
