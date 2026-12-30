import { DAYS } from '../days'
import { count as counted, t } from '../language'
import type { Day, Lesson, PlanInput, Teacher, Timetable, Violation, Weight } from '../types'
import type { Problem } from './lessons'

/** What one breach of each rule costs unless the plan says otherwise. */
export const DEFAULT_WEIGHTS: Record<string, Weight> = {
  'Block fits day': { hard: 1, soft: 0 },
  'Room conflict': { hard: 1, soft: 0 },
  'Teacher conflict': { hard: 1, soft: 0 },
  'Student group conflict': { hard: 1, soft: 0 },
  'Teacher unavailable': { hard: 1, soft: 0 },
  'Section unavailable': { hard: 1, soft: 0 },
  'Teacher daily hours': { hard: 1, soft: 0 },
  'Group daily hours': { hard: 1, soft: 0 },
  'Teacher free days': { hard: 1, soft: 0 },
  'Room capacity': { hard: 1, soft: 0 },
  'Room type': { hard: 1, soft: 0 },
  'Student gaps': { hard: 0, soft: 1 },
  'Teacher gaps': { hard: 0, soft: 10 },
  'Same section same day': { hard: 0, soft: 50 },
  'Preferred room': { hard: 0, soft: 20 },
}

export const weightOf = (input: PlanInput, rule: string): Weight => input.weights[rule] ?? DEFAULT_WEIGHTS[rule]

export const fitsDay = (input: PlanInput, period: number, duration: number) =>
  period + duration <= input.grid.periods.length &&
  !input.grid.breakAfter.some(p => p >= period && p < period + duration - 1)

export const teacherLimit = (input: PlanInput, teacher: Teacher) => teacher.maxHours ?? input.limits?.teacherHours ?? Infinity
export const groupLimit = (input: PlanInput) => input.limits?.groupHours ?? Infinity

/**
 * Checks a timetable against every rule, with plain loops and nothing shared with the solver's own bookkeeping, so
 * that a mistake there cannot vouch for itself.
 */
export function evaluate(input: PlanInput, problem: Problem, lessons: Lesson[]): Timetable {
  const breaches = new Map<string, number>()
  const violations: Violation[] = []
  const count = (rule: string, times = 1) => breaches.set(rule, (breaches.get(rule) ?? 0) + times)
  const violate = (rule: string, ...lessonIds: string[]) => {
    count(rule)
    violations.push({ rule, lessonIds })
  }
  /** Someone's days. These rules may be mere preferences, which are counted but not reported one by one. */
  const exceed = (rule: string, times: number, own: Lesson[], detail: string) => {
    if (times <= 0) return
    count(rule, times)
    if (weightOf(input, rule).hard) violations.push({ rule, lessonIds: own.map(l => l.id), detail })
  }
  const checkDays = (rule: string, name: string, own: Lesson[], limit: number) => {
    for (const [day, periods] of busyPeriods(own)) {
      exceed(rule, periods.size - limit, own.filter(l => l.day === day), t(`${name}, ${DAYS[day]}: ${periods.size} saat, sınır ${limit}`, `${name}, ${DAYS[day]}: ${counted(periods.size, 'hour')}, limit ${limit}`))
    }
  }
  const sections = new Map(input.sections.map(s => [s.id, s]))
  const teachers = new Map(input.teachers.map(t => [t.id, t]))
  const rooms = new Map(input.rooms.map(r => [r.id, r]))
  const teacherOf = (l: Lesson) => sections.get(l.sectionId)!.teacherId

  lessons.forEach((a, i) => {
    const section = sections.get(a.sectionId)!
    const room = rooms.get(a.roomId)!
    if (!fitsDay(input, a.period, a.duration)) violate('Block fits day', a.id)
    for (const slot of teachers.get(section.teacherId)!.unavailable) {
      if (slot.day === a.day && slot.period >= a.period && slot.period < a.period + a.duration) {
        violate('Teacher unavailable', a.id)
      }
    }
    for (const slot of section.unavailable ?? []) {
      if (slot.day === a.day && slot.period >= a.period && slot.period < a.period + a.duration) violate('Section unavailable', a.id)
    }
    if (a.studentCount > room.capacity) violate('Room capacity', a.id)
    if (room.type !== section.roomType) violate('Room type', a.id)
    if (section.preferredRoomId && section.preferredRoomId !== a.roomId) count('Preferred room')

    for (const b of lessons.slice(i + 1)) {
      if (a.day !== b.day) continue
      if (a.sectionId === b.sectionId) count('Same section same day')
      if (a.period >= b.period + b.duration || b.period >= a.period + a.duration) continue
      if (a.roomId === b.roomId) violate('Room conflict', a.id, b.id)
      if (teacherOf(a) === teacherOf(b)) violate('Teacher conflict', a.id, b.id)
      if (a.groupIds.some(id => b.groupIds.includes(id))) violate('Student group conflict', a.id, b.id)
    }
  })
  for (const teacher of input.teachers) {
    const own = lessons.filter(l => teacherOf(l) === teacher.id)
    count('Teacher gaps', idlePeriods(own))
    checkDays('Teacher daily hours', teacher.name, own, teacherLimit(input, teacher))
    const days = busyPeriods(own).size
    const most = input.grid.days.length - (teacher.freeDays ?? 0)
    exceed('Teacher free days', days - most, own, t(`${teacher.name}: ${days} gün geliyor, en çok ${Math.max(0, most)} olmalı`, `${teacher.name}: comes on ${counted(days, 'day')}, at most ${Math.max(0, most)} allowed`))
  }
  for (const group of problem.groups) {
    const own = lessons.filter(l => l.groupIds.includes(group.id))
    count('Student gaps', group.size * idlePeriods(own))
    checkDays('Group daily hours', group.name, own, groupLimit(input))
  }

  const costs = Object.keys(DEFAULT_WEIGHTS)
    .map(rule => {
      const times = breaches.get(rule) ?? 0
      const weight = weightOf(input, rule)
      return { rule, hard: times * weight.hard, soft: times * weight.soft }
    })
    .filter(cost => cost.hard > 0 || cost.soft > 0)
  const missing = problem.lessons.length - lessons.length
  return { valid: !missing && costs.every(c => c.hard === 0), costs, violations, groups: problem.groups, lessons, missing }
}

function busyPeriods(lessons: Lesson[]): Map<Day, Set<number>> {
  const busy = new Map<Day, Set<number>>()
  for (const l of lessons) {
    if (!busy.has(l.day)) busy.set(l.day, new Set())
    for (let p = l.period; p < l.period + l.duration; p++) busy.get(l.day)!.add(p)
  }
  return busy
}

/** Free periods between the first and last lesson of each day. */
function idlePeriods(lessons: Lesson[]): number {
  let idle = 0
  for (const periods of busyPeriods(lessons).values()) idle += Math.max(...periods) - Math.min(...periods) + 1 - periods.size
  return idle
}
