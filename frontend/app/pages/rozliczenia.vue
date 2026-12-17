<script setup lang="ts">
const students = useStudents()
const month = ref('all')

const monthOf = (l: any) => l.data.slice(0, 7)
const monthName = (m: string) => {
  const [y, mo] = m.split('-').map(Number)
  return new Date(y!, mo! - 1, 1).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' })
}
const months = computed(() => [...new Set(students.value.flatMap(s => (s.lekcje || []).map(monthOf)))].sort().reverse() as string[])
const monthItems = computed(() => [
  { label: 'Wszystkie miesiące', value: 'all' },
  ...months.value.map(m => ({ label: monthName(m), value: m })),
])
watch(months, (ms) => { if (month.value !== 'all' && !ms.includes(month.value)) month.value = 'all' })

const rows = computed(() => {
  const out: any[] = []
  for (const s of students.value) {
    const ls = (s.lekcje || []).filter((l: any) => month.value === 'all' || monthOf(l) === month.value)
    if (!ls.length) continue
    out.push({ id: s.id, uczen: fullName(s), t: totals(ls) })
  }
  return out.sort((a, b) => b.t.doZaplaty - a.t.doZaplaty || a.uczen.localeCompare(b.uczen, 'pl'))
})
const sum = computed(() => totals(students.value.flatMap(s => (s.lekcje || []).filter((l: any) => month.value === 'all' || monthOf(l) === month.value))))

const initials = (name: string) => name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()
</script>

<template>
  <UDashboardPanel>
    <template #header>
      <UDashboardNavbar title="Rozliczenia">
        <template #right>
          <USelect v-model="month" :items="monthItems" class="w-56" />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="mx-auto w-full max-w-5xl space-y-5">
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
          <UCard :ui="{ body: 'p-4 sm:p-4' }"><div class="text-sm text-muted">Lekcji</div><div class="text-2xl font-bold">{{ sum.n }}</div></UCard>
          <UCard :ui="{ body: 'p-4 sm:p-4' }"><div class="text-sm text-muted">Razem</div><div class="text-2xl font-bold">{{ money(sum.razem) }}</div></UCard>
          <UCard :ui="{ body: 'p-4 sm:p-4' }"><div class="text-sm text-muted">Zapłacono</div><div class="text-2xl font-bold text-primary">{{ money(sum.zaplacono) }}</div></UCard>
          <UCard :ui="{ body: 'p-4 sm:p-4' }">
            <div class="text-sm text-muted">Do zapłaty</div>
            <div class="text-2xl font-bold" :class="sum.doZaplaty > 0 ? 'text-error' : ''">{{ money(sum.doZaplaty) }}</div>
          </UCard>
        </div>

        <UCard :ui="{ body: 'p-0 sm:p-0' }">
          <ul v-if="rows.length" class="divide-y divide-default">
            <li v-for="r in rows" :key="r.id">
              <NuxtLink
                :to="`/uczen/${r.id}`"
                class="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-elevated/60 focus-visible:bg-elevated/60 focus-visible:outline-none sm:px-6"
              >
                <UAvatar :text="initials(r.uczen)" size="lg" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-medium">{{ r.uczen }}</span>
                  <span class="mt-0.5 block truncate text-sm text-muted">
                    {{ r.t.n }} {{ r.t.n === 1 ? 'lekcja' : 'lekcji' }} · {{ +r.t.godz.toFixed(2) }} godz. · razem {{ money(r.t.razem) }}
                  </span>
                </span>
                <span class="shrink-0 text-right">
                  <span class="block text-sm tabular-nums text-muted">zapłacono {{ money(r.t.zaplacono) }}</span>
                  <UBadge
                    :color="r.t.doZaplaty > 0 ? 'warning' : 'success'" variant="subtle" size="sm"
                    :label="r.t.doZaplaty > 0 ? `do zapłaty ${money(r.t.doZaplaty)}` : 'rozliczono'"
                  />
                </span>
                <UIcon name="i-lucide-chevron-right" class="size-5 shrink-0 text-muted" />
              </NuxtLink>
            </li>
          </ul>
          <p v-else class="p-6 text-muted">Brak lekcji w tym okresie. Dodaj je w karcie ucznia.</p>
        </UCard>
      </div>
    </template>
  </UDashboardPanel>
</template>
