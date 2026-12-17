<script setup lang="ts">
const students = useStudents()
const now = useNow()
const weekStart = useState<Date>('weekStart', () => mondayOf(new Date()))

const all = computed(() => allAppts(students.value))
const past = computed(() => all.value.filter(({ a }) => endOf(a) < now.value).sort((x, y) => startOf(y.a).getTime() - startOf(x.a).getTime()))
const todayS = computed(() => ymd(now.value))
const todays = computed(() => all.value.filter(x => x.a.data === todayS.value && endOf(x.a) >= now.value).sort(byStart))
const nextUp = computed(() => all.value.filter(x => endOf(x.a) >= now.value).sort(byStart)[0])

const days = computed(() => Array.from({ length: 7 }, (_, i) => {
  const d = addDaysLocal(weekStart.value, i)
  const ds = ymd(d)
  return { i, d, ds, items: all.value.filter(x => x.a.data === ds).sort(byStart) }
}))
const weekCount = computed(() => days.value.reduce((n, d) => n + d.items.length, 0))
const weekHours = computed(() => days.value.reduce((t, d) => t + d.items.reduce((h, { a }) => h + (a.czas || 0) / 60, 0), 0))
const weekLabel = computed(() => {
  const end = addDaysLocal(weekStart.value, 6)
  return `${dm(weekStart.value)} – ${dm(end)}.${end.getFullYear()}`
})

const shiftWeek = (n: number) => { weekStart.value = addDaysLocal(weekStart.value, n) }

function menu(s: any, a: any) {
  return [
    [
      { label: 'Odbyła się', icon: 'i-lucide-check', onSelect: () => completeAppt(s, a) },
      { label: 'Edytuj termin', icon: 'i-lucide-pencil', onSelect: () => openApptModal({ edit: { s, a } }) },
      { label: 'Karta ucznia', icon: 'i-lucide-user', to: `/uczen/${s.id}` },
    ],
    [{ label: 'Usuń termin', icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => deleteAppt(s, a) }],
  ]
}
</script>

