import { MOST_ALTERNATIVES } from './alternatives'
import { MOST_DAYS, MOST_MINUTES, tidyExams, type ExamPlan } from './exams/exams'
import { MOST_COLUMNS } from './exams/seating'
import { FileError } from './files'
import { t } from './language'
import { ADJUSTABLE_RULES, ALL_DAYS, ROOM_TYPES } from './labels'
import { tidyOffice, type Office } from './manage/office'
import { missing, withoutLeftovers } from './logic'
import { carryOver, carryOverAll, type Plan } from './plan'
import type { Day, Lesson, PlanInput, RoomType } from './types'

/** Complete plans in a file: unlike the Excel workbook it also has the timetable, pinned lessons and rule weights. */

const FORMAT = 'timetably'
const VERSION = 1

export type Restored = Pick<Plan, 'input' | 'lessons' | 'exams' | 'alternatives' | 'variant' | 'office'>

export const writeBackup = (plans: Restored[]) =>
  JSON.stringify({ format: FORMAT, version: VERSION, plans: plans.map(({ input, lessons, exams, alternatives, variant, office }) => ({ input, lessons, exams, alternatives, variant, office })) })

/** Takes nothing in the file for granted: anything odd in a stored plan would break the page each time it is opened. */
export function readBackup(data: Uint8Array): Restored[] {
  let file
  try {
    file = JSON.parse(new TextDecoder().decode(data))
  } catch {
    throw new FileError([t('Bu bir Timetably yedeği değil.', 'This is not a Timetably backup.')])
  }
  if (file?.format !== FORMAT) throw new FileError([t('Bu bir Timetably yedeği değil.', 'This is not a Timetably backup.')])
  if (file.version !== VERSION) throw new FileError([t('Bu yedek sitenin daha yeni bir sürümüyle alınmış. Sayfayı yenileyip tekrar dene.', 'This backup was made with a newer version of the site. Reload the page and try again.')])
  try {
    return list(file.plans, plan => {
      const input = readInput(plan.input)
      return {
        input,
        lessons: carryOver(input, list(plan.lessons, readPlace) as Lesson[]),
        ...(plan.exams !== undefined && { exams: tidyExams(input, readExams(plan.exams)) }),
        ...readAlternatives(input, plan),
        ...(plan.office !== undefined && { office: tidyOffice(input, readOffice(plan.office)) }),
      }
    })
  } catch (e) {
    if (e instanceof Damaged) throw new FileError([t('Yedek dosyası bozulmuş ya da elle değiştirilmiş.', 'The backup file is damaged or was changed by hand.')])
    throw e
  }
}

class Damaged extends Error {}

type Json = Record<string, unknown>

function check(condition: unknown): asserts condition {
  if (!condition) throw new Damaged()
}

function list<T>(value: unknown, read: (item: any) => T): T[] {
  check(Array.isArray(value))
  return value.map(item => {
    check(item !== null && item !== undefined)
    return read(item)
  })
}

function text(value: unknown): string {
  check(typeof value === 'string')
  return value
}

function whole(value: unknown, min: number, max: number): number {
  check(Number.isInteger(value) && (value as number) >= min && (value as number) <= max)
  return value as number
}

function day(value: unknown): Day {
  check(ALL_DAYS.includes(value as Day))
  return value as Day
}

function roomType(value: unknown): RoomType {
  check(typeof value === 'string' && Object.hasOwn(ROOM_TYPES, value))
  return value as RoomType
}

const MOST_PERIODS = 24
const readSlot = (s: Json) => ({ day: day(s.day), period: whole(s.period, 0, MOST_PERIODS - 1) })
/** Of a lesson or a pin. The rest of a lesson follows from the input. */
const readPlace = (p: Json) => ({ ...readSlot(p), id: text(p.id ?? p.lessonId), roomId: text(p.roomId) })

/** Backups made before a field existed do not have it. */
const optional = (key: string, value: unknown, min: number, max: number) =>
  value === undefined ? {} : { [key]: value === null ? null : whole(value, min, max) }

function readLimits(raw: Json) {
  check(raw && typeof raw === 'object')
  return { ...optional('teacherHours', raw.teacherHours, 1, MOST_PERIODS), ...optional('groupHours', raw.groupHours, 1, MOST_PERIODS) }
}

function date(value: unknown): string {
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)))
  return value
}

function readOffice(raw: Json): Office {
  const rota = raw?.rota as Json
  check(rota)
  const places = list(rota.places, p => ({ id: text(p.id), name: text(p.name), people: whole(p.people, 1, 10) }))
  check(new Set(places.map(p => p.id)).size === places.length)
  return {
    absences: list(raw.absences, a => ({ date: date(a.date), teacherId: text(a.teacherId), periods: a.periods === null ? null : list(a.periods, p => whole(p, 0, MOST_PERIODS - 1)) })),
    covers: list(raw.covers, c => ({ date: date(c.date), lessonId: text(c.lessonId), period: whole(c.period, 0, MOST_PERIODS - 1), teacherId: text(c.teacherId) })),
    rota: {
      places,
      closedTeacherIds: list(rota.closedTeacherIds, text),
      most: whole(rota.most, 1, 7),
      shifts: list(rota.shifts, s => {
        check(typeof s.pinned === 'boolean')
        return { day: day(s.day), placeId: text(s.placeId), teacherId: text(s.teacherId), pinned: s.pinned }
      }),
    },
  }
}

