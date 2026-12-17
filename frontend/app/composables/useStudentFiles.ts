// Lista plików wybranego ucznia + wysyłanie (przeciągnięcie, wybór, wklejony zrzut ekranu).
export function useStudentFiles(id: Ref<string>) {
  const files = ref<any[]>([])

  async function reload() {
    if (!id.value) return
    files.value = await api<any[]>(`/students/${id.value}/files`)
  }
  watch(id, () => { files.value = []; reload().catch(() => {}) }, { immediate: true })

  async function upload(list: File[]) {
    if (!id.value || !list.length) return
    let ok = 0
    for (const f of list) {
      try {
        let name = f.name
        if (!name || /^image\.(png|jpe?g)$/i.test(name)) {
          const d = new Date()
          name = `zrzut-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.png`
        }
        await api(`/students/${id.value}/files?name=${encodeURIComponent(name)}`, {
          method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f,
        })
        ok++
      } catch (e: any) { notify('Błąd: ' + e.message, 'error') }
    }
    if (ok) {
      notify(ok === 1 ? 'Plik zapisany' : `Zapisano pliki: ${ok}`)
      await reload()
      loadStudents()
    }
  }

  return { files, reload, upload }
}