<template>
  <UDashboardPanel>
    <template #header>
      <UDashboardNavbar title="Kalendarz">
        <template #right>
          <UButton icon="i-lucide-plus" label="Zaplanuj lekcję" @click="openApptModal()" />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="mx-auto w-full max-w-6xl space-y-5">
        <!-- do potwierdzenia -->
        <UAlert v-if="past.length" color="warning" variant="subtle" icon="i-lucide-clock" :title="`Do potwierdzenia (${past.length})`">
          <template #description>
            <p class="mb-1">Te terminy już minęły. Potwierdź, że lekcja się odbyła (trafi do historii i rozliczeń), albo usuń termin.</p>
            <div v-for="{ s, a } in past" :key="a.id" class="flex flex-wrap items-center gap-3 border-t border-warning/25 py-2">
              <span class="w-36 font-medium tabular-nums">{{ dowOf(startOf(a)) }} {{ dm(startOf(a)) }} {{ a.godzina }}</span>
              <span class="min-w-0 flex-1 truncate text-default"><b>{{ fullName(s) }}</b><template v-if="a.temat"> – {{ a.temat }}</template></span>
              <UButton size="sm" icon="i-lucide-check" label="Odbyła się" @click="completeAppt(s, a)" />
              <UButton size="sm" color="neutral" variant="ghost" label="Usuń" @click="deleteAppt(s, a)" />
            </div>
          </template>
        </UAlert>

        <!-- dziś -->
        <UCard>
          <template #header>
            <div class="flex items-center gap-2 font-semibold">
              Dziś · {{ dowOf(now) }} {{ dm(now) }}
              <UBadge v-if="todays.length" color="primary" variant="subtle" :label="`${todays.length} ${todays.length === 1 ? 'lekcja' : 'lekcje'}`" />
            </div>
          </template>
          <div v-if="todays.length" class="divide-y divide-default">
            <div
              v-for="{ s, a } in todays" :key="a.id"
              class="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0"
            >
              <span class="w-28 font-semibold tabular-nums">{{ a.godzina }}–{{ hm(endOf(a)) }}</span>
              <div class="min-w-0 flex-1">
                <div class="font-medium text-highlighted">{{ fullName(s) }}</div>
                <div v-if="a.temat" class="truncate text-sm text-muted">{{ a.temat }}</div>
              </div>
              <span v-if="startOf(a) <= now" class="text-sm font-medium text-success">● trwa</span>
              <UButton v-if="s.link" size="sm" icon="i-lucide-video" label="Dołącz" @click="openLink(s.link)" />
              <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-check" label="Odbyła się" @click="completeAppt(s, a)" />
              <UDropdownMenu :items="menu(s, a)">
                <UButton size="sm" icon="i-lucide-ellipsis" color="neutral" variant="ghost" aria-label="Więcej" />
              </UDropdownMenu>
            </div>
          </div>
          <p v-else class="text-muted">
            <template v-if="nextUp">Na dziś nie ma już lekcji. Następna: <b class="text-default">{{ whenLabel(nextUp.a, now) }}</b> – {{ fullName(nextUp.s) }}.</template>
            <template v-else>Brak zaplanowanych lekcji. Użyj przycisku „Zaplanuj lekcję”.</template>
          </p>
        </UCard>

        <!-- tydzień -->
        <div>
          <div class="mb-3 flex flex-wrap items-center gap-2">
            <UButton icon="i-lucide-chevron-left" color="neutral" variant="outline" aria-label="Poprzedni tydzień" @click="shiftWeek(-7)" />
            <UButton color="neutral" variant="outline" label="Dziś" @click="weekStart = mondayOf(new Date())" />
            <UButton icon="i-lucide-chevron-right" color="neutral" variant="outline" aria-label="Następny tydzień" @click="shiftWeek(7)" />
            <span class="ml-2 text-sm text-muted">{{ weekLabel }} · lekcji: {{ weekCount }} · godzin: {{ +weekHours.toFixed(2) }}</span>
          </div>

          <div class="grid grid-cols-2 gap-2 md:grid-cols-4 min-[1500px]:grid-cols-7">
            <div
              v-for="d in days" :key="d.ds"
              class="group min-h-36 cursor-pointer rounded-lg bg-default p-2 ring ring-default transition hover:ring-primary/50"
              :class="d.ds === todayS ? 'ring-2 ring-primary' : ''"
              @click="openApptModal({ date: d.ds })"
            >
              <div class="mb-2 flex items-center justify-between text-xs font-semibold" :class="d.ds === todayS ? 'text-primary' : 'text-muted'">
                <span>{{ DOW[d.i] }} {{ dm(d.d) }}</span>
                <UIcon name="i-lucide-plus" class="size-4 opacity-0 transition group-hover:opacity-100" />
              </div>
              <div
                v-for="{ s, a } in d.items" :key="a.id"
                class="mb-1.5 cursor-pointer rounded-md p-2 text-sm"
                :class="endOf(a) < now ? 'bg-warning/15 hover:bg-warning/25' : 'bg-primary/10 hover:bg-primary/20'"
                @click.stop="openApptModal({ edit: { s, a } })"
              >
                <div class="font-semibold tabular-nums">{{ a.godzina }}–{{ hm(endOf(a)) }}</div>
                <div class="truncate">{{ fullName(s) }}</div>
                <div v-if="a.temat" class="truncate text-xs text-muted">{{ a.temat }}</div>
                <div class="mt-1.5 flex items-center gap-1" @click.stop>
                  <UButton v-if="s.link" size="xs" label="Dołącz" @click="openLink(s.link)" />
                  <UDropdownMenu :items="menu(s, a)">
                    <UButton size="xs" icon="i-lucide-ellipsis" color="neutral" variant="ghost" aria-label="Więcej" />
                  </UDropdownMenu>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
