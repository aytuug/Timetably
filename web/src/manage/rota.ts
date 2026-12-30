import type { Plan } from '../plan'
import type { Day, PlanInput } from '../types'
import type { Rota, Shift } from './office'

/** How many hours each teacher has on each day. Those without any are not at school. */
export function hoursByDay({ input, lessons }: Pick<Plan, 'input' | 'lessons'>): Map<string, Map<Day, number>> {
  const teacherOf = new Map(input.sections.map(s => [s.id, s.teacherId]))
  const hours = new Map(input.teachers.map(x => [x.id, new Map<Day, number>()]))
  for (const l of lessons) {
    const own = hours.get(teacherOf.get(l.sectionId)!)!
    own.set(l.day, (own.get(l.day) ?? 0) + l.duration)
  }
  return hours
}

/** Another turn for the same person counts more than any number of lessons on the day. */
const TURN = 100

/**
 * Hands out the turns: everybody as equally often as possible, and each on the days with the fewest lessons. Those
 * chosen by hand stay. This is a minimum cost flow from days to teachers, one shortest path for each turn, so there
 * is no better distribution.
 */
export function withShifts(plan: Pick<Plan, 'input' | 'lessons'>, rota: Rota): Rota {
  const hours = hoursByDay(plan)
  const { days } = plan.input.grid
  const kept: Shift[] = []
  for (const s of rota.shifts.filter(s => s.pinned)) {
    const place = rota.places.find(p => p.id === s.placeId)
    const same = kept.filter(k => k.day === s.day)
    if (place && same.filter(k => k.placeId === s.placeId).length < place.people && !same.some(k => k.teacherId === s.teacherId)) kept.push(s)
  }
  const load = new Map(plan.input.teachers.map(x => [x.id, kept.filter(s => s.teacherId === x.id).length]))
  const fixed = new Set(kept.map(s => `${s.day} ${s.teacherId}`))
  const teachers = plan.input.teachers.filter(x => !rota.closedTeacherIds.includes(x.id)).map(x => x.id)
  const possible = (day: Day, id: string) => hours.get(id)!.has(day) && !fixed.has(`${day} ${id}`)
  const chosen = new Map(days.map(day => [day, new Set<string>()]))
  const need = new Map(days.map(day => [day, rota.places.reduce((sum, p) => sum + p.people, 0) - kept.filter(s => s.day === day).length]))

  for (;;) {
    // Cheapest way to get to a teacher, where taking over a day frees its teacher for another one.
    const toDay = new Map(days.map(day => [day, need.get(day)! > 0 ? 0 : Infinity]))
    const toTeacher = new Map<string, { cost: number; day: Day }>()
    const givenUp = new Map<Day, string>()
    for (let changed = true; changed;) {
      changed = false
      for (const day of days) {
        const before = toDay.get(day)!
        if (before === Infinity) continue
        for (const id of teachers) {
          if (!possible(day, id) || chosen.get(day)!.has(id)) continue
          const cost = before + hours.get(id)!.get(day)!
          if (cost >= (toTeacher.get(id)?.cost ?? Infinity)) continue
          toTeacher.set(id, { cost, day })
          for (const other of days) {
            const next = cost - (hours.get(id)!.get(other) ?? 0)
            if (!chosen.get(other)!.has(id) || next >= toDay.get(other)!) continue
            toDay.set(other, next)
            givenUp.set(other, id)
          }
          changed = true
        }
      }
    }
    const total = (id: string) => toTeacher.get(id)!.cost + TURN * (2 * load.get(id)! + 1)
    const [last] = [...toTeacher.keys()].filter(id => load.get(id)! < rota.most).sort((a, b) => total(a) - total(b))
    if (!last) break
    load.set(last, load.get(last)! + 1)
    for (let id = last; ;) {
      const { day } = toTeacher.get(id)!
      chosen.get(day)!.add(id)
      const previous = givenUp.get(day)
      if (previous === undefined || need.get(day)! > 0 && toDay.get(day) === 0) {
        need.set(day, need.get(day)! - 1)
        break
      }
      chosen.get(day)!.delete(previous)
      id = previous
    }
  }

  const shifts = [...kept]
  for (const day of days) {
    const waiting = [...chosen.get(day)!]
    for (const place of rota.places) {
      const missing = place.people - kept.filter(s => s.day === day && s.placeId === place.id).length
      for (const teacherId of waiting.splice(0, missing)) shifts.push({ day, placeId: place.id, teacherId, pinned: false })
    }
  }
  return { ...rota, shifts }
}

/** Turns nobody has. */
export const openShifts = (input: PlanInput, rota: Rota) =>
  input.grid.days.length * rota.places.reduce((sum, p) => sum + p.people, 0) - rota.shifts.length
