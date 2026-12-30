import { count, lower, t } from '../language'
import { lessonsOf } from '../solver/lessons'
import { randomNumbers } from '../solver/solve'
import type { PlanInput } from '../types'
import { seatsIn, timing, type ExamPlan } from './exams'

/** Who sits where in each exam. Only settings are stored: the same data always gives the same seats. */

/** `groupId` is empty where the students of a lesson come from its enrollments. */
export type Student = { id: string; name: string; groupId: string }
export type Hall = {
  /** Spreads all exams of a session over all of its rooms, so that neighbours write different ones. */
  mix: boolean
  /** Seats next to each other, unless the room has its own number. */
  columns: number
  roomColumns: Record<string, number>
  /** May be empty; groups without a list get numbers instead of names. */
  students: Student[]
}
export const NO_HALL: Hall = { mix: true, columns: 6, roomColumns: {}, students: [] }
export const MOST_COLUMNS = 20

export type Sitter = { id: string; name: string; group: string; examId: string }
export type Room = {
  key: string
  date: string
  session: number
  roomId: string
  columns: number
  /** From the front row, left to right; undefined if empty. */
  seats: (Sitter | undefined)[]
  /** Pairs side by side with the same exam. */
  close: number
}
export type Seating = { rooms: Room[]; standing: Sitter[] }

/** Everybody who sits each exam. */
export function sittersOf(input: PlanInput, plan: ExamPlan): Map<string, Sitter[]> {
  const students = plan.hall?.students ?? []
  if (input.enrollments.length) {
    const names = new Map(students.map(s => [s.id, s.name]))
    const bySection = new Map<string, string[]>()
    for (const { studentId, sectionId } of input.enrollments) {
      if (!bySection.has(sectionId)) bySection.set(sectionId, [])
      bySection.get(sectionId)!.push(studentId)
    }
    return new Map(plan.exams.map(e => [e.id, [...new Set(e.sectionIds.flatMap(id => bySection.get(id) ?? []))].map(id => ({ id, name: names.get(id) ?? '', group: '', examId: e.id }))]))
  }
  const { groups, lessons } = lessonsOf(input)
  const groupsOf = new Map(lessons.map(l => [l.sectionId, l.groupIds]))
  const members = new Map(groups.map(g => {
    const own = students.filter(s => s.groupId === g.id)
    return [g.id, own.length
      ? own.map(s => ({ id: s.id, name: s.name, group: g.name }))
      : Array.from({ length: g.size }, (_, i) => ({ id: String(i + 1), name: '', group: g.name }))]
  }))
  return new Map(plan.exams.map(e => [e.id,
    [...new Set(e.sectionIds.flatMap(id => groupsOf.get(id) ?? []))].flatMap(id => members.get(id)!.map(m => ({ ...m, examId: e.id })))]))
}

