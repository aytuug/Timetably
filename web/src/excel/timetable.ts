import { count, language, t } from '../language'
import { DAYS } from '../labels'
import { stretchesOf, time } from '../logic'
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
          ? t(`DİKKAT: ${timetable.missing} dersin yeri henüz belli değil.`, `CAUTION: ${count(timetable.missing, 'lesson')} without a place yet.`)
          : t('DİKKAT: Bu program zorunlu kuralların hepsine uymuyor.', 'CAUTION: This timetable does not follow all mandatory rules.'),
        style: 'title',
      }])
    }
    const headerRow = rows.length
    rows.push([t('Gün', 'Day'), t('Başlangıç', 'Start'), t('Bitiş', 'End'), t('Ders', 'Lesson'), t('Öğretmen', 'Teacher'), t('Mekân', 'Room'), t('Gruplar', 'Groups'), t('Öğrenci', 'Students')].map(header))
    const order = (l: Lesson) => grid.days.indexOf(l.day) * 100 + l.period
    for (const l of [...timetable.lessons].sort((a, b) => order(a) - order(b) || name(a).localeCompare(name(b), language))) {
      const last = Math.min(l.period + l.duration, grid.periods.length) - 1
      rows.push([DAYS[l.day], time(grid.periods[l.period].start), time(grid.periods[last].end), name(l), teacher(l), room(l),
        groupNames(l), l.studentCount].map(cell))
    }
    return { name: t('Program', 'Timetable'), widths: [12, 11, 11, 32, 28, 24, 40, 10], rows, headerRow, filter: true, landscape: true }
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
      rows.push([{ value: ownerName, style: 'title' }], [t('Saat', 'Time'), ...grid.days.map(d => DAYS[d])].map(header))
      const first = rows.length
      for (const period of grid.periods) {
        heights.set(rows.length, 48)
        rows.push([header(`${time(period.start)}-${time(period.end)}`), ...grid.days.map(() => cell(''))])
      }
      grid.days.forEach((day, d) => {
        for (const { from, to, lessons: here } of stretchesOf(lessons, day, grid.periods.length)) {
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
    weeks(t('Gruplar', 'Groups'), groups, l => l.groupIds, [teacher, room]),
    weeks(t('Öğretmenler', 'Teachers'), teachers, l => [teacherId(l)], [groupNames, room]),
    weeks(t('Mekânlar', 'Rooms'), rooms, l => [l.roomId], [teacher, groupNames]),
  ])
}
