// @vitest-environment jsdom
import { expect, test, vi } from 'vitest'
import type { PlanInput } from './types'

/** The modules as the site loads them in one language. */
async function site(language: 'tr' | 'en') {
  vi.resetModules()
  vi.stubGlobal('navigator', { languages: [language === 'tr' ? 'tr-TR' : 'de', 'en'] })
  const [data, workbook, diagnose, labels, logic, english, university, highSchool] = await Promise.all([
    import('./excel/data'), import('./excel/workbook'), import('./diagnose'), import('./labels'), import('./logic'), import('./samples/english'),
    import('./samples/university.json'), import('./samples/high-school.json'),
  ])
  return { ...data, ...workbook, ...diagnose, ...labels, ...logic, ...english, samples: [university.default, highSchool.default] as PlanInput[] }
}
const TURKISH = /[çğışöüÇĞİŞÖÜâ]/

test('the samples are English all through, and nobody shares a name who did not before', async () => {
  const { inEnglish, samples } = await site('en')
  for (const sample of samples) {
    const input = inEnglish(sample)
    expect(JSON.stringify(input)).not.toMatch(/"name":"[^"]*([çğışöüÇĞİŞÖÜâ]|Grup )/)
    for (const list of ['teachers', 'rooms', 'groups', 'sections'] as const) {
      expect(new Set(input[list].map(x => x.name)).size).toBe(new Set(sample[list].map(x => x.name)).size)
    }
    expect(input.sections.map(s => s.id)).toEqual(sample.sections.map(s => s.id))
  }
})

test('Excel files are written in the language of the site and read in either', async () => {
  const tr = await site('tr')
  const en = await site('en')
  const rules = (input: PlanInput): PlanInput => ({
    ...input, limits: { teacherHours: 7, groupHours: 8 },
    teachers: input.teachers.map((t, i) => (i ? t : { ...t, maxHours: 5, freeDays: 1 })),
    sections: input.sections.map((s, i) => (i ? s : { ...s, unavailable: [{ day: 'TUESDAY', period: 2 }] })),
  })
  for (const sample of en.samples.map(rules)) {
    const english = en.dataWorkbook(en.inEnglish(sample))
    expect(en.readWorkbook(english).map(s => s.name)).toEqual(['Help', 'General', 'Periods', 'Teachers', 'Rooms', 'Groups', 'Lessons', 'Enrollments'])
    expect(JSON.stringify(en.readWorkbook(english).map(s => [...s.rows].map(([, cells]) => [...cells.values()])))).not.toMatch(TURKISH)
    expect(tr.readDataWorkbook(english)).toEqual(en.readDataWorkbook(english))
    const turkish = tr.dataWorkbook(sample)
    expect(en.readDataWorkbook(turkish)).toEqual(tr.readDataWorkbook(turkish))
    expect(en.readDataWorkbook(turkish).limits).toEqual(sample.limits)
  }
  expect(en.readDataWorkbook(en.templateWorkbook()).name).toBe('Sample School')
})

test('explains itself in English', async () => {
  const { diagnose, EMPTY_PLAN, missing, RULES, ROOM_TYPES, DAYS, unavailableText } = await site('en')
  const input: PlanInput = {
    ...EMPTY_PLAN,
    teachers: [{ id: 'T', name: 'Ann', unavailable: [], freeDays: 4 }],
    rooms: [{ id: 'R', name: 'R', capacity: 10, type: 'CLASSROOM' }],
    groups: [{ id: 'G', name: '9-A', size: 20 }],
    sections: [
      { id: 'A', name: 'Maths', teacherId: 'T', meetings: [2, 2], roomType: 'CLASSROOM', preferredRoomId: null, groupIds: ['G'] },
      { id: 'B', name: 'PE', teacherId: 'T', meetings: [5], roomType: 'SPORTS_HALL', preferredRoomId: null, groupIds: ['G'] },
    ],
    limits: { teacherHours: 3 },
  }
  const problems = diagnose(input).obstacles.map(o => o.problem)
  expect(problems).toEqual([
    '“Maths” has 20 students, but the largest classroom seats 10.',
    '“PE” needs 5 hours in a row, but no day has a stretch that long.',
    '“PE” needs a room of the type “Sports hall”, but there is none.',
    'Ann must have 4 hours of lessons, but with at most 3 hours a day and 4 free days a week there is room for only 3.',
  ])
  expect(missing({ ...input, name: '', teachers: [] })).toEqual(['The plan has no name.', '“Maths”: choose a teacher.', '“PE”: choose a teacher.'])
  expect(unavailableText(input, [{ day: 'FRIDAY', period: 0 }, { day: 'FRIDAY', period: 1 }])).toBe('Friday 1-2')
  expect(JSON.stringify([RULES, ROOM_TYPES, DAYS])).not.toMatch(TURKISH)
})
