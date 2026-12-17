<script setup lang="ts">
const students = useStudents()
const now = useNow()
const route = useRoute()
const q = ref('')
const addOpen = ref(false)

const shown = computed(() => {
  const t = q.value.trim().toLowerCase()
  return students.value.filter(s => !t || (fullName(s) + ' ' + subline(s)).toLowerCase().includes(t))
})
const pending = computed(() => allAppts(students.value).filter(({ a }) => endOf(a) < now.value).length)
const owe = computed(() => students.value.reduce((t, s) => t + totals(s.lekcje || []).doZaplaty, 0))

const nav = computed(() => [
  {
    label: 'Kalendarz', icon: 'i-lucide-calendar', to: '/kalendarz',
    badge: pending.value ? { label: String(pending.value), color: 'warning', variant: 'subtle' } : undefined,
  },
  {
    label: 'Rozliczenia', icon: 'i-lucide-wallet', to: '/rozliczenia',
    badge: owe.value > 0 ? { label: money(owe.value), color: 'error', variant: 'subtle' } : undefined,
  },
] as any[])
</script>

<template>
  <UDashboardGroup>
    <UDashboardSidebar resizable :default-size="19" :min-size="16" :max-size="30">
      <template #header>
        <div class="flex items-center gap-2 text-lg font-bold">
          <span class="grid size-8 place-items-center rounded-lg bg-primary text-inverted">
            <UIcon name="i-lucide-graduation-cap" class="size-5" />
          </span>
          Korepetycje
        </div>
      </template>

      <UInput v-model="q" icon="i-lucide-search" placeholder="Szukaj ucznia…" class="w-full" />
      <UNavigationMenu :items="nav" orientation="vertical" />

      <div class="px-2 text-xs font-semibold uppercase tracking-wide text-dimmed">Uczniowie</div>
      <div class="-mt-2 flex flex-col gap-0.5">
        <p v-if="!shown.length" class="px-2 py-3 text-sm text-muted">
          {{ students.length ? 'Brak wyników' : 'Nie ma jeszcze uczniów' }}
        </p>
        <NuxtLink
          v-for="s in shown"
          :key="s.id"
          :to="`/uczen/${s.id}`"
          class="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-elevated"
          :class="route.params.id === s.id ? 'bg-primary/10 text-primary' : ''"
        >
          <UAvatar :text="initials(s)" size="md" :ui="{ root: 'bg-primary/15 text-primary' }" />
          <div class="min-w-0 flex-1 leading-tight">
            <div class="flex items-center gap-1.5 font-semibold text-highlighted">
              <span class="truncate">{{ fullName(s) || '(bez nazwy)' }}</span>
              <UTooltip v-if="totals(s.lekcje || []).doZaplaty > 0" :text="`Do zapłaty: ${money(totals(s.lekcje || []).doZaplaty)}`">
                <span class="size-2 shrink-0 rounded-full bg-error" />
              </UTooltip>
            </div>
            <div class="truncate text-xs text-muted">{{ subline(s) || ' ' }}</div>
            <div v-if="nextLabel(s, now)" class="truncate text-xs text-primary">▸ {{ nextLabel(s, now) }}</div>
          </div>
          <UButton
            v-if="s.link" icon="i-lucide-video" size="xs" color="primary" variant="soft"
            aria-label="Dołącz do spotkania" @click.stop.prevent="openLink(s.link)"
          />
        </NuxtLink>
      </div>

      <template #footer>
        <div class="flex w-full items-center gap-2">
          <UButton block icon="i-lucide-plus" label="Dodaj ucznia" class="flex-1" @click="addOpen = true" />
          <UColorModeButton />
        </div>
      </template>
    </UDashboardSidebar>

    <slot />

    <ApptModal />
    <AddStudentModal v-model:open="addOpen" />
  </UDashboardGroup>
</template>
