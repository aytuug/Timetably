// @vitest-environment jsdom
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, test } from 'vitest'
import { lessonsOf } from '../solver/lessons'
import { evaluate } from '../solver/evaluate'
import highSchool from '../samples/high-school.json'
import university from '../samples/university.json'
import { FileError } from '../files'
import type { Lesson, PlanInput } from '../types'
import { dataWorkbook, readDataWorkbook, templateWorkbook } from './data'
import { timetableWorkbook } from './timetable'
import { columnName, readWorkbook, writeWorkbook } from './workbook'

type Edit = [sheet: string, cell: string, value: string | number]

/** The template with some cells replaced, the way Excel would store them. */
function edited(...edits: Edit[]): Uint8Array {
  const files = unzipSync(templateWorkbook())
  const names = readWorkbook(templateWorkbook()).map(s => s.name)
  for (const [sheet, cell, value] of edits) {
    const path = `xl/worksheets/sheet${names.indexOf(sheet) + 1}.xml`
    const xml = strFromU8(files[path])
    const content = typeof value === 'number' ? `<c r="${cell}"><v>${value}</v></c>` : `<c r="${cell}" t="str"><v>${value}</v></c>`
    const old = new RegExp(`<c r="${cell}"[^>]*?(/>|>.*?</c>)`, 's')
    const row = cell.replace(/\D/g, '')
    files[path] = strToU8(old.test(xml) ? xml.replace(old, content) : xml.replace('</sheetData>', `<row r="${row}">${content}</row></sheetData>`))
  }
  return zipSync(files)
}
const problems = (data: Uint8Array) => {
  try {
    readDataWorkbook(data)
  } catch (e) {
    if (e instanceof FileError) return e.problems
    throw e
  }
  return []
}

describe.each([['high school', highSchool as PlanInput], ['university', university as PlanInput]])('%s', (_, input) => {
  test('data survives the trip through Excel', () => {
    // Names become ids, and rule weights and pins are left out.
    const once = readDataWorkbook(dataWorkbook(input))
    expect(readDataWorkbook(dataWorkbook(once))).toEqual(once)
    expect(once.grid.days).toEqual(input.grid.days)
    expect(once.grid.breakAfter).toEqual(input.grid.breakAfter)
    expect(once.sections.map(s => [s.name, s.meetings])).toEqual(input.sections.map(s => [s.name, s.meetings]))
    const sorted = (p: PlanInput) => p.teachers.map(t => t.unavailable.map(s => s.day + s.period).sort())
    expect(sorted(once)).toEqual(sorted(input))
    expect(lessonsOf(once).lessons.map(l => l.studentCount)).toEqual(lessonsOf(input).lessons.map(l => l.studentCount))
  })
})

test('the template can be imported as it is', () => {
  const input = readDataWorkbook(templateWorkbook())
  expect(input).toMatchObject({ name: 'Örnek Okul', grid: { breakAfter: [3] } })
  expect(lessonsOf(input).lessons).toHaveLength(4)
})

test('tolerates what people and Excel do to cells', () => {
  const input = readDataWorkbook(edited(
    ['Saatler', 'A2', 9 / 24], ['Saatler', 'B2', '9.50'],
    ['Dersler', 'B2', '  ayşe   YILMAZ '], ['Dersler', 'F2', '9-A Kızlar, 9-A Erkekler'], ['Dersler', 'C3', 2],
    ['Dersler', 'A12', '  '], ['Öğretmenler', 'B3', 'SALI, cuma 7 - 8'],
  ))
  expect(input.grid.periods[0]).toEqual({ start: '09:00', end: '09:50' })
  expect(input.sections).toHaveLength(2)
  expect(input.sections[0]).toMatchObject({ teacherId: 'Ayşe Yılmaz', groupIds: ['9-A Kızlar', '9-A Erkekler'] })
  expect(input.sections[1].meetings).toEqual([2])
  expect(input.teachers[1].unavailable).toHaveLength(8 + 2)
})

