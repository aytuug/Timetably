import type { Plan } from '../plan'
import type { Day, Lesson } from '../types'

export type Usage = { id: string; name: string; hours: number; gaps: number; days: number; most: number }

/** How busy rooms, teachers and hours are in the open timetable. */
export function summarize({ input, lessons }: Pick<Plan, 'input' | 'lessons'>) {
  const { days, periods } = input.grid
  const teacherOf = new Map(input.sections.map(s => [s.id, s.teacherId]))
  const usage = (id: string, name: string, own: Lesson[], most: number): Usage => {
    const busy = new Map<Day, Set<number>>()
    for (const l of own) {
      if (!busy.has(l.day)) busy.set(l.day, new Set())
      for (let p = l.period; p < Math.min(l.period + l.duration, periods.length); p++) busy.get(l.day)!.add(p)
    }
    const each = [...busy.values()]
    return {
      id, name, most, days: busy.size,
      hours: each.reduce((sum, set) => sum + set.size, 0),
      gaps: each.reduce((sum, set) => sum + Math.max(...set) - Math.min(...set) + 1 - set.size, 0),
    }
  }
  const busiest = (a: Usage, b: Usage) => b.hours / b.most - a.hours / a.most
  return {
    rooms: input.rooms.map(r => usage(r.id, r.name, lessons.filter(l => l.roomId === r.id), days.length * periods.length)).sort(busiest),
    teachers: input.teachers.map(x => usage(x.id, x.name, lessons.filter(l => teacherOf.get(l.sectionId) === x.id),
      Math.max(1, days.length * periods.length - x.unavailable.filter(s => days.includes(s.day) && s.period < periods.length).length))).sort((a, b) => b.hours - a.hours),
    /** Rooms in use, by period and day. */
    inUse: periods.map((_, p) => days.map(day => new Set(lessons.filter(l => l.day === day && l.period <= p && p < l.period + l.duration).map(l => l.roomId)).size)),
  }
}
