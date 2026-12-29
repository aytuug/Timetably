import { describe, expect, test } from 'vitest'
import { diagnose } from './diagnose'
import { EMPTY_PLAN } from './logic'
import highSchool from './samples/high-school.json'
import university from './samples/university.json'
import { evaluate } from './solver/evaluate'
import { lessonsOf } from './solver/lessons'
import { randomNumbers, solve } from './solver/solve'
import type { Day, PlanInput, Section } from './types'

const problems = (input: PlanInput) => diagnose(input).obstacles.map(o => o.problem)

describe.each([['high school', highSchool as PlanInput], ['university', university as PlanInput]])('%s', (_, input) => {
  test('never claims a possible timetable to be impossible', { timeout: 20_000 }, () => {
    expect(problems(input)).toEqual([])
    const problem = lessonsOf(input)
    let lessons = solve(input, problem, { milliseconds: 3000 }).lessons
    for (let seed = 1; !evaluate(input, problem, lessons).valid; seed++) lessons = solve(input, problem, { milliseconds: 3000, seed }).lessons

    // As tight as can be: teachers are only there when they teach, and more and more lessons are pinned.
    const teacherOf = new Map(input.sections.map(s => [s.id, s.teacherId]))
    const teachers = input.teachers.map(t => ({
      ...t,
      unavailable: input.grid.days.flatMap(day => input.grid.periods.map((_, period) => ({ day, period }))).filter(slot =>
        !lessons.some(l => teacherOf.get(l.sectionId) === t.id && l.day === slot.day && l.period <= slot.period && slot.period < l.period + l.duration)),
    }))
    const random = randomNumbers(1)
    for (const share of [0, 0.1, 0.5, 1]) {
      const pins = lessons.filter(() => random() < share).map(({ id, day, period, roomId }) => ({ lessonId: id, day, period, roomId }))
      expect(problems({ ...input, pins })).toEqual([])
      expect(problems({ ...input, teachers, pins })).toEqual([])
    }
  })
})

/** Two days of four periods with a break in the middle, one teacher, one room. */
const section = (id: string, meetings: number[], more: Partial<Section> = {}): Section =>
  ({ id, name: id, teacherId: 'T', meetings, roomType: 'CLASSROOM', preferredRoomId: null, groupIds: ['G'], ...more })
const small = (sections: Section[], more: Partial<PlanInput> = {}): PlanInput => ({
  ...EMPTY_PLAN,
  grid: { days: ['MONDAY', 'TUESDAY'], periods: EMPTY_PLAN.grid.periods.slice(0, 4), breakAfter: [1] },
  rooms: [{ id: 'R', name: 'R', capacity: 30, type: 'CLASSROOM' }],
  teachers: ['T', 'U'].map(id => ({ id, name: `Öğretmen ${id}`, unavailable: [] })),
  groups: ['G', 'H'].map(id => ({ id, name: `Grup ${id}`, size: 20 })),
  sections,
  ...more,
})
const away = (id: string, day: Day, ...periods: number[]) =>
  ['T', 'U'].map(t => ({ id: t, name: `Öğretmen ${t}`, unavailable: t === id ? periods.map(period => ({ day, period })) : [] }))

test('a full week is still possible, one more hour is not', () => {
  expect(problems(small([section('A', [2, 2, 2, 2])]))).toEqual([])
  expect(problems(small([section('A', [2, 2, 2, 2, 1])]))[0]).toBe('Öğretmen T: dersleri toplam 9 saat tutuyor, ama bunlara uygun yalnızca 8 saat var.')
})

test('names lessons that cannot go anywhere', () => {
  expect(problems(small([section('A', [3])]))).toEqual(['“A” aralıksız 3 saat istiyor, ama hiçbir günde bu kadar uzun bir bölüm yok.'])
  const teachers = [{ id: 'T', name: 'Öğretmen T', unavailable: (['MONDAY', 'TUESDAY'] as Day[]).flatMap(day => [0, 2].map(period => ({ day, period }))) }]
  expect(problems(small([section('A', [2])], { teachers }))).toEqual(['“A” hiçbir saate sığmıyor: Öğretmen T haftanın hiçbir gününde aralıksız 2 saat müsait değil.'])
  expect(problems(small([section('A', [1], { groupIds: ['G', 'H'] }), section('B', [1], { roomType: 'SPORTS_HALL' })]))).toEqual([
    '“A” 40 öğrenci alıyor, ama en büyük derslik 30 kişilik.',
    '“B” için spor salonu gerekiyor, ama bu türde mekân yok.',
  ])
})

test('counts long lessons separately from hours', () => {
  // Two days of three hours: enough hours for three double lessons, but each day has room for only one.
  const grid = { days: ['MONDAY', 'TUESDAY'] as Day[], periods: EMPTY_PLAN.grid.periods.slice(0, 3), breakAfter: [] }
  const input = small([section('A', [2, 2, 2])], { grid })
  expect(problems(input)).toEqual(['Öğretmen T: aralıksız 2 saatlik 3 boşluk gerekiyor, ama müsait olduğu saatlerden en çok 2 tane çıkıyor.'])
})

