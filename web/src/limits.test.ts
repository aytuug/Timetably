// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import { readBackup, writeBackup } from './backup'
import { diagnose } from './diagnose'
import { dataWorkbook, readDataWorkbook } from './excel/data'
import { brokenRules, EMPTY_PLAN, mergeImported, stretchesOf } from './logic'
import { timetableOf } from './plan'
import highSchool from './samples/high-school.json'
import university from './samples/university.json'
import { evaluate } from './solver/evaluate'
import { lessonsOf } from './solver/lessons'
import { HARD, Placements } from './solver/placements'
import { randomNumbers, solve } from './solver/solve'
import type { Lesson, PlanInput } from './types'

/** Lesson times, daily limits and free days. */
const withRules = (input: PlanInput, hours: number, freeDays: number): PlanInput => ({
  ...input,
  limits: { teacherHours: hours, groupHours: hours + 1 },
  teachers: input.teachers.map((t, i) => (i % 3 ? t : { ...t, maxHours: hours - 1, freeDays })),
  sections: input.sections.map((s, i) => (i % 4 ? s : { ...s, unavailable: input.grid.periods.map((_, period) => ({ day: 'MONDAY' as const, period })) })),
})
const samples: [string, PlanInput][] = [['high school', highSchool as PlanInput], ['university', university as PlanInput]]

describe.each(samples)('%s', (_, sample) => {
  test('the solver and the check agree on every move, whether the rules are mandatory or not', () => {
    const strict = withRules(sample, 3, 2)
    const soft = { hard: 0, soft: 7 }
    for (const input of [strict, { ...strict, weights: { 'Teacher daily hours': soft, 'Group daily hours': soft, 'Teacher free days': soft } }]) {
      const problem = lessonsOf(input)
      const placements = new Placements(input, problem)
      const random = randomNumbers(5)
      const genes = placements.randomGenes(random)
      let cost = placements.cost(genes)
      for (let round = 0; round < 1500; round++) {
        const i = Math.floor(random() * placements.count)
        cost += placements.move(genes, i, placements.randomStart(i, random), placements.randomRoom(i, random))
        expect(cost).toBe(placements.cost(genes))
        if (round % 100 === 0) {
          const { costs } = evaluate(input, problem, placements.lessonsFrom(genes))
          expect(costs.reduce((sum, c) => sum + c.hard * HARD + c.soft, 0)).toBe(cost)
        }
      }
    }
  })

  test('limits that a timetable keeps are never called impossible', { timeout: 20_000 }, () => {
    const problem = lessonsOf(sample)
    let lessons = solve(sample, problem, { milliseconds: 3000 }).lessons
    for (let seed = 1; !evaluate(sample, problem, lessons).valid; seed++) lessons = solve(sample, problem, { milliseconds: 3000, seed }).lessons
    const hoursOf = (own: Lesson[]) => sample.grid.days.map(day => new Set(own.filter(l => l.day === day)
      .flatMap(l => Array.from({ length: l.duration }, (_, k) => l.period + k))).size)
    const ofTeacher = (id: string) => hoursOf(lessons.filter(l => sample.sections.find(s => s.id === l.sectionId)!.teacherId === id))
    const input: PlanInput = {
      ...sample,
      limits: { groupHours: Math.max(...problem.groups.flatMap(g => hoursOf(lessons.filter(l => l.groupIds.includes(g.id))))) },
      teachers: sample.teachers.map(t => ({ ...t, maxHours: Math.max(1, ...ofTeacher(t.id)), freeDays: ofTeacher(t.id).filter(h => !h).length })),
      sections: sample.sections.map(s => ({
        ...s,
        unavailable: sample.grid.days.flatMap(day => sample.grid.periods.map((_, period) => ({ day, period }))).filter(x =>
          !lessons.some(l => l.sectionId === s.id && l.day === x.day && l.period <= x.period && x.period < l.period + l.duration)),
      })),
    }
    expect(evaluate(input, problem, lessons)).toMatchObject({ valid: true, violations: [] })
    expect(diagnose(input).obstacles).toEqual([])
  })
})

test('the solver keeps the new rules', { timeout: 20_000 }, () => {
  const input = withRules(university as PlanInput, 6, 1)
  const problem = lessonsOf(input)
  expect(evaluate(input, problem, solve(input, problem, { milliseconds: 6000 }).lessons)).toMatchObject({ valid: true, violations: [] })
})