/** Seats everyone in the exams of one session, or of all of them. */
export function seat(input: PlanInput, plan: ExamPlan, at?: { date: string; session: number }): Seating {
  const hall = plan.hall ?? NO_HALL
  const clock = timing(plan)
  const sitters = sittersOf(input, plan)
  const capacity = new Map(input.rooms.map(r => [r.id, r.capacity]))
  // Only exams that keep their rooms equally long can share them.
  const pools = new Map<string, { date: string; session: number; roomIds: string[]; sitters: Sitter[][] }>()
  for (const p of plan.places) {
    if (at && (p.date !== at.date || p.session !== at.session)) continue
    const key = `${p.date} ${p.session} ${hall.mix ? clock.last(p) : p.examId}`
    const pool = pools.get(key) ?? { date: p.date, session: p.session, roomIds: [], sitters: [] }
    pool.roomIds.push(...p.roomIds.filter(id => !pool.roomIds.includes(id)))
    pool.sitters.push(sitters.get(p.examId)!)
    pools.set(key, pool)
  }
  const seating: Seating = { rooms: [], standing: [] }
  for (const { date, session, roomIds, sitters } of pools.values()) {
    const random = randomNumbers(hash(`${date} ${session} ${roomIds.join()}`))
    const waiting = sitters.map(list => shuffled(list, random))
    const total = waiting.reduce((sum, list) => sum + list.length, 0)
    // As full as the settings say; if that is not enough, as full as it gets.
    const planned = roomIds.map(id => seatsIn(plan, capacity.get(id)!))
    const limits = total <= sum(planned) ? planned : roomIds.map(id => capacity.get(id)!)
    let [left, room] = [Math.min(total, sum(limits)), sum(limits)]
    roomIds.forEach((roomId, i) => {
      const size = room ? Math.min(limits[i], Math.ceil((left * limits[i]) / room)) : 0
      left -= size
      room -= limits[i]
      const columns = Math.min(hall.roomColumns[roomId] ?? hall.columns, capacity.get(roomId)!)
      seating.rooms.push({ key: `${date} ${session} ${roomId}`, date, session, roomId, columns, ...arrange(share(waiting, size), capacity.get(roomId)!, columns, random) })
    })
    seating.standing.push(...waiting.flat())
  }
  const names = input.rooms.map(r => r.id)
  seating.rooms.sort((a, b) => a.date.localeCompare(b.date) || a.session - b.session || names.indexOf(a.roomId) - names.indexOf(b.roomId))
  return seating
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

function hash(text: string) {
  let value = 7
  for (let i = 0; i < text.length; i++) value = (Math.imul(value, 31) + text.charCodeAt(i)) | 0
  return value
}

function shuffled<T>(list: T[], random: () => number): T[] {
  const result = [...list]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Takes so many people away from those waiting, from each exam in proportion. */
function share(waiting: Sitter[][], size: number): Sitter[] {
  const taken: Sitter[] = []
  for (; size > taken.length;) {
    const all = sum(waiting.map(list => list.length))
    const wanted = size - taken.length
    const parts = waiting.map(list => Math.floor((wanted * list.length) / all))
    // What rounding leaves over goes to the exams with the most people waiting, one each.
    if (!sum(parts)) waiting.map((list, i) => ({ i, n: list.length })).sort((a, b) => b.n - a.n).slice(0, wanted).forEach(({ i, n }) => (parts[i] = Math.min(1, n)))
    waiting.forEach((list, i) => taken.push(...list.splice(0, parts[i])))
  }
  return taken
}

/** What it costs if two people sit side by side, or one behind the other. */
const SAME_EXAM = [30, 6]
const SAME_GROUP = [4, 1]
const ANYBODY = [2, 0]

/** Starts with every other seat and then swaps seats as long as that puts neighbours further apart. */
function arrange(people: Sitter[], capacity: number, columns: number, random: () => number): Pick<Room, 'seats' | 'close'> {
  const seats: Room['seats'] = Array.from({ length: capacity }, () => undefined)
  const apart = (i: number) => (Math.floor(i / columns) + (i % columns)) % 2
  const order = seats.map((_, i) => i).sort((a, b) => apart(a) - apart(b) || a - b)
  people.forEach((p, i) => (seats[order[i]] = p))
  const pair = (a: number, b: number, way: 0 | 1) => {
    const [x, y] = [seats[a], seats[b]]
    if (!x || !y) return 0
    return x.examId === y.examId ? SAME_EXAM[way] : x.group && x.group === y.group ? SAME_GROUP[way] : ANYBODY[way]
  }
  const around = (i: number) =>
    (i % columns ? pair(i - 1, i, 0) : 0) + (i % columns < columns - 1 && i + 1 < capacity ? pair(i, i + 1, 0) : 0)
    + (i >= columns ? pair(i - columns, i, 1) : 0) + (i + columns < capacity ? pair(i, i + columns, 1) : 0)
  for (let step = 0; step < Math.min(60_000, 300 * capacity); step++) {
    const [a, b] = [Math.floor(random() * capacity), Math.floor(random() * capacity)]
    if (a === b || (!seats[a] && !seats[b])) continue
    const before = around(a) + around(b)
    if (!before) continue
    ;[seats[a], seats[b]] = [seats[b], seats[a]]
    if (around(a) + around(b) > before) [seats[a], seats[b]] = [seats[b], seats[a]]
  }
  let close = 0
  seats.forEach((s, i) => { if (s && i % columns && seats[i - 1]?.examId === s.examId) close++ })
  return { seats, close }
}

/** Reads lines as copied from a spreadsheet: number, name and, for schools, group. */
export function readStudents(input: PlanInput, text: string): { students: Student[]; problems: string[] } {
  const students: Student[] = []
  const problems: string[] = []
  const known = new Set<string>()
  const enrolled = new Set(input.enrollments.map(e => e.studentId))
  const groups = new Map(input.groups.map(g => [lower(g.name.trim()), g.id]))
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return
    const [id = '', name = '', group = ''] = line.split(/[\t;]/).map(x => x.trim())
    const groupId = enrolled.size ? '' : groups.get(lower(group))
    // A heading above the list is no student.
    if (!students.length && !problems.length && !/\d/.test(id) && (enrolled.size ? !enrolled.has(id) : groupId === undefined)) return
    const where = t(`${i + 1}. satır`, `Line ${i + 1}`)
    if (!id || !name) problems.push(t(`${where}: numara ve ad gerekli.`, `${where}: a number and a name are needed.`))
    else if (known.has(id)) problems.push(t(`${where}: ${id} numarası iki kez var.`, `${where}: number ${id} is there twice.`))
    else if (groupId === undefined) problems.push(group ? t(`${where}: “${group}” adında bir grup yok.`, `${where}: there is no group called “${group}”.`) : t(`${where}: grup yazılmamış.`, `${where}: the group is missing.`))
    else if (enrolled.size && !enrolled.has(id)) problems.push(t(`${where}: ${id} numaralı öğrencinin ders kaydı yok.`, `${where}: student ${id} is not enrolled in anything.`))
    else {
      known.add(id)
      students.push({ id, name, groupId })
    }
  })
  return { students, problems }
}

export const writeStudents = (input: PlanInput, students: Student[]) => {
  const names = new Map(input.groups.map(g => [g.id, g.name]))
  return students.map(s => [s.id, s.name, ...(s.groupId ? [names.get(s.groupId)] : [])].join('\t')).join('\n')
}

/** Groups whose list and whose size on the data tab differ. */
export const wrongSizes = (input: PlanInput, students: Student[]) => input.enrollments.length ? [] : input.groups.flatMap(g => {
  const listed = students.filter(s => s.groupId === g.id).length
  return listed && listed !== g.size ? [t(`${g.name}: listede ${listed}, Veriler sekmesinde ${g.size} öğrenci var.`, `${g.name}: ${count(listed, 'student')} on the list, ${g.size} on the Data tab.`)] : []
})
