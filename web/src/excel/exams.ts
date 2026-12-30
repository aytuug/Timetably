import { checkExams, dateText, examProblem, type ExamPlace, type ExamPlan } from '../exams/exams'
import { count, t } from '../language'
import { time } from '../logic'
import type { PlanInput } from '../types'
import { writeWorkbook, type Cell, type Sheet } from './workbook'

/** One filterable list of all exams, then a list for every group and every room, each on a page of its own. */
export function examWorkbook(input: PlanInput, plan: ExamPlan) {
  const report = checkExams(input, plan)
  const { sittings, groups } = examProblem(input, plan)
  const byId = new Map(sittings.map(s => [s.id, s]))
  const roomNames = new Map(input.rooms.map(r => [r.id, r.name]))
  const teachers = new Map(input.teachers.map(x => [x.id, x.name]))
  const sections = new Map(input.sections.map(s => [s.id, s]))
  const header = (value: string): Cell => ({ value, style: 'header' })
  const cell = (value: string | number): Cell => ({ value, style: 'cell' })
  const places = [...plan.places].sort((a, b) => a.date.localeCompare(b.date) || a.session - b.session)
  const when = (p: ExamPlace) => [dateText(p.date), time(plan.sessions[p.session].start), time(plan.sessions[p.session].end)]
  const rooms = (p: ExamPlace) => p.roomIds.map(id => roomNames.get(id)).join(', ')
  const WHEN = [t('Tarih', 'Date'), t('Başlangıç', 'Start'), t('Bitiş', 'End')]
  const [EXAM, ROOMS, STUDENTS] = [t('Sınav', 'Exam'), t('Salonlar', 'Rooms'), t('Öğrenci', 'Students')]

  const caution: Cell[][] = report.valid ? [] : [[{
    value: report.missing
      ? t(`DİKKAT: ${report.missing} sınavın yeri henüz belli değil.`, `CAUTION: ${count(report.missing, 'exam')} without a place yet.`)
      : t('DİKKAT: Bu program kuralların hepsine uymuyor.', 'CAUTION: This timetable does not follow all rules.'),
    style: 'title',
  }]]
  const list: Sheet = {
    name: t('Sınavlar', 'Exams'),
    widths: [26, 11, 11, 36, 10, 44, 44],
    rows: [
      ...caution,
      [...WHEN, EXAM, STUDENTS, ROOMS, t('Öğretmenler', 'Teachers')].map(header),
      ...places.map(p => {
        const exam = byId.get(p.examId)!
        const names = new Set(exam.sectionIds.map(id => teachers.get(sections.get(id)!.teacherId)))
        return [...when(p), exam.name, exam.students, rooms(p), [...names].join(', ')].map(cell)
      }),
    ],
    headerRow: caution.length,
    filter: true,
    landscape: true,
  }

  function pages(name: string, owners: [string, string][], own: (id: string, p: ExamPlace) => boolean, last: string, lastOf: (p: ExamPlace) => string | number): Sheet {
    const rows: Cell[][] = []
    const pageBreaks: number[] = []
    for (const [id, ownerName] of owners) {
      const theirs = places.filter(p => own(id, p))
      if (!theirs.length) continue
      if (rows.length) pageBreaks.push(rows.length - 1)
      rows.push([{ value: ownerName, style: 'title' }], [...WHEN, EXAM, last].map(header),
        ...theirs.map(p => [...when(p), byId.get(p.examId)!.name, lastOf(p)].map(cell)), [])
    }
    return { name, widths: [26, 11, 11, 40, 44], rows, pageBreaks, landscape: true }
  }
  return writeWorkbook([
    list,
    pages(t('Gruplar', 'Groups'), groups.map(g => [g.id, g.name]), (id, p) => byId.get(p.examId)!.groupIds.includes(id), ROOMS, rooms),
    pages(t('Salonlar', 'Rooms'), [...roomNames], (id, p) => p.roomIds.includes(id), STUDENTS, p => byId.get(p.examId)!.students),
  ])
}
