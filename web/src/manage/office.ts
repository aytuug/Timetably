import { dateOf, WEEK } from '../exams/exams'
import { newId } from '../logic'
import { t } from '../language'
import type { Plan } from '../plan'
import type { Day, Lesson, PlanInput } from '../types'

/** The daily business of a school once its timetable is in use: lessons without a teacher, and supervision in breaks. */

export type Absence = { date: string; teacherId: string; /** Which hours; null means the whole day. */ periods: number[] | null }
/** Someone stands in for one hour of a lesson. */
export type Cover = { date: string; lessonId: string; period: number; teacherId: string }
export type Place = { id: string; name: string; /** How many supervise it at once. */ people: number }
export type Shift = { day: Day; placeId: string; teacherId: string; /** Chosen by hand. */ pinned: boolean }
/** The same every week. */
export type Rota = { places: Place[]; closedTeacherIds: string[]; /** Most days a week for a teacher. */ most: number; shifts: Shift[] }
export type Office = { absences: Absence[]; covers: Cover[]; rota: Rota }

export const MOST_COVERS_A_DAY = 2

export const newOffice = (): Office => ({
  absences: [],
  covers: [],
  rota: { places: [t('Bahçe', 'Playground'), t('Koridor', 'Corridor')].map(name => ({ id: newId(), name, people: 1 })), closedTeacherIds: [], most: 1, shifts: [] },
})

type Running = Pick<Plan, 'input' | 'lessons'> & { office: Office }

export const dayOf = (date: string): Day => WEEK[dateOf(date).getUTCDay()]
const teachersBySection = (input: PlanInput) => new Map(input.sections.map(s => [s.id, s.teacherId]))
const during = (l: Lesson, period: number) => l.period <= period && period < l.period + l.duration
const isAbsent = (office: Office, date: string, teacherId: string, period: number) =>
  office.absences.some(a => a.date === date && a.teacherId === teacherId && (!a.periods || a.periods.includes(period)))

/** One hour of a lesson whose teacher is away. */
export type Gap = { lesson: Lesson; period: number; absentId: string; coverId?: string }

export function gapsOn({ input, lessons, office }: Running, date: string): Gap[] {
  const teacherOf = teachersBySection(input)
  const gaps: Gap[] = []
  for (const lesson of lessons.filter(l => l.day === dayOf(date))) {
    const absentId = teacherOf.get(lesson.sectionId)!
    for (let period = lesson.period; period < Math.min(lesson.period + lesson.duration, input.grid.periods.length); period++) {
      if (!isAbsent(office, date, absentId, period)) continue
      const cover = office.covers.find(c => c.date === date && c.lessonId === lesson.id && c.period === period)
      gaps.push({ lesson, period, absentId, ...(cover && { coverId: cover.teacherId }) })
    }
  }
  return gaps.sort((a, b) => a.period - b.period || (a.lesson.id < b.lesson.id ? -1 : 1))
}

export type Helper = {
  id: string
  name: string
  /** On supervision that day, at school for lessons, or not there at all. */
  presence: 'duty' | 'here' | 'away'
  /** Hours covered that day and altogether. */
  today: number
  total: number
}

/** Who has nothing else to do in that hour, the best choice first. */
export function helpersFor({ input, lessons, office }: Running, date: string, period: number): Helper[] {
  const day = dayOf(date)
  const teacherOf = teachersBySection(input)
  const today = lessons.filter(l => l.day === day)
  const busy = new Set(today.filter(l => during(l, period)).map(l => teacherOf.get(l.sectionId)))
  const here = new Set(today.map(l => teacherOf.get(l.sectionId)))
  const onDuty = new Set(office.rota.shifts.filter(s => s.day === day).map(s => s.teacherId))
  const order = { duty: 0, here: 1, away: 2 }
  return input.teachers
    .filter(x => !busy.has(x.id) && !x.unavailable.some(s => s.day === day && s.period === period) && !isAbsent(office, date, x.id, period))
    .map((x): Helper => {
      const own = office.covers.filter(c => c.teacherId === x.id)
      return { id: x.id, name: x.name, presence: onDuty.has(x.id) ? 'duty' : here.has(x.id) ? 'here' : 'away', today: own.filter(c => c.date === date).length, total: own.length }
    })
    .sort((a, b) => +(a.today >= MOST_COVERS_A_DAY) - +(b.today >= MOST_COVERS_A_DAY) || order[a.presence] - order[b.presence] || a.total - b.total || a.today - b.today)
}

export const withCover = (office: Office, date: string, { lesson, period }: Gap, teacherId?: string): Office => ({
  ...office,
  covers: [...office.covers.filter(c => !(c.date === date && c.lessonId === lesson.id && c.period === period)), ...(teacherId ? [{ date, lessonId: lesson.id, period, teacherId }] : [])],
})

/** Finds someone for every hour that has nobody yet, but calls in no one who is not at school anyway. */
export function withCovers(running: Running, date: string): Office {
  let { office } = running
  for (const gap of gapsOn(running, date).filter(g => !g.coverId)) {
    const taken = new Set(office.covers.filter(c => c.date === date && c.period === gap.period).map(c => c.teacherId))
    const helper = helpersFor({ ...running, office }, date, gap.period).find(h => h.presence !== 'away' && !taken.has(h.id))
    if (helper) office = withCover(office, date, gap, helper.id)
  }
  return office
}

/** Changes who is away on a day, and forgets covers that are no longer needed or possible. */
export function withAbsences(running: Running, date: string, absences: Absence[]): Office {
  const office = { ...running.office, absences: [...running.office.absences.filter(a => a.date !== date), ...absences] }
  const needed = new Set(gapsOn({ ...running, office }, date).map(g => `${g.lesson.id} ${g.period}`))
  return {
    ...office,
    covers: office.covers.filter(c => c.date !== date || (needed.has(`${c.lessonId} ${c.period}`) && !isAbsent(office, date, c.teacherId, c.period))),
  }
}

/** Drops what refers to teachers, days or places that no longer exist. */
export function tidyOffice(input: PlanInput, office: Office): Office {
  const teachers = new Set(input.teachers.map(x => x.id))
  const { rota } = office
  const places = new Set(rota.places.map(p => p.id))
  return {
    absences: office.absences.filter(a => teachers.has(a.teacherId)),
    covers: office.covers.filter(c => teachers.has(c.teacherId)),
    rota: {
      ...rota,
      closedTeacherIds: rota.closedTeacherIds.filter(id => teachers.has(id)),
      shifts: rota.shifts.filter(s => teachers.has(s.teacherId) && places.has(s.placeId) && input.grid.days.includes(s.day)),
    },
  }
}
