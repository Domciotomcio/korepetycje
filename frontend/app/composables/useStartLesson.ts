// „Rozpocznij lekcję”: tworzy lekcję na dziś, otwiera link do spotkania
// i tablicę w nowym oknie. Tablica dostaje nazwę: „Imię Nazwisko – przedmiot – data”.
export function useStartLesson() {
  // unikalna nazwa tablicy: jeśli taka już istnieje, dopisujemy „(2)”, „(3)”…
  function boardName(student: any, files: any[], day: string): string {
    const subject = String(student.przedmiot || '').trim() || 'lekcja'
    const base = `${fullName(student) || 'Uczeń'} – ${subject} – ${day}`
    const taken = new Set(files.filter(f => isBoardJson(f.name)).map(f => boardBase(f.name).toLowerCase()))
    let name = base, n = 2
    while (taken.has(name.toLowerCase())) name = `${base} (${n++})`
    return name
  }

  async function startLesson(student: any, files: any[]) {
    if (!student) return
    const day = todayStr()
    const name = boardName(student, files, day)

    // okna otwieramy od razu, w geście użytkownika (inaczej przeglądarka może je zablokować)
    if (student.link) openLink(student.link)
    window.open(
      `/tablica-okno.html?student=${encodeURIComponent(student.id)}&suggested=${encodeURIComponent(name)}&sname=${encodeURIComponent(fullName(student))}`,
      '_blank',
    )

    try {
      const lesson = await lessonApi(student, 'POST', null, {
        data: day, czas: 60, kwota: parseRate(student) || 0, temat: '', zadane: '', zaplacone: false, tablice: [name],
      })
      if (!student.lekcje) student.lekcje = []
      student.lekcje.push(lesson)
      notify('Lekcja dodana, tablica: ' + name)
    } catch (e: any) { notify('Błąd: ' + e.message, 'error') }
  }

  return { startLesson, boardName }
}
