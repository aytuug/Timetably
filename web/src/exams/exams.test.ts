import { describe, expect, test } from 'vitest'
import { EMPTY_PLAN } from '../logic'
import highSchool from '../samples/high-school.json'
import university from '../samples/university.json'
import { randomNumbers } from '../solver/solve'
import type { PlanInput } from '../types'
import { checkExams, daysBetween, examObstacles, examProblem, missingForExams, newExamPlan, slotKey, tidyExams, withPlace, withSection, withSharedExams, type ExamPlan } from './exams'
import { withDuties } from './duties'
import { Search, solveExams } from './solve'

const TODAY = new Date('2026-12-30T10:00:00Z')
const school = highSchool as PlanInput
/** Every third exam is long and every other third short. */
const withMinutes = (plan: ExamPlan): ExamPlan => ({ ...plan, exams: plan.exams.map((e, i) => (i % 3 === 2 ? e : { ...e, minutes: i % 3 ? 40 : 150 })) })
const samples: [string, PlanInput, ExamPlan][] = [
  ['high school', school, newExamPlan(school, TODAY)],
  ['high school with shared exams', school, withSharedExams(newExamPlan(school, TODAY))],
  ['high school with exams of any length', school, withMinutes(withSharedExams({ ...newExamPlan(school, TODAY), perDay: 3 }))],
  ['university', university as PlanInput, newExamPlan(university as PlanInput, TODAY)],
]

describe.each(samples)('%s', (_, input, plan) => {
  test('gets a valid exam timetable, and a repair moves little', { timeout: 20_000 }, () => {
    expect(missingForExams(plan, input)).toEqual([])
    expect(examObstacles(input, plan)).toEqual([])
    const { places } = solveExams(input, plan, { milliseconds: 2500, repair: false })
    const solved = withDuties(input, { ...plan, places }, true)
    expect(checkExams(input, solved)).toMatchObject({ valid: true, missing: 0, violations: [] })

    // Put one exam on top of another of the same students, for good.
    const { sittings } = examProblem(input, plan)
    const a = sittings[0]
    const others = new Set(sittings.slice(1).filter(s => s.groupIds.some(g => a.groupIds.includes(g))).map(s => s.id))
    // Not in the last session: a long exam that is pinned there ends too late whatever else is moved.
    const there = places.find(p => others.has(p.examId) && p.session < plan.sessions.length - 1)!
    const moved = withPlace(input, solved, { examId: a.id, date: there.date, session: there.session, pinned: true })
    expect(checkExams(input, moved).violations.map(v => v.rule)).toContain('clash')
    const repaired = withDuties(input, { ...moved, places: solveExams(input, moved, { milliseconds: 2000, repair: true }).places })
    expect(checkExams(input, repaired).valid).toBe(true)
    expect(repaired.places.find(p => p.examId === a.id)).toMatchObject({ date: there.date, session: there.session, pinned: true })
    const changed = repaired.places.filter(p => {
      const old = moved.places.find(x => x.examId === p.examId)!
      return p.date !== old.date || p.session !== old.session
    })
    expect(changed.length).toBeLessThan(plan.exams.length / 4)
  })

  test('a move reports the exact change in cost, and no cost of a hard rule means valid', () => {
    const random = randomNumbers(2)
    const search = new Search(input, plan, false, random)
    let cost = search.cost()
    for (let round = 0; round < 800; round++) {
      cost += search.move(Math.floor(random() * plan.exams.length), Math.floor(random() * search.slots))
      expect(cost).toBe(search.cost())
      if (round % 40 === 0) expect(checkExams(input, withDuties(input, { ...plan, places: search.placesOf(search.slot) })).valid).toBe(cost < 2 ** 32)
    }
  })
})

const section = (id: string, groupIds: string[]) =>
  ({ id, name: id, teacherId: 'T', meetings: [2], roomType: 'CLASSROOM' as const, preferredRoomId: null, groupIds })
