import { expect, test } from 'vitest'
import type { Lesson, PlanInput, Timetable } from './types'
import { brokenRules, EMPTY_PLAN, mergeImported, missing, parseMeetings, roomFor, sideBySide, withoutLeftovers } from './logic'

const lesson = (id: string, period: number, duration = 1, more: Partial<Lesson> = {}): Lesson => ({
  id: `${id}#1`, sectionId: id, groupIds: [id], studentCount: 20, roomId: 'R1', day: 'MONDAY', period, duration,
  pinned: false, ...more,
})
const input: PlanInput = {
  ...EMPTY_PLAN,
  rooms: [
    { id: 'R1', name: 'R1', capacity: 30, type: 'CLASSROOM' },
    { id: 'small', name: 'small', capacity: 10, type: 'CLASSROOM' },
    { id: 'R2', name: 'R2', capacity: 30, type: 'CLASSROOM' },
  ],
  teachers: [
    { id: 'T1', name: 'T1', unavailable: [{ day: 'TUESDAY', period: 1 }] },
    { id: 'T2', name: 'T2', unavailable: [] },
  ],
  groups: [{ id: 'A', name: 'A', size: 20 }],
  sections: ['A', 'B'].map((id, i) => ({
    id, name: id, teacherId: `T${i + 1}`, meetings: [2], roomType: 'CLASSROOM' as const, preferredRoomId: null, groupIds: [],
  })),
}
const timetable = (...lessons: Lesson[]): Timetable => ({ valid: true, costs: [], violations: [], groups: [], lessons, missing: 0 })

test('hints name the rules a move would break', () => {
  const a = lesson('A', 0, 2)
  const b = lesson('B', 5, 2)
  const at = (day: 'MONDAY' | 'TUESDAY', period: number) => brokenRules(input, timetable(a, b), a, day, period, 'R1')
  expect(at('MONDAY', 0)).toEqual([])
  expect(at('MONDAY', 3)).toEqual(['Block fits day']) // across lunch
  expect(at('MONDAY', 7)).toEqual(['Block fits day']) // past the end
  expect(at('TUESDAY', 0)).toEqual(['Teacher unavailable'])
  expect(at('MONDAY', 4)).toEqual(['Room conflict']) // overlaps by one period
  b.groupIds = ['A']
  expect(at('MONDAY', 6)).toEqual(['Student group conflict', 'Room conflict'])
})

test('a dropped lesson takes a free room that is large enough', () => {
  const a = lesson('A', 0)
  const b = lesson('B', 5)
  expect(roomFor(input, timetable(a, b), a, 'MONDAY', 5)).toBe('R2')
  expect(roomFor(input, timetable(a, b), a, 'MONDAY', 4)).toBe('R1')
})

test('clashing lessons get lanes, others keep the full width', () => {
  const lanes = sideBySide([lesson('A', 0, 2), lesson('B', 1, 2), lesson('C', 2, 1), lesson('D', 3, 1)])
  expect(lanes.map(p => [p.lesson.sectionId, p.lane, p.lanes])).toEqual([
    ['A', 0, 2], ['B', 1, 2], ['C', 0, 2], ['D', 0, 1],
  ])
})

test('leftovers of deleted things are dropped', () => {
  const pin = { lessonId: 'A#1', day: 'MONDAY' as const, period: 0, roomId: 'R1' }
  const cleaned = withoutLeftovers({
    ...input,
    sections: input.sections.map(s => ({ ...s, preferredRoomId: 'gone', groupIds: ['A', 'gone'] })),
    pins: [pin, { ...pin, lessonId: 'A#2' }, { ...pin, roomId: 'gone' }, { ...pin, day: 'SUNDAY' }],
  })
  expect(cleaned.pins).toEqual([pin])
  expect(cleaned.sections[0]).toMatchObject({ preferredRoomId: null, groupIds: ['A'] })
})

test('says what is missing', () => {
  expect(missing(input)).toEqual([])
  expect(missing({ ...input, teachers: [], name: ' ' })).toHaveLength(3)
})

test('reads weekly hours', () => {
  expect(parseMeetings('2+2+1')).toEqual([2, 2, 1])
  expect(parseMeetings('2, 1')).toEqual([2, 1])
  expect(parseMeetings('2+x')).toEqual([])
  expect(parseMeetings('0')).toEqual([])
})

test('data from Excel keeps the ids of what is already in the plan', () => {
  const plan = { ...input, weights: { 'Teacher gaps': { hard: 0, soft: 3 } } }
  const imported: PlanInput = {
    ...EMPTY_PLAN,
    teachers: [{ id: 'x', name: 'T1', unavailable: [] }, { id: 'y', name: 'Yeni', unavailable: [] }],
    sections: ['A', 'A'].map((name, i) => ({ ...input.sections[0], id: `s${i}`, name, teacherId: i ? 'y' : 'x' })),
    enrollments: [{ studentId: '1', sectionId: 's0' }],
  }
  const merged = mergeImported(imported, plan)
  expect(merged.teachers[0].id).toBe('T1')
  expect(merged.sections[0]).toMatchObject({ id: 'A', teacherId: 'T1' })
  expect(merged.sections[1].id).not.toBe('A') // a second lesson of the same name is a new one
  expect(merged.sections[1].teacherId).toBe(merged.teachers[1].id)
  expect(merged.enrollments[0].sectionId).toBe('A')
  expect(merged.weights).toBe(plan.weights)
})
