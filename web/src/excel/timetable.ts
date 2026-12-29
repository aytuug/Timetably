import { DAYS } from '../labels'
import { time } from '../logic'
import type { Lesson, PlanInput, Timetable } from '../types'
import { writeWorkbook, type Cell, type Sheet } from './workbook'

/**
 * One filterable list of all lessons, then a printable week, one per page, for every student group, teacher and room.
 */
export function timetableWorkbook(input: PlanInput, timetable: Timetable) {
  const sections = new Map(input.sections.map(s => [s.id, s]))
  const teachers = new Map(input.teachers.map(t => [t.id, t.name]))
  const rooms = new Map(input.rooms.map(r => [r.id, r.name]))
  const groups = new Map(timetable.groups.map(g => [g.id, g.name]))
  const name = (l: Lesson) => sections.get(l.sectionId)!.name
  const teacherId = (l: Lesson) => sections.get(l.sectionId)!.teacherId
  const teacher = (l: Lesson) => teachers.get(teacherId(l))!
  const room = (l: Lesson) => rooms.get(l.roomId)!
  const groupNames = (l: Lesson) => l.groupIds.map(id => groups.get(id)).join(', ')

  const { grid } = input
  const cell = (value: string | number): Cell => ({ value, style: 'cell' })
  const header = (value: string): Cell => ({ value, style: 'header' })

  function list(): Sheet {
    const rows: Cell[][] = []
    if (!timetable.valid || timetable.missing) {
      rows.push([{
        value: timetable.missing
          ? `DİKKAT: ${timetable.missing} dersin yeri henüz belli değil.`
          : 'DİKKAT: Bu program zorunlu kuralların hepsine uymuyor.',
        style: 'title',
      }])
    }
    const headerRow = rows.length
    rows.push(['Gün', 'Başlangıç', 'Bitiş', 'Ders', 'Öğretmen', 'Mekân', 'Gruplar', 'Öğrenci'].map(header))
    const order = (l: Lesson) => grid.days.indexOf(l.day) * 100 + l.period
    for (const l of [...timetable.lessons].sort((a, b) => order(a) - order(b) || name(a).localeCompare(name(b), 'tr'))) {
      const last = Math.min(l.period + l.duration, grid.periods.length) - 1
      rows.push([DAYS[l.day], time(grid.periods[l.period].start), time(grid.periods[last].end), name(l), teacher(l), room(l),
        groupNames(l), l.studentCount].map(cell))
    }
    return { name: 'Program', widths: [12, 11, 11, 32, 28, 24, 40, 10], rows, headerRow, filter: true, landscape: true }
  }

  /** One week per owner, each saying the two things its owner does not know. */
  function weeks(sheetName: string, owners: Map<string, string>, ownersOf: (l: Lesson) => string[],
    details: ((l: Lesson) => string)[]): Sheet {
    const rows: Cell[][] = []
    const merges: Sheet['merges'] = []
    const heights = new Map<number, number>()
    const pageBreaks: number[] = []
    for (const [id, ownerName] of owners) {
      const lessons = timetable.lessons.filter(l => ownersOf(l).includes(id))
      if (!lessons.length) continue
      if (rows.length) pageBreaks.push(rows.length - 1)
      rows.push([{ value: ownerName, style: 'title' }], ['Saat', ...grid.days.map(d => DAYS[d])].map(header))
      const first = rows.length
      for (const period of grid.periods) {
        heights.set(rows.length, 48)
        rows.push([header(`${time(period.start)}-${time(period.end)}`), ...grid.days.map(() => cell(''))])
      }
      grid.days.forEach((day, d) => {
        const at = (period: number) =>
          lessons.filter(l => l.day === day && l.period <= period && period < l.period + l.duration)
        const same = (a: Lesson[], b: Lesson[]) => a.length === b.length && a.every((l, i) => l === b[i])
        for (let from = 0, to; from < grid.periods.length; from = to) {
          const here = at(from)
          to = from + 1
          while (here.length && to < grid.periods.length && same(at(to), here)) to++
          // Where lessons clash, the cell shows all of them.
          rows[first + from][d + 1] = cell(
            here.map(l => [name(l), ...details.map(detail => detail(l))].join('\n')).join('\n---\n'))
          if (to - from > 1) merges.push([first + from, d + 1, first + to - 1, d + 1])
        }
      })
      rows.push([])
    }
    return { name: sheetName, widths: [14, ...grid.days.map(() => 26)], rows, merges, heights, pageBreaks, landscape: true }
  }

  return writeWorkbook([
    list(),
    weeks('Gruplar', groups, l => l.groupIds, [teacher, room]),
    weeks('Öğretmenler', teachers, l => [teacherId(l)], [groupNames, room]),
    weeks('Mekânlar', rooms, l => [l.roomId], [teacher, groupNames]),
  ])
}