const small: PlanInput = {
  ...EMPTY_PLAN,
  rooms: [{ id: 'R', name: 'Salon', capacity: 40, type: 'CLASSROOM' }, { id: 'S', name: 'Küçük', capacity: 20, type: 'CLASSROOM' }],
  teachers: [{ id: 'T', name: 'T', unavailable: [] }],
  groups: [{ id: 'A', name: '9-A', size: 20 }, { id: 'B', name: '9-B', size: 25 }],
  sections: [section('9-A Matematik', ['A']), section('9-B Matematik', ['B']), section('9-A Fizik', ['A']), section('Koro', ['A', 'B'])],
}
const plan: ExamPlan = { ...newExamPlan(small, TODAY), invigilation: undefined, exams: small.sections.map(s => ({ id: s.id, name: s.name, sectionIds: [s.id] })) }
const at = (examId: string, session: number, ...roomIds: string[]) => ({ examId, date: plan.dates[0], session, roomIds, pinned: false })

test('begins on a Monday two weeks from now and leaves weekends out', () => {
  expect([plan.from, plan.to, plan.dates.length]).toEqual(['2027-01-18', '2027-01-29', 10])
  expect(daysBetween('2027-02-27', '2027-03-02')).toEqual(['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02'])
  expect(daysBetween('2027-01-01', '2030-01-01')).toHaveLength(62)
  expect(daysBetween('2027-01-02', '2027-01-01')).toEqual([])
})

test('reports what is wrong', () => {
  const report = (...places: ExamPlan['places']) => checkExams(small, { ...plan, seating: 100, places })
  expect(report(at('9-A Matematik', 0, 'S'), at('9-A Fizik', 0, 'R')).violations).toEqual([
    { rule: 'clash', examIds: ['9-A Fizik', '9-A Matematik'], detail: '“9-A Fizik”, “9-A Matematik”: 20 öğrenci' }])
  expect(report(at('9-A Matematik', 0, 'R'), at('9-B Matematik', 0, 'R')).violations).toMatchObject([{ rule: 'room', detail: 'Salon: “9-A Matematik”, “9-B Matematik”' }])
  expect(report(at('9-B Matematik', 0, 'S')).violations).toMatchObject([{ rule: 'seats', detail: '“9-B Matematik”: 25 öğrenci, 20 yer' }])
  expect(report(at('9-B Matematik', 0)).violations).toMatchObject([{ rule: 'seats' }])
  const three = report(at('9-A Matematik', 0, 'S'), at('9-A Fizik', 1, 'S'), at('Koro', 3, 'R', 'S'))
  expect(three.violations).toMatchObject([{ rule: 'day', detail: '9-A, 18 Ocak Pazartesi: 3 sınav, sınır 2' }])
  expect(three).toMatchObject({ missing: 1, valid: false, sameDay: 20, backToBack: 20 })
})

test('long exams reach into the next session, short ones leave it alone', () => {
  const lasting = (minutes: number) => ({ ...plan, seating: 100, exams: plan.exams.map(e => (e.id === '9-A Matematik' ? { ...e, minutes } : e)) })
  const report = (minutes: number, ...places: ExamPlan['places']) => checkExams(small, { ...lasting(minutes), places })
  const pair = [at('9-A Matematik', 0, 'S'), at('9-A Fizik', 1, 'S')]
  expect(report(120, ...pair)).toMatchObject({ violations: [], backToBack: 20 })
  expect(report(121, ...pair).violations.map(v => v.rule)).toEqual(['clash', 'room'])
  expect(report(121, pair[0], at('9-A Fizik', 2, 'S'))).toMatchObject({ violations: [], backToBack: 20 })
  expect(report(40, at('9-A Matematik', 3, 'S')).violations).toEqual([])
  expect(report(91, at('9-A Matematik', 3, 'S')).violations).toMatchObject([{ rule: 'late', detail: '“9-A Matematik”: 15:30–17:01' }])
  expect(withPlace(small, { ...lasting(150), places: [pair[1]] }, { examId: '9-A Matematik', date: plan.dates[0], session: 0, pinned: true }).places[1].roomIds).toEqual(['R'])
  expect(examObstacles(small, lasting(480))).toEqual([])
  expect(examObstacles(small, lasting(481)).map(o => o.problem)).toEqual([expect.stringContaining('481 dakika')])
  expect(withSharedExams(lasting(60)).exams[0]).toMatchObject({ name: '9. sınıf Matematik', minutes: 60 })
})