const section = { id: 'A', name: 'A', teacherId: 'T', meetings: [2, 2], roomType: 'CLASSROOM' as const, preferredRoomId: null, groupIds: ['G'] }
const small: PlanInput = {
  ...EMPTY_PLAN,
  rooms: [{ id: 'R', name: 'R', capacity: 30, type: 'CLASSROOM' }],
  teachers: [{ id: 'T', name: 'Ayşe', unavailable: [] }],
  groups: [{ id: 'G', name: '9-A', size: 20 }],
  sections: [section],
}
const placed = (input: PlanInput, ...at: [day: Lesson['day'], period: number][]) =>
  lessonsOf(input).lessons.map((l, i) => ({ ...l, day: at[i][0], period: at[i][1], roomId: 'R', pinned: false }))

test('says who breaks a limit, and warns before a move does', () => {
  const input: PlanInput = {
    ...small, limits: { groupHours: 3 }, teachers: [{ ...small.teachers[0], freeDays: 4 }],
    sections: [{ ...section, unavailable: [{ day: 'TUESDAY', period: 1 }] }],
  }
  const together = placed(input, ['MONDAY', 0], ['MONDAY', 2])
  expect(evaluate(input, lessonsOf(input), together).violations).toMatchObject([{ rule: 'Group daily hours', detail: '9-A, Pazartesi: 4 saat, sınır 3' }])
  const apart = placed(input, ['MONDAY', 0], ['TUESDAY', 0])
  expect(evaluate(input, lessonsOf(input), apart).violations.map(v => [v.rule, v.detail])).toEqual([
    ['Section unavailable', undefined], ['Teacher free days', 'Ayşe: 2 gün geliyor, en çok 1 olmalı'],
  ])
  const timetable = timetableOf({ input, lessons: together } as Parameters<typeof timetableOf>[0])!
  expect(brokenRules(input, timetable, together[1], 'TUESDAY', 0, 'R')).toEqual(['Section unavailable', 'Teacher free days'])
  expect(brokenRules(input, timetable, together[1], 'MONDAY', 4, 'R')).toEqual(['Group daily hours'])
})

test('explains limits that cannot be kept', () => {
  const problems = (input: PlanInput) => diagnose(input).obstacles.map(o => o.problem)
  expect(problems({ ...small, limits: { teacherHours: 1 } })[0]).toBe('Ayşe için günde en çok 1 saat ders olabilir, ama “A” tek seferde 2 saat.')
  expect(problems({ ...small, limits: { teacherHours: 3 }, teachers: [{ ...small.teachers[0], freeDays: 4 }] })[0])
    .toBe('Ayşe için toplam 4 saat ders var, ama günde en çok 3 saat ve haftada 4 boş gün kuralıyla en çok 3 saat yapılabilir.')
  expect(problems({ ...small, limits: { teacherHours: 2 } })).toEqual([])
})

test('Excel files and backups carry the new rules, and old Excel files leave them alone', () => {
  const input = withRules(highSchool as PlanInput, 5, 1)
  const read = readDataWorkbook(dataWorkbook(input))
  expect(read.limits).toEqual({ teacherHours: 5, groupHours: 6 })
  expect(read.teachers.map(t => [t.maxHours, t.freeDays])).toEqual(input.teachers.map(t => [t.maxHours ?? null, t.freeDays ?? null]))
  expect(read.sections.map(s => s.unavailable!.length)).toEqual(input.sections.map(s => s.unavailable?.length ?? 0))
  expect(readBackup(new TextEncoder().encode(writeBackup([{ input, lessons: [] }])))).toEqual([{ input, lessons: [] }])

  const old: PlanInput = {
    ...read, limits: {},
    teachers: read.teachers.map(({ id, name, unavailable }) => ({ id, name, unavailable })),
    sections: read.sections.map(({ unavailable: _, ...s }) => s),
  }
  const merged = mergeImported(old, input)
  expect(merged.limits).toEqual(input.limits)
  expect(merged.teachers.map(t => t.maxHours)).toEqual(input.teachers.map(t => t.maxHours))
  expect(merged.sections.map(s => s.unavailable)).toEqual(input.sections.map(s => s.unavailable))
})

test('a day divides into stretches, clashes sharing one', () => {
  const lessons = placed(small, ['MONDAY', 1], ['MONDAY', 2])
  expect(stretchesOf(lessons, 'MONDAY', 5).map(s => [s.from, s.to, s.lessons.length])).toEqual([[0, 1, 0], [1, 2, 1], [2, 3, 2], [3, 4, 1], [4, 5, 0]])
})
