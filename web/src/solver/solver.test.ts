import { describe, expect, test } from 'vitest'
import type { Lesson, PlanInput } from '../api'
import { ALL_DAYS } from '../labels'
import highSchool from '../samples/high-school.json'
import university from '../samples/university.json'
import { evaluate } from './evaluate'
import { lessonsOf } from './lessons'
import { HARD, ImpossibleLessonError, Placements } from './placements'
import { randomNumbers, solve } from './solve'
import timefold from './timefold-scores.json'

const samples = { 'high-school': highSchool as PlanInput, university: university as PlanInput }
type Sample = keyof typeof samples

const totalCost = (input: PlanInput, lessons: Lesson[]) =>
  evaluate(input, lessonsOf(input), lessons).costs.reduce((sum, c) => sum + c.hard * HARD + c.soft, 0)

describe.each(Object.keys(samples) as Sample[])('%s', name => {
  const input = samples[name]
  const problem = lessonsOf(input)

  test('rules cost exactly what they cost in the Java engine with Timefold', () => {
    for (const { places, costs, violations } of timefold[name]) {
      const lessons = problem.lessons.map((lesson, i) => {
        const [day, period, room] = places[i]
        return { ...lesson, day: ALL_DAYS[day], period, roomId: input.rooms[room].id, pinned: false }
      })
      const result = evaluate(input, problem, lessons)
      expect(Object.fromEntries(result.costs.map(c => [c.rule, [c.hard, c.soft]]))).toEqual(costs)
      expect(result.violations).toHaveLength(violations)
      // The solver's own arithmetic has to agree, forbidden places included.
      const placements = new Placements(input, problem, lessons)
      expect(placements.cost(placements.genesOf(lessons))).toBe(totalCost(input, lessons))
    }
  })

  test('a move reports the exact change in cost', () => {
    const placements = new Placements(input, problem)
    const random = randomNumbers(1)
    const genes = placements.randomGenes(random)
    let cost = placements.cost(genes)
    for (let round = 0; round < 3000; round++) {
      const i = Math.floor(random() * placements.count)
      cost += placements.move(genes, i, placements.randomStart(i, random), placements.randomRoom(i, random))
      expect(cost).toBe(placements.cost(genes))
    }
  })
})

test('finds a valid university timetable, reporting only improvements', { timeout: 20_000 }, () => {
  const input = samples.university
  const costs: number[] = []
  const lessons = solve(input, lessonsOf(input), {
    milliseconds: 5000,
    onImprovement: better => costs.push(totalCost(input, better)),
  })
  expect(evaluate(input, lessonsOf(input), lessons)).toMatchObject({ valid: true, violations: [] })
  expect(costs.length).toBeGreaterThan(2)
  expect(costs).toEqual([...costs].sort((a, b) => b - a))
  expect(costs.at(-1)).toBeGreaterThanOrEqual(totalCost(input, lessons))
})

test('continuing never makes a timetable worse, and pins stay even against the rules', () => {
  const problem = lessonsOf(samples.university)
  const first = solve(samples.university, problem, { milliseconds: 300 })
  const second = solve(samples.university, problem, { milliseconds: 300, current: first, seed: 1 })
  expect(totalCost(samples.university, second)).toBeLessThanOrEqual(totalCost(samples.university, first))

  const pin = { lessonId: problem.lessons[0].id, day: 'MONDAY' as const, period: 3, roomId: 'LAB1' } // across lunch
  const pinned = { ...samples.university, pins: [pin] }
  const [lesson] = solve(pinned, problem, { milliseconds: 100, current: first })
  expect(lesson).toMatchObject({ day: 'MONDAY', period: 3, roomId: 'LAB1', pinned: true })
})

test('students with the same sections become one group', () => {
  const section = samples.university.sections[0]
  const input: PlanInput = {
    ...samples.university,
    groups: [],
    sections: ['A', 'B'].map(id => ({ ...section, id, meetings: [2, 1], groupIds: [] })),
    enrollments: ['1A', '2A', '2B', '3B', '3A'].map(e => ({ studentId: e[0], sectionId: e[1] })),
  }
  const { groups, lessons } = lessonsOf(input)
  expect(groups.map(g => g.size)).toEqual([1, 2])
  expect(lessons.map(l => [l.id, l.studentCount])).toEqual([['A#1', 3], ['A#2', 3], ['B#1', 2], ['B#2', 2]])
})

test('says which lesson cannot go anywhere and why', () => {
  const input = samples.university
  const attempt = (change: Partial<PlanInput>) => () => {
    const changed = { ...input, ...change }
    return new Placements(changed, lessonsOf(changed))
  }
  expect(attempt({ rooms: input.rooms.map(r => ({ ...r, capacity: 1 })) })).toThrow(ImpossibleLessonError)
  expect(attempt({ rooms: input.rooms.map(r => ({ ...r, capacity: 1 })) })).toThrow('NO_ROOM')
  expect(attempt({ grid: { ...input.grid, periods: input.grid.periods.slice(0, 1), breakAfter: [] } })).toThrow('NO_TIME')
})
