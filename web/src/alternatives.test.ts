import { describe, expect, test } from 'vitest'
import { allAlternatives, compare, openAlternative, openName, stressing, withAlternative, withoutAlternative, type Emphasis } from './alternatives'
import { readBackup, writeBackup } from './backup'
import { carryOver, carryOverAll, withMove, type Plan } from './plan'
import university from './samples/university.json'
import { lessonsOf } from './solver/lessons'
import { solve } from './solver/solve'
import type { PlanInput } from './types'

const input = university as PlanInput
const solveWith = (emphasis: Emphasis, seed: number, of = input) => solve(stressing(of, emphasis), lessonsOf(of), { milliseconds: 1500, seed }).lessons
const plan: Plan = { id: 'p', input, lessons: solveWith('none', 1), updatedAt: 0 }
const [first] = plan.lessons
const pinned = withMove(plan, { lessonId: first.id, day: first.day, period: first.period, roomId: first.roomId }, true)
const two = withAlternative(pinned, solveWith('teachers', 2, pinned.input))

describe('alternatives', () => {
  test('a new one opens and the old one is kept, with its own pins', () => {
    expect([openName(two), allAlternatives(two).map(a => a.name)]).toEqual(['B', ['A', 'B']])
    expect(two.lessons.find(l => l.id === first.id)).toMatchObject({ day: first.day, period: first.period, pinned: true })
    const loose = withMove(two, { lessonId: first.id, day: first.day, period: first.period, roomId: first.roomId }, false)
    expect(loose.input.pins).toEqual([])
    const back = openAlternative(loose, 'A')
    expect(back).toMatchObject({ variant: 'A', lessons: pinned.lessons, input: { pins: pinned.input.pins } })
    expect(openAlternative(back, 'B')).toEqual(loose)
    expect(openAlternative(two, 'F')).toBe(two)
  })

  test('deleted letters are used again', () => {
    const three = withAlternative(two, plan.lessons)
    expect(openName(three)).toBe('C')
    expect(openName(withAlternative(withoutAlternative(three, 'A'), plan.lessons))).toBe('A')
  })

  test('the comparison counts the same for all, whatever the weights', () => {
    const [a, b] = compare(two)
    expect([a.name, a.valid, a.counts.broken, b.different]).toEqual(['A', true, 0, 0])
    expect(a.different).toBeGreaterThan(0)
    const other = { ...two, input: { ...input, weights: { 'Teacher gaps': { hard: 0, soft: 0 } } } }
    expect(compare(other).map(s => s.counts)).toEqual([a.counts, b.counts])
  })

  test('changed data applies to all of them', () => {
    const room = input.rooms.find(r => two.alternatives![0].lessons.some(l => l.roomId === r.id))!
    const smaller = { ...input, rooms: input.rooms.filter(r => r.id !== room.id) }
    const [a] = carryOverAll(smaller, two.alternatives!)
    expect(a.lessons.length).toBe(pinned.lessons.filter(l => l.roomId !== room.id).length)
    expect(carryOverAll(input, two.alternatives!)).toEqual(two.alternatives)
    expect(carryOver(two.input, two.lessons)).toEqual(two.lessons)
  })

  test('backups carry them, and refuse damaged ones', () => {
    const bytes = (value: Plan) => new TextEncoder().encode(writeBackup([value]))
    const [restored] = readBackup(bytes(two))
    expect(restored).toMatchObject({ variant: 'B', alternatives: two.alternatives, lessons: two.lessons })
    expect(readBackup(bytes(plan))[0].alternatives).toBeUndefined()
    for (const damage of [{ variant: 'A' }, { variant: 'x' }, { alternatives: [{ name: 'C' }] }, { alternatives: 1 }]) {
      expect(() => readBackup(bytes({ ...two, ...damage } as Plan))).toThrow('bozulmuş')
    }
  })
})

test('a priority changes one weight, also one that was switched off, and no other', () => {
  expect(stressing(input, 'none')).toBe(input)
  expect(stressing(input, 'teachers').weights['Teacher gaps']).toEqual({ hard: 0, soft: 50 })
  const off = { ...input, weights: { 'Preferred room': { hard: 0, soft: 0 }, 'Teacher gaps': { hard: 1, soft: 0 } } }
  expect(stressing(off, 'rooms').weights).toEqual({ ...off.weights, 'Preferred room': { hard: 0, soft: 100 } })
})