function readAlternatives(input: PlanInput, raw: Json): Pick<Plan, 'alternatives' | 'variant'> {
  if (raw.alternatives === undefined) return {}
  const variant = text(raw.variant)
  const alternatives = list(raw.alternatives, a => ({
    name: text(a.name),
    lessons: list(a.lessons, l => {
      check(typeof l.pinned === 'boolean')
      return { ...readPlace(l), pinned: l.pinned }
    }) as Lesson[],
  }))
  const names = [variant, ...alternatives.map(a => a.name)]
  check(names.length <= MOST_ALTERNATIVES && new Set(names).size === names.length && names.every(n => /^[A-F]$/.test(n)))
  return { variant, alternatives: carryOverAll(input, alternatives) }
}

function readExams(raw: Json): ExamPlan {
  check(raw && typeof raw === 'object')
  const plan: ExamPlan = {
    from: date(raw.from),
    to: date(raw.to),
    dates: [...new Set(list(raw.dates, date))].sort(),
    sessions: list(raw.sessions, s => ({ start: text(s.start), end: text(s.end) })),
    closedRoomIds: list(raw.closedRoomIds, text),
    seating: whole(raw.seating, 1, 100),
    perDay: whole(raw.perDay, 1, MOST_PERIODS),
    exams: list(raw.exams, e => ({
      id: text(e.id), name: text(e.name), sectionIds: list(e.sectionIds, text), ...(e.minutes !== undefined && { minutes: whole(e.minutes, 1, MOST_MINUTES) }),
    })),
    places: list(raw.places, p => {
      check(typeof p.pinned === 'boolean')
      return {
        examId: text(p.examId), date: date(p.date), session: whole(p.session, 0, MOST_PERIODS),
        roomIds: [...new Set(list(p.roomIds, text))], pinned: p.pinned,
      }
    }),
  }
  if (raw.invigilation !== undefined) {
    const { perRoom, own, hours, closedTeacherIds } = raw.invigilation as Json
    check((own === 'any' || own === 'prefer' || own === 'avoid') && typeof hours === 'boolean')
    plan.invigilation = { perRoom: whole(perRoom, 0, 5), own, hours, closedTeacherIds: list(closedTeacherIds, text) }
  }
  if (raw.duties !== undefined) {
    plan.duties = list(raw.duties, d => {
      check(typeof d.pinned === 'boolean')
      return { examId: text(d.examId), roomId: text(d.roomId), teacherId: text(d.teacherId), pinned: d.pinned }
    })
  }
  if (raw.hall !== undefined) {
    const { mix, columns, roomColumns, students } = raw.hall as Json
    check(typeof mix === 'boolean' && roomColumns && typeof roomColumns === 'object')
    plan.hall = {
      mix,
      columns: whole(columns, 1, MOST_COLUMNS),
      roomColumns: Object.fromEntries(Object.entries(roomColumns).map(([id, n]) => [id, whole(n, 1, MOST_COLUMNS)])),
      students: list(students, s => ({ id: text(s.id), name: text(s.name), groupId: text(s.groupId) })),
    }
    check(new Set(plan.hall.students.map(s => s.id)).size === plan.hall.students.length)
  }
  check(plan.sessions.length <= MOST_PERIODS && plan.dates.length <= MOST_DAYS)
  check(new Set(plan.exams.map(e => e.id)).size === plan.exams.length)
  check(new Set(plan.places.map(p => p.examId)).size === plan.places.length)
  return plan
}

function readInput(raw: Json): PlanInput {
  check(raw && typeof raw === 'object')
  const grid = raw.grid as Json
  const weights = raw.weights as Record<string, Json>
  check(grid && weights)
  const days = list(grid.days, day)
  const input: PlanInput = {
    name: text(raw.name),
    grid: {
      days: ALL_DAYS.filter(d => days.includes(d)),
      periods: list(grid.periods, p => ({ start: text(p.start), end: text(p.end) })),
      breakAfter: list(grid.breakAfter, p => whole(p, 0, MOST_PERIODS)),
    },
    rooms: list(raw.rooms, r => ({ id: text(r.id), name: text(r.name), capacity: whole(r.capacity, 1, 1e6), type: roomType(r.type) })),
    teachers: list(raw.teachers, t => ({ id: text(t.id), name: text(t.name), unavailable: list(t.unavailable, readSlot),
      ...optional('maxHours', t.maxHours, 1, MOST_PERIODS), ...optional('freeDays', t.freeDays, 0, 7) })),
    groups: list(raw.groups, g => ({ id: text(g.id), name: text(g.name), size: whole(g.size, 1, 1e6) })),
    sections: list(raw.sections, s => ({
      id: text(s.id),
      name: text(s.name),
      teacherId: text(s.teacherId),
      meetings: list(s.meetings, m => whole(m, 1, MOST_PERIODS)),
      roomType: roomType(s.roomType),
      preferredRoomId: s.preferredRoomId === null ? null : text(s.preferredRoomId),
      groupIds: [...new Set(list(s.groupIds, text))],
      ...(s.unavailable !== undefined && { unavailable: list(s.unavailable, readSlot) }),
    })),
    enrollments: list(raw.enrollments, e => ({ studentId: text(e.studentId), sectionId: text(e.sectionId) })),
    ...(raw.limits !== undefined && { limits: readLimits(raw.limits as Json) }),
    weights: Object.fromEntries(ADJUSTABLE_RULES.filter(rule => Object.hasOwn(weights, rule)).map(rule =>
      [rule, { hard: whole(weights[rule].hard, 0, 1), soft: whole(weights[rule].soft, 0, 1000) }])),
    pins: list(raw.pins, readPlace).map(({ id, ...place }) => ({ lessonId: id, ...place })),
  }
  check(input.grid.periods.length <= MOST_PERIODS)
  for (const things of [input.rooms, input.teachers, input.groups, input.sections]) {
    check(new Set(things.map(x => x.id)).size === things.length)
  }
  check(!missing(input).length)
  return withoutLeftovers(input)
}
