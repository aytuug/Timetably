import { expect, test } from 'vitest'
import { EMPTY_PLAN } from './logic'
import { carryOver, timetableOf, withMove, type Plan } from './plan'
import type { Lesson, PlanInput } from './types'

const input: PlanInput = {
  ...EMPTY_PLAN,
  rooms: ['R1', 'R2'].map(id => ({ id, name: id, capacity: 30, type: 'CLASSROOM' })),
  teachers: [{ id: 'T', name: 'T', unavailable: [] }],
  groups: [{ id: 'G', name: 'G', size: 20 }],
  sections: ['A', 'B'].map(id => ({
    id, name: id, teacherId: 'T', meetings: [1], roomType: 'CLASSROOM', preferredRoomId: null, groupIds: ['G'],
  })),
}
const lesson = (id: string, period: number, roomId: string): Lesson => ({
  id: `${id}#1`, sectionId: id, groupIds: ['G'], studentCount: 20, duration: 1, day: 'MONDAY', period, roomId, pinned: false,
})
const plan: Plan = { id: 'p', input, lessons: [lesson('A', 0, 'R1'), lesson('B', 1, 'R2')], updatedAt: 0 }

test('editing keeps every place that still exists and reports the rest as missing', () => {
  const changed = { ...input, rooms: input.rooms.slice(0, 1), groups: [{ id: 'G', name: 'G', size: 25 }] }
  const lessons = carryOver(changed, plan.lessons)
  expect(lessons).toEqual([{ ...plan.lessons[0], studentCount: 25 }])
  expect(timetableOf({ ...plan, input: changed, lessons })).toMatchObject({ missing: 1, valid: false })
  expect(timetableOf({ ...plan, lessons: [] })).toBeUndefined()
})

test('moving by hand can pin and unpin, and shows what it breaks', () => {
  const place = { lessonId: 'B#1', day: 'MONDAY' as const, period: 0, roomId: 'R2' }
  const pinned = withMove(plan, place, true)
  expect(pinned.input.pins).toEqual([place])
  expect(timetableOf(pinned)!.violations.map(v => v.rule)).toEqual(['Teacher conflict', 'Student group conflict'])
  const moved = withMove(pinned, { ...place, period: 2 }, false)
  expect(moved.input.pins).toEqual([])
  expect(timetableOf(moved)).toMatchObject({ valid: true })
})
