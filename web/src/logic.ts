import { DAYS } from './labels'
import { t } from './language'
import { fitsDay, groupLimit, teacherLimit, weightOf } from './solver/evaluate'
import type { Day, Grid, Lesson, PlanInput, Room, Section, Slot, Timetable } from './types'

export const newId = () => crypto.randomUUID().slice(0, 8)

const overlaps = (a: Lesson, day: Day, period: number, duration: number) =>
  a.day === day && a.period < period + duration && period < a.period + a.duration

/** Hard rules that putting the lesson there would break, for hints before it is actually moved. */
export function brokenRules(
  input: PlanInput,
  timetable: Timetable,
  lesson: Lesson,
  day: Day,
  period: number,
  roomId: string,
): string[] {
  const broken: string[] = []
  const end = period + lesson.duration
  if (!fitsDay(input, period, lesson.duration)) broken.push('Block fits day')

  const sections = new Map(input.sections.map(s => [s.id, s]))
  const section = sections.get(lesson.sectionId)
  const teacher = input.teachers.find(t => t.id === section?.teacherId)
  if (teacher?.unavailable.some(s => s.day === day && s.period >= period && s.period < end)) {
    broken.push('Teacher unavailable')
  }
  if (section?.unavailable?.some(s => s.day === day && s.period >= period && s.period < end)) broken.push('Section unavailable')
  const others = timetable.lessons.filter(l => l.id !== lesson.id && overlaps(l, day, period, lesson.duration))
  if (others.some(l => sections.get(l.sectionId)?.teacherId === section?.teacherId)) broken.push('Teacher conflict')
  if (others.some(l => l.groupIds.some(g => lesson.groupIds.includes(g)))) broken.push('Student group conflict')
  if (others.some(l => l.roomId === roomId)) broken.push('Room conflict')
  // The days as they would be, for the rules about them that are mandatory.
  const rest = timetable.lessons.filter(l => l.id !== lesson.id)
  const hours = (mine: (l: Lesson) => boolean) => {
    const busy = new Set(Array.from({ length: lesson.duration }, (_, i) => period + i))
    for (const l of rest) if (l.day === day && mine(l)) for (let p = l.period; p < l.period + l.duration; p++) busy.add(p)
    return busy.size
  }
  const mandatory = (rule: string) => weightOf(input, rule).hard > 0
  if (teacher) {
    const own = (l: Lesson) => sections.get(l.sectionId)?.teacherId === teacher.id
    if (mandatory('Teacher daily hours') && hours(own) > teacherLimit(input, teacher)) broken.push('Teacher daily hours')
    const days = new Set([day, ...rest.filter(own).map(l => l.day)]).size
    if (teacher.freeDays && mandatory('Teacher free days') && days > input.grid.days.length - teacher.freeDays) broken.push('Teacher free days')
  }
  if (groupLimit(input) < Infinity && mandatory('Group daily hours')
    && lesson.groupIds.some(id => hours(l => l.groupIds.includes(id)) > groupLimit(input))) broken.push('Group daily hours')
  return broken
}

export const suitableRooms = (rooms: Room[], section: Section, students: number) =>
  rooms.filter(r => r.type === section.roomType && r.capacity >= students)

/** The lesson's own room if it is free then, else another suitable one that is, else its own after all. */
export function roomFor(input: PlanInput, timetable: Timetable, lesson: Lesson, day: Day, period: number): string {
  const section = input.sections.find(s => s.id === lesson.sectionId)!
  const candidates = [
    lesson.roomId,
    ...(section.preferredRoomId ? [section.preferredRoomId] : []),
    ...suitableRooms(input.rooms, section, lesson.studentCount).map(r => r.id),
  ]
  return (
    candidates.find(id => !brokenRules(input, timetable, lesson, day, period, id).includes('Room conflict')) ??
    lesson.roomId
  )
}

/** One stretch of a day, from one period up to another, in which the same lessons go on. */
export type Stretch = { from: number; to: number; lessons: Lesson[] }

/** Divides a day into stretches. Free periods are a stretch each, and clashing lessons share one. */
export function stretchesOf(lessons: Lesson[], day: Day, periods: number): Stretch[] {
  const at = (period: number) => lessons.filter(l => l.day === day && l.period <= period && period < l.period + l.duration)
  const same = (a: Lesson[], b: Lesson[]) => a.length === b.length && a.every((l, i) => l === b[i])
  const result: Stretch[] = []
  for (let from = 0, to; from < periods; from = to) {
    const here = at(from)
    to = from + 1
    while (here.length && to < periods && same(at(to), here)) to++
    result.push({ from, to, lessons: here })
  }
  return result
}