test('finds the few lessons of a group whose teacher is hardly there', () => {
  const input = small([section('A', [1, 1], { teacherId: 'U' }), section('B', [1, 1, 1]), section('C', [1], { teacherId: 'U', groupIds: ['H'] })], {
    rooms: ['R', 'S'].map(id => ({ id, name: id, capacity: 30, type: 'CLASSROOM' })),
    teachers: away('U', 'MONDAY', 0, 1, 2, 3).map(t => (t.id === 'U' ? { ...t, unavailable: [...t.unavailable, { day: 'TUESDAY' as const, period: 0 }, { day: 'TUESDAY' as const, period: 1 }] } : t)),
  })
  expect(problems(input)).toEqual(['Öğretmen U: dersleri toplam 3 saat tutuyor, ama bunlara uygun yalnızca 2 saat var.'])
  const rest = { ...input, sections: [input.sections[0], { ...input.sections[1], meetings: [1, 1] }] }
  expect(problems(rest)).toEqual([])
  const pinned = { ...rest, pins: [{ lessonId: 'B#1', day: 'TUESDAY' as const, period: 2, roomId: 'S' }] }
  expect(problems(pinned)).toEqual(['Grup G: “A”, “B” toplam 3 saat tutuyor, ama bunlara uygun yalnızca 2 saat var.'])
})

test('large lessons compete for the large rooms only', () => {
  const sections = [section('A', [2, 2, 1]), section('B', [2, 2], { teacherId: 'U', groupIds: ['H'] })]
  const small30 = { id: 'S', name: 'S', capacity: 10, type: 'CLASSROOM' as const }
  const [r] = small([]).rooms
  expect(problems(small(sections, { rooms: [r, small30] }))).toEqual(['Derslik (en az 20 kişilik): dersler toplam 9 saat istiyor, ama 1 mekânda bunlara uygun 8 saat var.'])
  expect(problems(small(sections, { rooms: [r, { ...small30, capacity: 20 }] }))).toEqual([])
})

test('says which pins clash', () => {
  const pin = { lessonId: 'A#1', day: 'MONDAY' as const, period: 0, roomId: 'R' }
  const input = small([section('A', [1]), section('B', [1], { teacherId: 'U', groupIds: ['H'] })], { pins: [pin, { ...pin, lessonId: 'B#1' }] })
  expect(problems(input)).toEqual(['Sabitlenen “A” ve “B” kurala uymuyor: mekânda aynı anda iki ders var.'])
})

test('meetings need a day each only when that rule is mandatory', () => {
  const input = small([section('A', [1, 1, 1])])
  expect(problems(input)).toEqual([])
  expect(problems({ ...input, weights: { 'Same section same day': { hard: 1, soft: 0 } } })).toEqual(['“A” haftada 3 ayrı gün istiyor, ama yalnızca 2 gün uygun.'])
})

test('enrolled students are described by their lessons', () => {
  const sections = [section('A', [2, 2, 2], { groupIds: [] }), section('B', [2, 2], { teacherId: 'U', groupIds: [] })]
  const input = small(sections, {
    groups: [], enrollments: ['A', 'B'].map(sectionId => ({ studentId: '1', sectionId })),
    rooms: ['R', 'S'].map(id => ({ id, name: id, capacity: 30, type: 'CLASSROOM' })),
  })
  expect(problems(input)).toEqual(['Aynı öğrencilerin aldığı “A”, “B” toplam 10 saat tutuyor, ama bunlara uygun yalnızca 8 saat var.'])
})

test('whatever it calls impossible, a full search does not find either', () => {
  const random = randomNumbers(7)
  const pick = (n: number) => Math.floor(random() * n)
  let impossible = 0
  let possible = 0
  for (let i = 0; i < 400; i++) {
    const days: Day[] = ['MONDAY', 'TUESDAY']
    const input = small(Array.from({ length: 3 + pick(2) }, (_, n) =>
      section('ABCDE'[n], Array.from({ length: 1 + pick(2) }, () => 1 + pick(2)), { teacherId: 'TU'[pick(2)], groupIds: ['GH'[pick(2)]] })), {
      teachers: ['T', 'U'].map(id => ({ id, name: id, unavailable: days.flatMap(day => [0, 1, 2, 3].filter(() => random() < 0.3).map(period => ({ day, period }))) })),
    })
    const problem = lessonsOf(input)
    const found = search(input)
    if (problems(input).length) {
      expect(found).toBe(false)
      impossible++
    } else if (found) possible++
    expect(problem.lessons.length).toBeGreaterThan(0)
  }
  // Both must really occur for this to mean anything.
  expect(impossible).toBeGreaterThan(50)
  expect(possible).toBeGreaterThan(50)
})

/** Tries every combination; there is a single room, so no two lessons may overlap at all. */
function search(input: PlanInput): boolean {
  const { lessons } = lessonsOf(input)
  const place = (i: number, busy: number): boolean => {
    if (i === lessons.length) return true
    const teacher = input.teachers.find(t => t.id === input.sections.find(s => s.id === lessons[i].sectionId)!.teacherId)!
    for (const half of [0, 2, 4, 6]) {
      for (let first = half; first + lessons[i].duration <= half + 2; first++) {
        const mask = ((1 << lessons[i].duration) - 1) << first
        const away = teacher.unavailable.some(s => mask & (1 << ((s.day === 'MONDAY' ? 0 : 4) + s.period)))
        if (!(busy & mask) && !away && place(i + 1, busy | mask)) return true
      }
    }
    return false
  }
  return place(0, 0)
}
