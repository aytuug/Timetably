import { describe, expect, test } from 'vitest'
import { readBackup, writeBackup } from '../backup'
import highSchool from '../samples/high-school.json'
import university from '../samples/university.json'
import type { PlanInput } from '../types'
import { examProblem, newExamPlan, tidyExams, withSharedExams, type ExamPlan } from './exams'
import { NO_HALL, readStudents, seat, writeStudents, wrongSizes, type Hall } from './seating'
import { solveExams } from './solve'

const TODAY = new Date('2026-12-30T10:00:00Z')
const school = highSchool as PlanInput
const groups = university as PlanInput
/** The same with every student enrolled in each lesson, as universities may enter it. */
const uni: PlanInput = {
  ...groups, groups: [],
  enrollments: groups.sections.flatMap(s => s.groupIds.flatMap(id => Array.from({ length: groups.groups.find(g => g.id === id)!.size }, (_, i) => ({ studentId: `${id}-${i}`, sectionId: s.id })))),
  sections: groups.sections.map(s => ({ ...s, groupIds: [] })),
}
const make = (input: PlanInput, plan: ExamPlan): ExamPlan => ({ ...plan, places: solveExams(input, plan, { milliseconds: 1500, repair: false }).places })
const schoolPlan = make(school, withSharedExams(newExamPlan(school, TODAY)))
const uniPlan = make(uni, newExamPlan(uni, TODAY))
const using = (plan: ExamPlan, hall: Partial<Hall>): ExamPlan => ({ ...plan, hall: { ...NO_HALL, ...hall } })

describe.each([['school', school, schoolPlan], ['groups at a university', groups, make(groups, newExamPlan(groups, TODAY))], ['university', uni, uniPlan]] as const)('%s', (_, input, plan) => {
  test.each([true, false])('everybody gets one seat in every exam, mixed: %s', mix => {
    const { rooms, standing } = seat(input, using(plan, { mix }))
    expect(standing).toEqual([])
    const seated = rooms.flatMap(r => r.seats.flatMap(s => (s ? [s] : [])))
    for (const { id, students } of examProblem(input, plan).sittings) {
      const own = seated.filter(s => s.examId === id)
      expect([own.length, new Set(own.map(s => `${s.group} ${s.id}`)).size]).toEqual([students, students])
    }
    // No room twice at once, and none fuller than the settings say.
    expect(new Set(rooms.map(r => r.key)).size).toBe(rooms.length)
    for (const r of rooms) expect(r.seats.filter(Boolean).length).toBeLessThanOrEqual(Math.floor(input.rooms.find(x => x.id === r.roomId)!.capacity * plan.seating / 100))
    expect(rooms.reduce((sum, r) => sum + r.close, 0)).toBe(0)
  })
})

test('without mixing, exams stay in the rooms of the calendar', () => {
  const { rooms } = seat(school, using(schoolPlan, { mix: false }))
  for (const r of rooms) for (const s of r.seats) if (s) expect(schoolPlan.places.find(p => p.examId === s.examId)!.roomIds).toContain(r.roomId)
})

test('mixing separates the same exam even in full rooms', () => {
  // Two exams of 30 in two rooms of 30: full, but there are always two different exams to put side by side.
  const small: PlanInput = {
    ...school, groups: ['A', 'B'].map(id => ({ id, name: id, size: 30 })), rooms: ['R', 'S'].map(id => ({ ...school.rooms[0], id, name: id, capacity: 30 })),
    sections: ['A', 'B'].map(id => ({ ...school.sections[0], id, name: id, groupIds: [id] })),
  }
  const plan: ExamPlan = { ...newExamPlan(small, TODAY), seating: 100, exams: ['A', 'B'].map(id => ({ id, name: id, sectionIds: [id] })) }
  plan.places = ['A', 'B'].map((examId, i) => ({ examId, date: plan.dates[0], session: 0, roomIds: ['RS'[i]], pinned: false }))
  const pairs = (hall: Partial<Hall>) => seat(small, using(plan, hall)).rooms.reduce((sum, r) => sum + r.close, 0)
  expect(pairs({ mix: false })).toBe(50)
  expect(pairs({ mix: true })).toBeLessThanOrEqual(4)
  expect(seat(small, plan)).toEqual(seat(small, plan))
  const tight = { ...plan, places: plan.places.map(p => ({ ...p, roomIds: ['R'] })) }
  expect(seat(small, tight).standing).toHaveLength(30)
  // A long exam keeps its room when the others are over, so it cannot share it.
  const long = { ...plan, exams: plan.exams.map(e => (e.id === 'A' ? { ...e, minutes: 150 } : e)) }
  expect(seat(small, long).rooms.map(r => new Set(r.seats.map(s => s?.examId)).size)).toEqual([1, 1])
})

test('reads a pasted list and says what is wrong with it', () => {
  const [a, b] = school.groups
  const text = `No\tAd Soyad\tGrup\n12\tAyşe Işık\t${a.name}\n\n13;Ali Can;${b.name.toLocaleUpperCase('tr')}`
  const { students, problems } = readStudents(school, text)
  expect([problems, students]).toEqual([[], [{ id: '12', name: 'Ayşe Işık', groupId: a.id }, { id: '13', name: 'Ali Can', groupId: b.id }]])
  expect(readStudents(school, writeStudents(school, students)).students).toEqual(students)
  expect(readStudents(school, `12\tA\tX\n12\tA\t${a.name}\n12\tB\t${a.name}\n14\t\t${a.name}`).problems).toEqual([
    '1. satır: “X” adında bir grup yok.', '3. satır: 12 numarası iki kez var.', '4. satır: numara ve ad gerekli.'])
  expect(wrongSizes(school, students)).toHaveLength(2)
  const [{ studentId }] = uni.enrollments
  expect(readStudents(uni, `${studentId}\tAyşe\nyok1\tAli`)).toMatchObject({ students: [{ id: studentId }], problems: [expect.stringContaining('yok1')] })
  const named = seat(uni, using(uniPlan, { students: [{ id: studentId, name: 'Ayşe', groupId: '' }] })).rooms.flatMap(r => r.seats).filter(s => s?.id === studentId)
  expect(named.length).toBeGreaterThan(0)
  expect(named.every(s => s!.name === 'Ayşe')).toBe(true)
})

test('is part of backups, and forgets deleted groups and rooms', () => {
  const plan = using(schoolPlan, { roomColumns: { [school.rooms[0].id]: 4 }, students: [{ id: '1', name: 'A', groupId: school.groups[0].id }] })
  const bytes = (hall: unknown) => new TextEncoder().encode(writeBackup([{ input: school, lessons: [], exams: { ...plan, hall: hall as Hall } }]))
  expect(readBackup(bytes(plan.hall))[0].exams!.hall).toEqual(plan.hall)
  for (const damage of [{ mix: 1 }, { columns: 0 }, { students: [{ id: 1 }] }, { roomColumns: { x: 'y' } }]) expect(() => readBackup(bytes({ ...plan.hall, ...damage }))).toThrow('bozulmuş')
  expect(tidyExams({ ...school, rooms: school.rooms.slice(1), groups: school.groups.slice(1) }, plan).hall).toMatchObject({ roomColumns: {}, students: [] })
})
