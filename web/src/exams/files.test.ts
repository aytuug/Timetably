// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { readBackup, writeBackup } from '../backup'
import { examWorkbook } from '../excel/exams'
import { readWorkbook } from '../excel/workbook'
import university from '../samples/university.json'
import type { PlanInput } from '../types'
import { newExamPlan } from './exams'
import { withDuties } from './duties'
import { solveExams } from './solve'

const input = university as PlanInput
const fresh = newExamPlan(input, new Date('2026-12-30T10:00:00Z'))
const plan = { ...fresh, exams: fresh.exams.map((e, i) => (i ? e : { ...e, minutes: 60 })) }
const solved = withDuties(input, { ...plan, places: solveExams(input, plan, { milliseconds: 1500, repair: false }).places }, true)
const bytes = (value: unknown) => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value))

test('backups carry the exams, and refuse damaged ones', () => {
  const backup = { input, lessons: [], exams: solved }
  expect(readBackup(bytes(writeBackup([backup])))).toEqual([backup])
  expect(readBackup(bytes(writeBackup([{ input, lessons: [] }])))[0].exams).toBeUndefined()
  for (const damage of [
    { from: 'x' }, { dates: ['2027-13-45'] }, { sessions: [{}] }, { seating: 0 }, { perDay: 'two' }, { invigilation: { perRoom: 1 } }, { duties: [{ examId: 1 }] }, { exams: [...plan.exams, plan.exams[0]] },
    { places: [{ ...solved.places[0], pinned: 1 }] }, { places: [solved.places[0], solved.places[0]] },
  ]) {
    expect(() => readBackup(bytes(writeBackup([{ input, lessons: [], exams: { ...solved, ...damage } as typeof solved }])))).toThrow('bozulmuş')
  }
})

test('the workbook lists every exam in order, and again for groups and rooms', () => {
  const [list, groups, rooms, duties] = readWorkbook(examWorkbook(input, solved))
  expect([list.name, groups.name, rooms.name, duties.name]).toEqual(['Sınavlar', 'Gruplar', 'Salonlar', 'Gözetmenler'])
  const header = [...list.rows].find(([, r]) => r.get(0) === 'Tarih')![0]
  expect([...list.rows.keys()].filter(n => n > header)).toHaveLength(plan.exams.length)
  expect(list.rows.get(header + 1)!.get(0)).toMatch(/^18 Ocak/)
  const lines = (sheet: typeof list) => [...sheet.rows.values()].filter(r => /^\d\d:\d\d$/.test(String(r.get(1)))).length
  expect(lines(rooms)).toBe(solved.places.flatMap(p => p.roomIds).length)
  expect(lines(duties)).toBe(solved.duties!.length)
  expect(lines(groups)).toBeGreaterThan(plan.exams.length)
})