test('reports every mistake with its row', () => {
  expect(problems(edited(
    ['Öğretmenler', 'A3', 'AYŞE YILMAZ'], ['Öğretmenler', 'B2', 'Pzt 1; Cuma 9'], ['Mekânlar', 'C2', 'otuz'],
    ['Dersler', 'C2', 2.1], ['Dersler', 'F2', '9-A Kızlar; 9-C'], ['Dersler', 'D3', 'Salon'], ['Saatler', 'A3', '25:00'],
  ))).toEqual([
    'Saatler, 3. satır: “25:00” bir saat değil. 09:00 gibi yaz.',
    'Öğretmenler, 2. satır: “Pzt 1” anlaşılmadı. “Pazartesi 1-4; Cuma 7; Salı” gibi yaz.',
    expect.stringContaining('Öğretmenler, 2. satır: “Cuma 9”: ders saatleri 1 ile'),
    'Öğretmenler, 3. satır: “AYŞE YILMAZ” bu sayfada ikinci kez geçiyor.',
    'Mekânlar, 2. satır: “Kapasite” pozitif bir tam sayı olmalı, “otuz” değil.',
    'Dersler, 2. satır: “2,1” anlaşılmadı. Haftalık saatleri 2+2+1 gibi yaz.',
    'Dersler, 2. satır: “9-C” Gruplar sayfasında yok.',
    'Dersler, 3. satır: “Mehmet Demir” Öğretmenler sayfasında yok.',
    expect.stringContaining('Dersler, 3. satır: “Salon” bir mekân türü değil.'),
  ])
})

test('refuses other files', () => {
  expect(problems(strToU8('not a workbook'))).toEqual([expect.stringContaining('Dosya okunamadı')])
  expect(problems(writeWorkbook([{ name: 'Sayfa1', widths: [10], rows: [] }]))).toContain('“Dersler” sayfası yok. Şablondaki sayfa adlarını değiştirme.')
})

test('lessons may share a name unless students enroll in them', () => {
  expect(readDataWorkbook(edited(['Dersler', 'A3', '9-A Matematik'])).sections.map(s => s.id)).toEqual(['9-A Matematik', '9-A Matematik (2)'])
  expect(problems(edited(['Dersler', 'A3', '9-A Matematik'], ['Öğrenci kayıtları', 'A2', 101], ['Öğrenci kayıtları', 'B2', '9-A Matematik'])))
    .toContain('Öğrenci kayıtları, 2. satır: “9-A Matematik” adında birden çok ders var; Dersler sayfasında adlarını ayır.')
})

test('the timetable shows long lessons as one cell and clashing ones together', () => {
  const input = readDataWorkbook(templateWorkbook())
  const problem = lessonsOf(input)
  const lessons: Lesson[] = problem.lessons.map((l, i) => ({
    ...l, day: i ? 'FRIDAY' : 'MONDAY', period: 0, roomId: input.rooms[0].id, pinned: false,
  }))
  const file = timetableWorkbook(input, evaluate(input, problem, lessons))
  const [list, groups] = readWorkbook(file)
  expect(list.rows.get(1)!.get(0)).toContain('DİKKAT')
  expect([...list.rows.get(3)!.values()].slice(0, 6)).toEqual(['Pazartesi', '09:00', '10:50', '9-A Matematik', 'Ayşe Yılmaz', '9-A Dersliği'])
  expect(groups.rows.get(1)!.get(0)).toBe('9-A Kızlar')
  expect(groups.rows.get(3)!.get(5)).toMatch(/Matematik[^]*---[^]*Beden/)
  expect(strFromU8(unzipSync(file)['xl/worksheets/sheet2.xml'])).toContain('<mergeCell ref="B3:B4"/>')
})

test('odd text cannot damage a file', () => {
  const value = `<b>&"'\u0001\n=1+1 İğ😀`
  const [sheet] = readWorkbook(writeWorkbook([{ name: `A & 'B'`, widths: [10], rows: [[{ value }], [undefined, { value: 1.5 }]] }]))
  expect(sheet.name).toBe(`A & 'B'`)
  expect(sheet.rows.get(1)!.get(0)).toBe(value.replace('\u0001', ''))
  expect(sheet.rows.get(2)!.get(1)).toBe(1.5)
  expect([0, 25, 26, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA'])
})