test('parallel classes share exams, and a lesson is in one exam only', () => {
  const shared = withSharedExams({ ...plan, places: [at('9-A Matematik', 0, 'S'), at('Koro', 1, 'R')] })
  expect(shared.exams.map(e => [e.name, e.sectionIds.length])).toEqual([['9. sınıf Matematik', 2], ['9-A Fizik', 1], ['Koro', 1]])
  expect(shared.places.map(p => p.examId)).toEqual(['Koro'])
  expect(withSharedExams(shared)).toEqual(shared)
  const joined = withSection(plan, '9-A Fizik', 'Koro', true)
  expect(joined.exams.map(e => e.sectionIds)).toEqual([['9-A Matematik'], ['9-B Matematik'], ['9-A Fizik', 'Koro']])
  expect(withSection(joined, '9-A Fizik', 'Koro', false).exams).toHaveLength(3)
})

test('placing by hand takes rooms that are free and large enough', () => {
  const one = withPlace(small, { ...plan, seating: 100 }, { examId: '9-A Matematik', date: plan.dates[0], session: 0, pinned: true })
  expect(one.places[0].roomIds).toEqual(['S'])
  expect(withPlace(small, one, { examId: '9-B Matematik', date: plan.dates[0], session: 0, pinned: true }).places[1].roomIds).toEqual(['R'])
  expect(withPlace(small, { ...plan, seating: 100 }, { examId: 'Koro', date: plan.dates[0], session: 0, pinned: true }).places[0].roomIds).toEqual(['R', 'S'])
})

test('says what makes a timetable impossible', () => {
  const problems = (change: Partial<ExamPlan>) => examObstacles(small, { ...plan, seating: 100, ...change }).map(o => o.problem)
  expect(problems({})).toEqual([])
  expect(problems({ seating: 50 })).toEqual(['“Koro” sınavına 45 öğrenci giriyor, ama bütün salonlarda toplam 30 yer var.'])
  expect(problems({ dates: plan.dates.slice(0, 1) })).toEqual(['9-A: 3 sınavı var, ama 1 günde en çok 2 sınav yapılabilir.'])
  expect(problems({ dates: plan.dates.slice(0, 1), perDay: 4, sessions: plan.sessions.slice(0, 2) })).toHaveLength(2)
})

test('leftovers of deleted things are dropped', () => {
  const full = { ...plan, closedRoomIds: ['gone'], places: [at('9-A Matematik', 0, 'S', 'gone'), at('Koro', 9, 'R'), at('9-A Fizik', 1, 'R')] }
  const tidy = tidyExams({ ...small, sections: small.sections.slice(0, 2) }, full)
  expect(tidy.exams.map(e => e.id)).toEqual(['9-A Matematik', '9-B Matematik'])
  expect(tidy.places).toEqual([at('9-A Matematik', 0, 'S')])
  expect(tidy.closedRoomIds).toEqual([])
})

test('a long exam pinned to the last session cannot be repaired, and the check says why', () => {
  const base = withMinutes(withSharedExams({ ...newExamPlan(school, TODAY), perDay: 3 }))
  const pinned = withPlace(school, base, { examId: base.exams[0].id, date: base.dates[0], session: 3, pinned: true })
  const { places } = solveExams(school, pinned, { milliseconds: 1500, repair: true })
  expect(checkExams(school, withDuties(school, { ...pinned, places })).violations.map(v => v.rule)).toEqual(['late'])
})

