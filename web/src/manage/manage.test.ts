import { describe, expect, test } from 'vitest'
import { readBackup, writeBackup } from '../backup'
import type { Plan } from '../plan'
import highSchool from '../samples/high-school.json'
import { lessonsOf } from '../solver/lessons'
import { solve } from '../solver/solve'
import type { PlanInput } from '../types'
import { gapsOn, helpersFor, newOffice, tidyOffice, withAbsences, withCover, withCovers, type Rota } from './office'
import { hoursByDay, openShifts, withShifts } from './rota'
import { summarize } from './summary'

const input = highSchool as PlanInput
const plan: Plan = { id: 'p', input, lessons: solve(input, lessonsOf(input), { milliseconds: 1500, seed: 1 }).lessons, updatedAt: 0 }
const MONDAY = '2027-01-04'
const teacherOf = new Map(input.sections.map(s => [s.id, s.teacherId]))
const hours = hoursByDay(plan)
const away = input.teachers.find(x => hours.get(x.id)!.has('MONDAY'))!
const office = newOffice()
const absent = withAbsences({ ...plan, office }, MONDAY, [{ date: MONDAY, teacherId: away.id, periods: null }])

describe('covering for absent teachers', () => {
  test('every hour of the absent teacher is a gap, on that weekday only', () => {
    expect(gapsOn({ ...plan, office: absent }, MONDAY)).toHaveLength(hours.get(away.id)!.get('MONDAY')!)
    expect(gapsOn({ ...plan, office: absent }, '2027-01-11')).toEqual([])
    expect(gapsOn({ ...plan, office: absent }, '2027-01-03')).toEqual([])
  })

  test('only people who are free and at school are chosen, and nobody for two lessons at once', () => {
    const three = input.teachers.filter(x => hours.get(x.id)!.has('MONDAY')).slice(0, 3)
    const many = withAbsences({ ...plan, office }, MONDAY, three.map(x => ({ date: MONDAY, teacherId: x.id, periods: null })))
    const filled = withCovers({ ...plan, office: many }, MONDAY)
    expect(filled.covers.length).toBeGreaterThan(0)
    for (const c of filled.covers) {
      expect(three.map(x => x.id)).not.toContain(c.teacherId)
      expect(hours.get(c.teacherId)!.has('MONDAY')).toBe(true)
      expect(plan.lessons.some(l => l.day === 'MONDAY' && teacherOf.get(l.sectionId) === c.teacherId && l.period <= c.period && c.period < l.period + l.duration)).toBe(false)
    }
    expect(new Set(filled.covers.map(c => `${c.period} ${c.teacherId}`)).size).toBe(filled.covers.length)
  })

  test('teachers on supervision come first, then whoever has covered least', () => {
    const [gap] = gapsOn({ ...plan, office: absent }, MONDAY)
    const [first, second] = helpersFor({ ...plan, office: absent }, MONDAY, gap.period)
    const before = { ...absent, covers: [{ date: '2026-12-28', lessonId: 'x', period: 0, teacherId: first.id }] }
    expect(helpersFor({ ...plan, office: before }, MONDAY, gap.period)[0].id).toBe(second.id)
    const onDuty = { ...before, rota: { ...office.rota, shifts: [{ day: 'MONDAY' as const, placeId: office.rota.places[0].id, teacherId: first.id, pinned: true }] } }
    expect(helpersFor({ ...plan, office: onDuty }, MONDAY, gap.period)[0]).toMatchObject({ id: first.id, presence: 'duty', total: 1 })
  })

  test('covers go when the teacher comes after all, and other days stay', () => {
    const [gap] = gapsOn({ ...plan, office: absent }, MONDAY)
    const covered = withCover({ ...absent, covers: [{ date: '2026-12-28', lessonId: 'x', period: 0, teacherId: away.id }] }, MONDAY, gap, input.teachers.at(-1)!.id)
    expect(covered.covers).toHaveLength(2)
    expect(withAbsences({ ...plan, office: covered }, MONDAY, []).covers.map(c => c.date)).toEqual(['2026-12-28'])
    expect(withCover(covered, MONDAY, gap).covers).toHaveLength(1)
  })
})