export type Placed = { lesson: Lesson; lane: number; lanes: number }

/** Clashing lessons of one day are shown side by side: each gets a lane of its own. */
export function sideBySide(lessons: Lesson[]): Placed[] {
  const sorted = [...lessons].sort((a, b) => a.period - b.period || a.id.localeCompare(b.id))
  const result: Placed[] = []
  let cluster: Placed[] = []
  let laneEnds: number[] = []
  const close = () => {
    for (const placed of cluster) placed.lanes = laneEnds.length
    result.push(...cluster)
    cluster = []
    laneEnds = []
  }
  for (const lesson of sorted) {
    if (laneEnds.every(end => end <= lesson.period)) close()
    let lane = laneEnds.findIndex(end => end <= lesson.period)
    if (lane < 0) lane = laneEnds.length
    laneEnds[lane] = lesson.period + lesson.duration
    cluster.push({ lesson, lane, lanes: 1 })
  }
  close()
  return result
}

/** Drops leftovers of things deleted in the editor, which nothing could be done with. */
export function withoutLeftovers(input: PlanInput): PlanInput {
  const sectionIds = new Set(input.sections.map(s => s.id))
  const roomIds = new Set(input.rooms.map(r => r.id))
  const groupIds = new Set(input.groups.map(g => g.id))
  const lessonIds = new Set(input.sections.flatMap(s => s.meetings.map((_, i) => `${s.id}#${i + 1}`)))
  const inWeek = (day: Day, period: number) => input.grid.days.includes(day) && period < input.grid.periods.length
  return {
    ...input,
    grid: { ...input.grid, breakAfter: input.grid.breakAfter.filter(p => p < input.grid.periods.length - 1) },
    teachers: input.teachers.map(t => ({ ...t, unavailable: t.unavailable.filter(s => inWeek(s.day, s.period)) })),
    sections: input.sections.map(s => ({
      ...s,
      preferredRoomId: s.preferredRoomId && roomIds.has(s.preferredRoomId) ? s.preferredRoomId : null,
      groupIds: s.groupIds.filter(id => groupIds.has(id)),
      ...(s.unavailable && { unavailable: s.unavailable.filter(x => inWeek(x.day, x.period)) }),
    })),
    enrollments: input.enrollments.filter(e => sectionIds.has(e.sectionId)),
    pins: input.pins.filter(p => lessonIds.has(p.lessonId) && roomIds.has(p.roomId) && inWeek(p.day, p.period)),
  }
}

/**
 * Data read from Excel knows things by name only. Whatever has the same name in the plan keeps its id, so that the
 * timetable and pinned lessons survive; so do the rule weights, which the workbook does not contain.
 */
export function mergeImported(imported: PlanInput, plan: PlanInput): PlanInput {
  const keepIds = (fresh: { id: string; name: string }[], old: { id: string; name: string }[]) => {
    const left = [...old]
    return new Map(
      fresh.map(x => {
        const i = left.findIndex(y => y.name === x.name)
        return [x.id, i < 0 ? newId() : left.splice(i, 1)[0].id]
      }),
    )
  }
  // Workbooks from before these columns existed say nothing about them, which is not the same as leaving them empty.
  const oldTeachers = new Map(plan.teachers.map(({ id, maxHours, freeDays }) => [id, { maxHours, freeDays }]))
  const oldSections = new Map(plan.sections.map(({ id, unavailable }) => [id, { unavailable }]))
  const teachers = keepIds(imported.teachers, plan.teachers)
  const rooms = keepIds(imported.rooms, plan.rooms)
  const groups = keepIds(imported.groups, plan.groups)
  const sections = keepIds(imported.sections, plan.sections)
  return {
    ...imported,
    limits: { ...plan.limits, ...imported.limits },
    teachers: imported.teachers.map(t => ({ ...oldTeachers.get(teachers.get(t.id)!), ...t, id: teachers.get(t.id)! })),
    rooms: imported.rooms.map(r => ({ ...r, id: rooms.get(r.id)! })),
    groups: imported.groups.map(g => ({ ...g, id: groups.get(g.id)! })),
    sections: imported.sections.map(s => ({
      ...oldSections.get(sections.get(s.id)!),
      ...s,
      id: sections.get(s.id)!,
      teacherId: teachers.get(s.teacherId)!,
      preferredRoomId: s.preferredRoomId && rooms.get(s.preferredRoomId)!,
      groupIds: s.groupIds.map(id => groups.get(id)!),
    })),
    enrollments: imported.enrollments.map(e => ({ ...e, sectionId: sections.get(e.sectionId)! })),
    weights: plan.weights,
    pins: plan.pins,
  }
}

