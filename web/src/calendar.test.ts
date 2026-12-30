import { strFromU8, unzipSync } from 'fflate'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { calendarFile, calendarZip, examEvents, lessonEvents, termProblem, type Term } from './calendar'
import type { ExamPlan } from './exams/exams'
import type { Grid, Lesson } from './types'

const grid: Grid = { days: ['MONDAY', 'FRIDAY'], breakAfter: [], periods: [{ start: '09:00', end: '09:50' }, { start: '10:00:00', end: '10:50:00' }] }
const lesson = { id: 'l1', sectionId: 's', day: 'FRIDAY', period: 0, duration: 2, roomId: 'r', groupIds: [], studentCount: 1, pinned: false } as Lesson
const term: Term = { from: '2027-03-01', to: '2027-04-16', breakFrom: '', breakTo: '' }
const texts = () => ({ title: 'Matematik', place: 'D1', notes: '' })
const NOW = new Date('2026-12-30T10:00:00Z')
const linesOf = (file: string) => file.replaceAll('\r\n ', '').split('\r\n')

afterEach(() => vi.unstubAllEnvs())

describe('calendar files', () => {
  test('a lesson repeats each week of the term except in the break', () => {
    vi.stubEnv('TZ', 'Europe/Istanbul')
    const [event] = lessonEvents(grid, [lesson], { ...term, breakFrom: '2027-03-15', breakTo: '2027-03-19' }, texts)
    expect(event.dates).toEqual(['2027-03-05', '2027-03-12', '2027-03-26', '2027-04-02', '2027-04-09', '2027-04-16'])
    const lines = linesOf(calendarFile('9-A', [event], NOW))
    expect(lines).toEqual(expect.arrayContaining([
      'DTSTART;TZID=Europe/Istanbul:20270305T090000', 'DTEND;TZID=Europe/Istanbul:20270305T105000',
      'RRULE:FREQ=WEEKLY;COUNT=7', 'EXDATE;TZID=Europe/Istanbul:20270319T090000', 'TZOFFSETTO:+0300',
    ]))
    expect(lines.filter(l => l.startsWith('TZOFFSETTO'))).toHaveLength(1)
  })

  test('a break at the edge shortens the series, and a term without that day has no event', () => {
    expect(lessonEvents(grid, [lesson], { ...term, breakFrom: '2027-03-01', breakTo: '2027-03-07' }, texts)[0].dates[0]).toBe('2027-03-12')
    expect(lessonEvents(grid, [lesson], { ...term, to: '2027-03-03' }, texts)).toEqual([])
  })

  test('changes to summer time are part of the file', () => {
    vi.stubEnv('TZ', 'Europe/Berlin')
    const text = calendarFile('9-A', lessonEvents(grid, [lesson], term, texts), NOW)
    expect(text).toContain('BEGIN:DAYLIGHT\r\nDTSTART:20270328T020000\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nEND:DAYLIGHT')
  })

  test('special characters are escaped and long lines folded', () => {
    const title = `Fizik; Kimya, \\ ${'ğüşiöç'.repeat(20)}`
    const text = calendarFile('x', lessonEvents(grid, [lesson], term, () => ({ title, place: '', notes: 'a\nb' })), NOW)
    expect(Math.max(...text.split('\r\n').map(l => new TextEncoder().encode(l).length))).toBeLessThanOrEqual(75)
    expect(linesOf(text)).toContain(`SUMMARY:Fizik\\; Kimya\\, \\\\ ${'ğüşiöç'.repeat(20)}`)
    expect(linesOf(text)).toContain('DESCRIPTION:a\\nb')
  })

  test('exams come once, in order, and a duty is not the same event as the exam', () => {
    const plan = { from: '2027-01-18', sessions: grid.periods, exams: [{ id: 'e1', name: 'E', sectionIds: [], minutes: 75 }] as ExamPlan['exams'] } as ExamPlan
    const places = ['2027-01-19', '2027-01-18'].map((date, i) => ({ examId: `e${i}`, date, session: 1, roomIds: [], pinned: false }))
    const events = examEvents(plan, places, 'exam', texts)
    expect(events.map(e => e.dates)).toEqual([['2027-01-18'], ['2027-01-19']])
    expect(events.map(e => [e.start, e.end])).toEqual([['10:00', '11:15'], ['10:00', '10:50']])
    expect(calendarFile('x', events, NOW)).not.toContain('RRULE')
    expect(examEvents(plan, places, 'duty', texts)[0].id).not.toBe(events[0].id)
  })

  test('people with the same name each get their file', () => {
    const files = unzipSync(calendarZip([{ name: 'Ali/Can', content: '1' }, { name: 'ali can', content: '2' }]))
    expect(Object.entries(files).map(([name, content]) => [name, strFromU8(content)])).toEqual([['Ali Can.ics', '1'], ['ali can (2).ics', '2']])
  })

  test('tells what is wrong with the dates', () => {
    expect(termProblem(term)).toBeUndefined()
    expect(termProblem({ ...term, to: '' })).toBe('missing')
    expect(termProblem({ ...term, to: '2027-02-01' })).toBe('order')
    expect(termProblem({ ...term, to: '2029-02-01' })).toBe('long')
    expect(termProblem({ ...term, breakFrom: '2027-03-10' })).toBe('break')
  })
})
