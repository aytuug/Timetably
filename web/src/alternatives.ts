import { t } from './language'
import { pinsOf, timetableOf, type Plan } from './plan'
import { DEFAULT_WEIGHTS, weightOf } from './solver/evaluate'
import type { Lesson, PlanInput } from './types'

/** Several timetables for the same data, to choose from. One is open; the plan's `lessons` are always those of that one. */

export const MOST_ALTERNATIVES = 6
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

export const openName = (plan: Plan) => plan.variant ?? LETTERS[0]
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
const others = (plan: Plan) => plan.alternatives ?? []

/** Including the open one. */
export const allAlternatives = (plan: Plan) => [...others(plan), { name: openName(plan), lessons: plan.lessons }].sort(byName)

/** Opens a new timetable and puts the one that was open aside. */
export function withAlternative(plan: Plan, lessons: Lesson[]): Plan {
  const all = allAlternatives(plan)
  const name = LETTERS.find(l => !all.some(a => a.name === l))!
  return { ...plan, lessons, variant: name, alternatives: all }
}

export function openAlternative(plan: Plan, name: string): Plan {
  const chosen = others(plan).find(a => a.name === name)
  if (!chosen) return plan
  return {
    ...plan,
    // Each has lessons of its own that were pinned by hand.
    input: { ...plan.input, pins: pinsOf(chosen.lessons) },
    lessons: chosen.lessons,
    variant: name,
    alternatives: allAlternatives(plan).filter(a => a.name !== name),
  }
}

export const withoutAlternative = (plan: Plan, name: string): Plan => ({ ...plan, alternatives: others(plan).filter(a => a.name !== name) })

/** What a new alternative is to be especially good at. */
export type Emphasis = 'none' | 'teachers' | 'spread' | 'rooms'
export const EMPHASES: Record<Emphasis, string> = {
  none: t('Dengeli (planın kendi ayarları)', 'Balanced (as set in the plan)'),
  teachers: t('Öğretmenlerin boş saati az olsun', 'Few gaps for teachers'),
  spread: t('Aynı ders aynı güne iki kez gelmesin', 'No lesson twice on one day'),
  rooms: t('Dersler tercih edilen mekânda olsun', 'Lessons in their preferred rooms'),
}
const STRESSED: Record<Emphasis, string | undefined> = { none: undefined, teachers: 'Teacher gaps', spread: 'Same section same day', rooms: 'Preferred room' }

/** The same data with one preference counting five times as much. */
export function stressing(input: PlanInput, emphasis: Emphasis): PlanInput {
  const rule = STRESSED[emphasis]
  if (!rule) return input
  const { hard, soft } = weightOf(input, rule)
  return { ...input, weights: { ...input.weights, [rule]: { hard, soft: 5 * (soft || DEFAULT_WEIGHTS[rule].soft) } } }
}

export type Summary = {
  name: string
  valid: boolean
  /** Rows of the comparison: fewer is better in all of them. */
  counts: { broken: number; studentGaps: number; teacherGaps: number; teacherDays: number; sameDay: number; otherRoom: number }
  /** Lessons at another time than in the open timetable. */
  different: number
}

/** The same measure for all, whatever the weights of the plan are. */
export function compare(plan: Plan): Summary[] {
  const once = Object.fromEntries(['Student gaps', 'Teacher gaps', 'Same section same day', 'Preferred room'].map(rule => [rule, { hard: 0, soft: 1 }]))
  const neutral = { ...plan.input, weights: { ...plan.input.weights, ...once } }
  const teacherOf = new Map(plan.input.sections.map(s => [s.id, s.teacherId]))
  const here = new Map(plan.lessons.map(l => [l.id, `${l.day} ${l.period}`]))
  return allAlternatives(plan).flatMap(({ name, lessons }) => {
    const [own, counted] = [timetableOf({ input: plan.input, lessons }), timetableOf({ input: neutral, lessons })]
    if (!own || !counted) return []
    const times = (rule: string) => counted.costs.find(c => c.rule === rule)?.soft ?? 0
    const students = own.groups.reduce((sum, g) => sum + g.size, 0)
    const teachers = new Set(lessons.map(l => teacherOf.get(l.sectionId))).size
    return [{
      name,
      valid: own.valid,
      counts: {
        broken: own.costs.reduce((sum, c) => sum + c.hard, 0) + own.missing,
        studentGaps: times('Student gaps') / Math.max(1, students),
        teacherGaps: times('Teacher gaps'),
        teacherDays: new Set(lessons.map(l => `${teacherOf.get(l.sectionId)} ${l.day}`)).size / Math.max(1, teachers),
        sameDay: times('Same section same day'),
        otherRoom: times('Preferred room'),
      },
      different: lessons.filter(l => here.get(l.id) !== `${l.day} ${l.period}`).length,
    }]
  })
}