/** What still has to be filled in before the plan can be saved, in the user's words. */
export function missing(input: PlanInput): string[] {
  const problems: string[] = []
  if (!input.name.trim()) problems.push(t('Planın adı boş.', 'The plan has no name.'))
  if (!input.grid.days.length) problems.push(t('En az bir gün seç.', 'Choose at least one day.'))
  if (!input.grid.periods.length) problems.push(t('En az bir ders saati ekle.', 'Add at least one period.'))
  input.grid.periods.forEach((p, i) => {
    if (!p.start || !p.end || p.start >= p.end) problems.push(t(`${i + 1}. ders saatinin bitişi başlangıcından sonra olmalı.`, `Period ${i + 1} has to end after it starts.`))
    else if (i > 0 && p.start < input.grid.periods[i - 1].end) problems.push(t(`${i + 1}. ders saati bir öncekiyle çakışıyor.`, `Period ${i + 1} overlaps the one before.`))
  })
  const nameless = (list: { name: string }[], what: string) => {
    if (list.some(x => !x.name.trim())) problems.push(t(`Adı boş ${what} var.`, `There is a ${what} without a name.`))
  }
  nameless(input.teachers, t('öğretmen', 'teacher'))
  nameless(input.rooms, t('mekân', 'room'))
  nameless(input.groups, t('grup', 'group'))
  nameless(input.sections, t('ders', 'lesson'))
  for (const r of input.rooms) if (!(r.capacity >= 1)) problems.push(t(`“${r.name}”: kapasite en az 1 olmalı.`, `“${r.name}”: the capacity has to be at least 1.`))
  for (const g of input.groups) if (!(g.size >= 1)) problems.push(t(`“${g.name}”: öğrenci sayısı en az 1 olmalı.`, `“${g.name}”: the number of students has to be at least 1.`))
  const limits = [input.limits?.teacherHours, input.limits?.groupHours, ...input.teachers.map(t => t.maxHours)]
  if (limits.some(n => n != null && !(n >= 1))) problems.push(t('Günlük saat sınırı en az 1 olmalı ya da boş kalmalı.', 'A daily limit has to be at least 1 or left empty.'))
  const teacherIds = new Set(input.teachers.map(t => t.id))
  for (const s of input.sections) {
    if (!teacherIds.has(s.teacherId)) problems.push(t(`“${s.name}”: öğretmen seç.`, `“${s.name}”: choose a teacher.`))
    if (!s.meetings.length) problems.push(t(`“${s.name}”: haftalık saatleri yaz, örneğin 2+2+1.`, `“${s.name}”: enter the weekly hours, for example 2+2+1.`))
  }
  return problems
}

/** "2+2+1" to [2, 2, 1]; anything else to an empty list. */
export function parseMeetings(text: string): number[] {
  const parts = text.split(/[+,\s]+/).filter(Boolean)
  return parts.every(p => /^\d{1,2}$/.test(p) && +p >= 1 && +p <= 24) ? parts.map(Number) : []
}

export const time = (text: string) => text.slice(0, 5)

export const span = (grid: Grid, period: number, duration: number) =>
  `${time(grid.periods[period].start)}–${time(grid.periods[Math.min(period + duration, grid.periods.length) - 1].end)}`

/** "Pazartesi 1-4; Cuma 7; Salı", counting periods from one; a day on its own is the whole day. */
export function unavailableText(input: PlanInput, slots: Slot[]): string {
  const count = input.grid.periods.length
  return input.grid.days.flatMap(day => {
    const away = input.grid.periods.map((_, period) => slots.some(s => s.day === day && s.period === period))
    if (away.every(Boolean)) return DAYS[day]
    const parts: string[] = []
    for (let from = 0; from < count; from++) {
      if (!away[from]) continue
      let to = from
      while (away[to + 1]) to++
      parts.push(`${DAYS[day]} ${from + 1}${to > from ? `-${to + 1}` : ''}`)
      from = to
    }
    return parts
  }).join('; ')
}

/** A stable colour per section. */
export function hue(text: string): number {
  let hash = 0
  for (const char of text) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return (hash * 137) % 360
}

export const EMPTY_PLAN: PlanInput = {
  name: t('Yeni plan', 'New plan'),
  grid: {
    days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'],
    periods: [9, 10, 11, 12, 14, 15, 16, 17].map(h => {
      const hour = String(h).padStart(2, '0')
      return { start: `${hour}:00`, end: `${hour}:50` }
    }),
    breakAfter: [3],
  },
  rooms: [],
  teachers: [],
  groups: [],
  sections: [],
  enrollments: [],
  weights: {},
  pins: [],
}