test('nobody watches over a long exam and another one at the same time', () => {
  const base = withMinutes(withSharedExams({ ...newExamPlan(school, TODAY), perDay: 3 }))
  const solved = withDuties(school, { ...base, places: solveExams(school, base, { milliseconds: 2000, repair: false }).places }, true)
  expect(checkExams(school, solved).violations).toEqual([])
  const loads = school.teachers.map(x => solved.duties!.filter(d => d.teacherId === x.id).length)
  expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(2)
})

describe('invigilators', () => {
  const input = school
  const base = withSharedExams(newExamPlan(input, TODAY))
  const solved = { ...base, places: solveExams(input, base, { milliseconds: 1500, repair: false }).places }
  const loads = (p: ExamPlan) => input.teachers.map(x => p.duties!.filter(d => d.teacherId === x.id).length)
  const ownDuties = (p: ExamPlan) => p.duties!.filter(d => p.exams.find(e => e.id === d.examId)!.sectionIds.some(id => input.sections.find(s => s.id === id)!.teacherId === d.teacherId)).length
  const using = (patch: object) => withDuties(input, { ...solved, invigilation: { ...base.invigilation!, ...patch } }, true)

  test('everyone gets the same number of duties, give or take one', () => {
    const plan = using({})
    expect(checkExams(input, plan)).toMatchObject({ valid: true })
    expect(Math.max(...loads(plan)) - Math.min(...loads(plan))).toBeLessThanOrEqual(1)
  })

  test('nobody is on duty when they cannot come, unless that is not to count', () => {
    const away = { ...input, teachers: input.teachers.map(x => ({ ...x, unavailable: input.grid.periods.map((_, period) => ({ day: 'MONDAY' as const, period })) })) }
    const mondays = (p: ExamPlan) => p.duties!.filter(d => new Date(p.places.find(x => x.examId === d.examId)!.date).getUTCDay() === 1).length
    // Nobody can come on Mondays, so each duty then is one that ignores this.
    expect(mondays(withDuties(away, solved, true))).toBe(0)
    expect(mondays(withDuties(away, { ...solved, invigilation: { ...base.invigilation!, hours: false } }, true))).toBeGreaterThan(0)
    const resting = using({ closedTeacherIds: [input.teachers[0].id] })
    expect(loads(resting)[0]).toBe(0)
  })

  test('own exams can be preferred or avoided', () => {
    expect(ownDuties(using({ own: 'avoid' }))).toBe(0)
    expect(ownDuties(using({ own: 'prefer' }))).toBeGreaterThan(ownDuties(using({})))
  })

  test('small changes leave other duties alone, and choices by hand stay', () => {
    const plan = using({})
    const [first] = plan.duties!
    const slotOf = (examId: string) => slotKey(plan.places.find(p => p.examId === examId)!)
    const other = input.teachers.find(x => !plan.duties!.some(d => d.teacherId === x.id && slotOf(d.examId) === slotOf(first.examId)))!
    const chosen = { ...first, teacherId: other.id, pinned: true }
    const changed = withDuties(input, { ...plan, duties: [chosen, ...plan.duties!.slice(1)] })
    expect(changed.duties!.length).toBe(plan.duties!.length)
    expect(changed.duties!.filter(d => !plan.duties!.some(o => JSON.stringify(o) === JSON.stringify(d)))).toEqual([chosen])
    expect(withDuties(input, changed, true).duties).toContainEqual(chosen)
  })

  test('reports rooms that nobody watches, and people in two places', () => {
    const rules = (p: ExamPlan) => new Set(checkExams(input, p).violations.map(v => v.rule))
    expect([...rules({ ...solved, duties: [] })]).toEqual(['duty'])
    const plan = using({})
    expect(rules({ ...plan, duties: plan.duties!.map(d => ({ ...d, teacherId: input.teachers[0].id })) })).toContain('twice')
    expect(examObstacles(input, { ...base, invigilation: { ...base.invigilation!, closedTeacherIds: input.teachers.slice(3).map(x => x.id) } })).toHaveLength(1)
  })
})
