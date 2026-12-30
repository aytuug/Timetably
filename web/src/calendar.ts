import { strToU8, zipSync } from 'fflate'
import { dateOf, daysBetween, isoOf, slotKey, timing, WEEK, type ExamPlace, type ExamPlan } from './exams/exams'
import { fileName } from './files'
import { time } from './logic'
import type { Grid, Lesson } from './types'

/** Calendar files (.ics, RFC 5545), which phones and online calendars can take over. */

export type CalendarEvent = {
  /** The same each time, so that importing a newer file replaces the event instead of adding another. */
  id: string
  title: string
  place: string
  notes: string
  start: string
  end: string
  /** Like 2027-01-18; the later ones are repetitions, a whole number of weeks apart. */
  dates: string[]
}
/** The first and last day of lessons, and a break between them if there is one. */
export type Term = { from: string; to: string; breakFrom: string; breakTo: string }

export const MOST_TERM_DAYS = 366

export function termProblem({ from, to, breakFrom, breakTo }: Term): 'missing' | 'order' | 'long' | 'break' | undefined {
  if (!from || !to) return 'missing'
  if (to < from) return 'order'
  if (dateOf(to).getTime() - dateOf(from).getTime() >= MOST_TERM_DAYS * 24 * 60 * 60 * 1000) return 'long'
  if (!breakFrom !== !breakTo || breakTo < breakFrom) return 'break'
}

type Texts = Pick<CalendarEvent, 'title' | 'place' | 'notes'>

export function lessonEvents(grid: Grid, lessons: Lesson[], term: Term, textsOf: (lesson: Lesson) => Texts): CalendarEvent[] {
  const days = daysBetween(term.from, term.to, MOST_TERM_DAYS).filter(d => !term.breakFrom || d < term.breakFrom || d > term.breakTo)
  return lessons.flatMap(lesson => {
    const dates = days.filter(d => WEEK[dateOf(d).getUTCDay()] === lesson.day)
    const last = Math.min(lesson.period + lesson.duration, grid.periods.length) - 1
    return dates.length ? [{ id: `${term.from}-${lesson.id}`, ...textsOf(lesson), dates, start: grid.periods[lesson.period].start, end: grid.periods[last].end }] : []
  })
}

export const examEvents = (plan: ExamPlan, places: ExamPlace[], kind: string, textsOf: (place: ExamPlace) => Texts): CalendarEvent[] =>
  [...places].sort((a, b) => slotKey(a).localeCompare(slotKey(b))).map(p => ({
    id: `${kind}-${plan.from}-${p.examId}`, ...textsOf(p), dates: [p.date], ...timing(plan).text(p),
  }))

const WEEK_LENGTH = 7 * 24 * 60 * 60 * 1000
const two = (n: number) => String(n).padStart(2, '0')
const stamp = (date: Date) => `${date.toISOString().slice(0, 19).replace(/[-:]/g, '')}`
const at = (date: string, clock: string) => `${date.replaceAll('-', '')}T${time(clock).replace(':', '')}00`
const escape = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')

/** Lines may have 75 bytes; what is longer goes on after a line break and a space. */
function fold(line: string): string {
  let out = ''
  let used = 0
  for (const char of line) {
    const size = strToU8(char).length
    if (used + size > 75) {
      out += '\r\n '
      used = 1
    }
    out += char
    used += size
  }
  return out
}

/** The clock of this computer from one day to another, with every change to and from summer time. */
function timeZone(name: string, from: string, to: string): string[] {
  const HALF_HOUR = 30 * 60 * 1000
  const offsetAt = (ms: number) => -new Date(ms).getTimezoneOffset()
  const text = (offset: number) => `${offset < 0 ? '-' : '+'}${two(Math.floor(Math.abs(offset) / 60))}${two(Math.abs(offset) % 60)}`
  const start = dateOf(from).getTime() - 48 * HALF_HOUR
  const year = dateOf(from).getUTCFullYear()
  const winter = Math.min(offsetAt(Date.UTC(year, 0, 1)), offsetAt(Date.UTC(year, 6, 1)))
  const rule = (begin: string, before: number, after: number) => {
    const kind = after > winter ? 'DAYLIGHT' : 'STANDARD'
    return [`BEGIN:${kind}`, `DTSTART:${begin}`, `TZOFFSETFROM:${text(before)}`, `TZOFFSETTO:${text(after)}`, `END:${kind}`]
  }
  let offset = offsetAt(start)
  const lines = rule('19700101T000000', offset, offset)
  for (let ms = start; ms <= dateOf(to).getTime() + 48 * HALF_HOUR; ms += HALF_HOUR) {
    const next = offsetAt(ms)
    if (next === offset) continue
    lines.push(...rule(stamp(new Date(ms + offset * 60 * 1000)), offset, next))
    offset = next
  }
  return ['BEGIN:VTIMEZONE', `TZID:${name}`, ...lines, 'END:VTIMEZONE']
}

/** Times are those of the time zone in which the file is made. */
export function calendarFile(name: string, events: CalendarEvent[], now = new Date()): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const dates = events.flatMap(e => e.dates).sort()
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Timetably//Timetably//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escape(name)}`,
    ...(dates.length ? timeZone(zone, dates[0], dates.at(-1)!) : []),
    ...events.flatMap(e => {
      const [first, last] = [dateOf(e.dates[0]).getTime(), dateOf(e.dates.at(-1)!).getTime()]
      const weeks = Array.from({ length: Math.round((last - first) / WEEK_LENGTH) + 1 }, (_, i) => isoOf(new Date(first + i * WEEK_LENGTH)))
      return [
        'BEGIN:VEVENT', `UID:${escape(e.id)}@timetably`, `DTSTAMP:${stamp(now)}Z`, `SEQUENCE:${Math.floor(now.getTime() / 60_000)}`,
        `DTSTART;TZID=${zone}:${at(e.dates[0], e.start)}`, `DTEND;TZID=${zone}:${at(e.dates[0], e.end)}`,
        ...(weeks.length > 1 ? [`RRULE:FREQ=WEEKLY;COUNT=${weeks.length}`] : []),
        ...weeks.filter(d => !e.dates.includes(d)).map(d => `EXDATE;TZID=${zone}:${at(d, e.start)}`),
        `SUMMARY:${escape(e.title)}`, `LOCATION:${escape(e.place)}`, ...(e.notes ? [`DESCRIPTION:${escape(e.notes)}`] : []), 'END:VEVENT',
      ]
    }),
    'END:VCALENDAR',
  ]
  return lines.map(l => `${fold(l)}\r\n`).join('')
}

/** One calendar file per person, to pass on to each of them. */
export function calendarZip(calendars: { name: string; content: string }[]): Uint8Array<ArrayBuffer> {
  const files: Record<string, Uint8Array> = {}
  const taken = new Set<string>()
  for (const { name, content } of calendars) {
    let free = fileName(name)
    // Some systems do not tell capital letters from small ones.
    for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${fileName(name)} (${n})`
    taken.add(free.toLowerCase())
    files[`${free}.ics`] = strToU8(content)
  }
  return zipSync(files) as Uint8Array<ArrayBuffer>
}
