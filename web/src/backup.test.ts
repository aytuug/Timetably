import { expect, test } from 'vitest'
import { readBackup, writeBackup } from './backup'
import { diagnose } from './diagnose'
import { FileError } from './files'
import { EMPTY_PLAN } from './logic'
import { timetableOf } from './plan'
import highSchool from './samples/high-school.json'
import university from './samples/university.json'
import { lessonsOf } from './solver/lessons'
import { randomNumbers, solve } from './solver/solve'
import type { PlanInput } from './types'

const bytes = (text: string) => new TextEncoder().encode(text)
const plans = [highSchool as PlanInput, university as PlanInput].map(sample => {
  const [{ id, day, period, roomId }] = solve(sample, lessonsOf(sample), { milliseconds: 50 }).lessons
  const input = {
    ...sample,
    weights: { 'Teacher gaps': { hard: 0, soft: 25 }, 'Same section same day': { hard: 1, soft: 0 } },
    pins: [{ lessonId: id, day, period, roomId }],
  }
  return { input, lessons: solve(input, lessonsOf(input), { milliseconds: 50 }).lessons }
})

test('brings back everything: data, timetable, pins and weights', () => {
  expect(readBackup(bytes(writeBackup(plans)))).toEqual(plans)
  const empty = [{ input: EMPTY_PLAN, lessons: [] }]
  expect(readBackup(bytes(writeBackup(empty)))).toEqual(empty)
})

test('refuses other files', () => {
  for (const text of ['', 'PK', 'null', '[]', '{"format":"other"}']) expect(() => readBackup(bytes(text))).toThrow('Bu bir Timetably yedeği değil.')
  expect(() => readBackup(bytes('{"format":"timetably","version":2}'))).toThrow('daha yeni')
  expect(() => readBackup(bytes('{"format":"timetably","version":1}'))).toThrow('bozulmuş')
})

test('a damaged backup is either refused or safe to open', () => {
  const random = randomNumbers(3)
  const original = writeBackup(plans.slice(0, 1))
  let refused = 0
  for (let i = 0; i < 300; i++) {
    const file = JSON.parse(original)
    // Walk to a random place in the file and put something unexpected there.
    let parent = file.plans[0]
    let key: string
    for (;;) {
      const keys = Object.keys(parent)
      key = keys[Math.floor(random() * keys.length)]
      if (typeof parent[key] !== 'object' || !parent[key] || !Object.keys(parent[key]).length || random() < 0.15) break
      parent = parent[key]
    }
    parent[key] = [undefined, null, -1, 1e9, 'x', {}, [null]][Math.floor(random() * 7)]
    try {
      const [plan] = readBackup(bytes(JSON.stringify(file)))
      timetableOf({ ...plan, id: '', updatedAt: 0 })
      diagnose(plan.input)
    } catch (e) {
      expect(e).toBeInstanceOf(FileError)
      refused++
    }
  }
  expect(refused).toBeGreaterThan(100)
})
