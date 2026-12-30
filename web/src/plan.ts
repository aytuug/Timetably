import type { ExamPlan } from './exams/exams'
import { evaluate } from './solver/evaluate'
import { lessonsOf } from './solver/lessons'
import type { Office } from './manage/office'
import type { Lesson, Pin, PlanInput, Timetable } from './types'

export type Alternative = { name: string; lessons: Lesson[] }
export type Plan = {
  id: string
  input: PlanInput
  /** The timetable; empty until there is one. */
  lessons: Lesson[]
  /** Other timetables for the same data, put aside while the one in `lessons` is open. */
  alternatives?: Alternative[]
  /** The name of the open one, if there are or were others. */
  variant?: string
  /** The exam timetable, once one has been begun. */
  exams?: ExamPlan
  /** Absences and supervision, once there are any. */
  office?: Office
  updatedAt: number
}

/**
 * Carries a timetable over to a changed input: each lesson keeps its place as long as that place still exists. New
 * lessons, and those whose room or period is gone, are left out until the next run finds them a place.
 */
export function carryOver(input: PlanInput, lessons: Lesson[]): Lesson[] {
  const old = new Map(lessons.map(l => [l.id, l]))
  const pins = new Map(input.pins.map(p => [p.lessonId, p]))
  const rooms = new Set(input.rooms.map(r => r.id))
  return lessonsOf(input).lessons.flatMap(lesson => {
    const place = pins.get(lesson.id) ?? old.get(lesson.id)
    if (!place || !rooms.has(place.roomId) || !input.grid.days.includes(place.day) || place.period >= input.grid.periods.length) {
      return []
    }
    return [{ ...lesson, day: place.day, period: place.period, roomId: place.roomId, pinned: pins.has(lesson.id) }]
  })
}

export const pinsOf = (lessons: Lesson[]): Pin[] =>
  lessons.filter(l => l.pinned).map(({ id, day, period, roomId }) => ({ lessonId: id, day, period, roomId }))

/** The same for the timetables put aside, each with its own pins. */
export const carryOverAll = (input: PlanInput, alternatives: Alternative[]): Alternative[] =>
  alternatives.map(a => ({ ...a, lessons: carryOver({ ...input, pins: pinsOf(a.lessons) }, a.lessons) })).filter(a => a.lessons.length)

/** Puts one lesson somewhere by hand. Pinned, it also stays there when the timetable is improved. */
export function withMove(plan: Plan, place: Pin, pinned: boolean): Plan {
  const pins = plan.input.pins.filter(p => p.lessonId !== place.lessonId)
  const { day, period, roomId } = place
  return {
    ...plan,
    input: { ...plan.input, pins: pinned ? [...pins, place] : pins },
    lessons: plan.lessons.map(l => (l.id === place.lessonId ? { ...l, day, period, roomId, pinned } : l)),
  }
}

export const timetableOf = (plan: Pick<Plan, 'input' | 'lessons'>): Timetable | undefined =>
  plan.lessons.length ? evaluate(plan.input, lessonsOf(plan.input), plan.lessons) : undefined