describe('supervision', () => {
  const rota: Rota = { ...office.rota, places: [{ id: 'a', name: 'A', people: 2 }, { id: 'b', name: 'B', people: 1 }] }
  const turns = (r: Rota) => input.teachers.map(x => r.shifts.filter(s => s.teacherId === x.id).length)

  test('fills every turn, evenly, with people who are there', () => {
    const full = withShifts(plan, rota)
    expect(openShifts(input, full)).toBe(0)
    expect(Math.max(...turns(full))).toBe(1)
    expect(full.shifts.every(s => hours.get(s.teacherId)!.has(s.day))).toBe(true)
    const twice = withShifts(plan, { ...rota, most: 3, places: [{ id: 'a', name: 'A', people: 6 }] })
    expect(openShifts(input, twice)).toBe(0)
    expect([Math.min(...turns(twice)), Math.max(...turns(twice))]).toEqual([1, 2])
  })

  test('finds the cheapest choice of days, also when one has to make way for another', () => {
    const teacher = (id: string) => ({ id, name: id, unavailable: [] })
    const lesson = (teacherId: string, day: 'MONDAY' | 'TUESDAY', duration: number) => ({ id: `${teacherId}${day}`, sectionId: teacherId, groupIds: [], studentCount: 0, duration, day, period: 0, roomId: 'r', pinned: false })
    const small = {
      input: { ...input, grid: { ...input.grid, days: ['MONDAY' as const, 'TUESDAY' as const] }, teachers: [teacher('x'), teacher('y')], sections: ['x', 'y'].map(id => ({ ...input.sections[0], id, teacherId: id })) },
      lessons: [lesson('x', 'MONDAY', 1), lesson('x', 'TUESDAY', 2), lesson('y', 'MONDAY', 2)],
    }
    const found = withShifts(small, { ...rota, places: [{ id: 'b', name: 'B', people: 1 }] })
    expect(found.shifts.map(s => [s.day, s.teacherId])).toEqual([['MONDAY', 'y'], ['TUESDAY', 'x']])
  })

  test('keeps what was chosen by hand and leaves out who is exempt', () => {
    const mine = { day: 'FRIDAY' as const, placeId: 'b', teacherId: input.teachers[0].id, pinned: true }
    const exempt = input.teachers.slice(1, 6).map(x => x.id)
    const made = withShifts(plan, { ...rota, closedTeacherIds: exempt, shifts: [mine] })
    expect(made.shifts).toContainEqual(mine)
    expect(made.shifts.filter(s => s.teacherId === mine.teacherId)).toHaveLength(1)
    expect(made.shifts.some(s => exempt.includes(s.teacherId))).toBe(false)
  })
})

test('the summary adds up', () => {
  const { rooms, teachers, inUse } = summarize(plan)
  const total = plan.lessons.reduce((sum, l) => sum + l.duration, 0)
  expect(teachers.reduce((sum, x) => sum + x.hours, 0)).toBe(total)
  expect(rooms.reduce((sum, r) => sum + r.hours, 0)).toBe(total)
  expect(inUse.flat().reduce((a, b) => a + b, 0)).toBe(total)
})

test('backups carry all of it, refuse damaged ones, and deleted teachers leave no traces', () => {
  const full = { ...withCovers({ ...plan, office: absent }, MONDAY), rota: withShifts(plan, office.rota) }
  const bytes = (value: unknown) => new TextEncoder().encode(writeBackup([{ ...plan, office: value as typeof full }]))
  expect(readBackup(bytes(full))[0].office).toEqual(full)
  for (const damage of [{ rota: 1 }, { covers: [{}] }, { absences: [{ date: 'x', teacherId: 'y', periods: null }] }]) expect(() => readBackup(bytes({ ...full, ...damage }))).toThrow('bozulmuş')
  const tidy = tidyOffice({ ...input, teachers: input.teachers.slice(1) }, full)
  expect(JSON.stringify([tidy.absences, tidy.covers, tidy.rota.shifts])).not.toContain(`"${input.teachers[0].id}"`)
})
