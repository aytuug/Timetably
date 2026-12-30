import type { Lesson, PlanInput, Slot } from '../types'
import { fitsDay, groupLimit, teacherLimit, weightOf } from './evaluate'
import type { Problem } from './lessons'

/** One unit of hard cost. Costs are single numbers, so comparing them compares the hard part first. */
export const HARD = 2 ** 32

export type Reason = 'NO_TIME' | 'NO_ROOM'

/** Some lesson cannot go anywhere, whatever the solver does; the input has to change. */
export class ImpossibleLessonError extends Error {
  constructor(
    readonly code: Reason,
    readonly sectionId: string,
  ) {
    super(`${code}: ${sectionId}`)
  }
}

/**
 * The problem as flat arrays, because the solver tries hundreds of thousands of moves a second.
 *
 * All possible starts of all lessons are numbered in one row, and so are all possible rooms. A solution has two genes
 * per lesson: gene 2i is the number of lesson i's start, gene 2i + 1 the number of its room.
 */
export class Placements {
  readonly count: number
  /** Lesson i may use the starts numbered from firstStart[i] up to firstStart[i + 1]; likewise rooms. */
  private readonly firstStart: Int32Array
  private readonly firstRoom: Int32Array
  private readonly startSlot: Slot[] = []
  private readonly roomIdOf: string[] = []

  private readonly day: Int32Array
  /** Bit p is set when a lesson starting here occupies period p. */
  private readonly mask: Int32Array
  private readonly startCost: Float64Array
  private readonly room: Int32Array
  private readonly roomCost: Float64Array

  /** For each pair of lessons: cost of overlapping in time, apart from the room, and of being on the same day. */
  private readonly overlapCost: Float64Array
  private readonly sameDayCost: Float64Array
  private readonly roomConflict: number

  /** Teachers and student groups alike: whoever would sit idle in a gap. */
  private readonly attendeesOf: Int32Array[]
  private readonly lessonsOf: Int32Array[]
  private readonly gapCost: Float64Array
  /** Their limits: hours a day, and days a week. */
  private readonly mostHours: Float64Array
  private readonly extraHourCost: Float64Array
  private readonly mostDays: Float64Array
  private readonly extraDayCost: number
  private readonly startBySlot: Int32Array
  private readonly slots: number
  private readonly periods: number

  constructor(
    private readonly input: PlanInput,
    private readonly problem: Problem,
    current: Lesson[] = [],
    /** What it costs to give a lesson another time, or another room, than it has in `current`. */
    changeCost = 0,
  ) {
    const { lessons, groups } = problem
    const { grid } = input
    const n = lessons.length
    this.count = n
    this.periods = grid.periods.length
    this.slots = grid.days.length * this.periods
    const cost = (rule: string) => {
      const weight = weightOf(input, rule)
      return weight.hard * HARD + weight.soft
    }
    const sections = new Map(input.sections.map(s => [s.id, s]))
    const teachers = new Map(input.teachers.map(t => [t.id, t]))
    const roomIndex = new Map(input.rooms.map((r, i) => [r.id, i]))
    const pins = new Map(input.pins.map(p => [p.lessonId, p]))
    const places = new Map(current.map(l => [l.id, l]))

    const day: number[] = []
    const mask: number[] = []
    const startCost: number[] = []
    const room: number[] = []
    const roomCost: number[] = []
    this.firstStart = new Int32Array(n + 1)
    this.firstRoom = new Int32Array(n + 1)
    this.startBySlot = new Int32Array(n * this.slots).fill(-1)

    lessons.forEach((lesson, i) => {
      const section = sections.get(lesson.sectionId)!
      const away = teachers.get(section.teacherId)!.unavailable
      const during = (slots: Slot[], slot: Slot) =>
        slots.filter(a => a.day === slot.day && a.period >= slot.period && a.period < slot.period + lesson.duration).length
      const awayDuring = (slot: Slot) => during(away, slot)
      const closedDuring = (slot: Slot) => during(section.unavailable ?? [], slot)
      let starts: Slot[] = grid.days
        .flatMap(d => grid.periods.map((_, period) => ({ day: d, period })))
        .filter(slot => fitsDay(input, slot.period, lesson.duration) && !awayDuring(slot) && !closedDuring(slot))
      let rooms = input.rooms.filter(r => r.type === section.roomType && r.capacity >= lesson.studentCount)
      if (!starts.length) throw new ImpossibleLessonError('NO_TIME', section.id)
      if (!rooms.length) throw new ImpossibleLessonError('NO_ROOM', section.id)

      // A lesson may stay where someone put it by hand, even against the rules; a pinned one has no other choice.
      const pin = pins.get(lesson.id)
      const old = places.get(lesson.id)
      const place = pin ?? old
      if (pin) starts = rooms = []
      if (place) {
        if (!starts.some(s => s.day === place.day && s.period === place.period)) {
          starts = [...starts, { day: place.day, period: place.period }]
        }
        if (!rooms.some(r => r.id === place.roomId)) rooms = [...rooms, input.rooms[roomIndex.get(place.roomId)!]]
      }
      for (const slot of starts) {
        const d = grid.days.indexOf(slot.day)
        this.startBySlot[i * this.slots + d * this.periods + slot.period] = day.length
        this.startSlot.push(slot)
        day.push(d)
        mask.push(((1 << lesson.duration) - 1) << slot.period)
        startCost.push(
          awayDuring(slot) * cost('Teacher unavailable') +
            closedDuring(slot) * cost('Section unavailable') +
            (fitsDay(input, slot.period, lesson.duration) ? 0 : cost('Block fits day')) +
            (old && (old.day !== slot.day || old.period !== slot.period) ? changeCost : 0),
        )
      }
      for (const r of rooms) {
        this.roomIdOf.push(r.id)
        room.push(roomIndex.get(r.id)!)
        roomCost.push(
          (lesson.studentCount > r.capacity ? cost('Room capacity') : 0) +
            (r.type !== section.roomType ? cost('Room type') : 0) +
            (section.preferredRoomId && section.preferredRoomId !== r.id ? cost('Preferred room') : 0) +
            (old && old.roomId !== r.id ? changeCost : 0),
        )
      }
      this.firstStart[i + 1] = day.length
      this.firstRoom[i + 1] = room.length
    })
    this.day = Int32Array.from(day)
    this.mask = Int32Array.from(mask)
    this.startCost = Float64Array.from(startCost)
    this.room = Int32Array.from(room)
    this.roomCost = Float64Array.from(roomCost)

    this.roomConflict = cost('Room conflict')
    this.overlapCost = new Float64Array(n * n)
    this.sameDayCost = new Float64Array(n * n)
    const teacherOf = lessons.map(l => sections.get(l.sectionId)!.teacherId)
    const groupSets = lessons.map(l => new Set(l.groupIds))
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < i; j++) {
        const overlap =
          (teacherOf[i] === teacherOf[j] ? cost('Teacher conflict') : 0) +
          (lessons[i].groupIds.some(g => groupSets[j].has(g)) ? cost('Student group conflict') : 0)
        this.overlapCost[i * n + j] = this.overlapCost[j * n + i] = overlap
        const sameDay = lessons[i].sectionId === lessons[j].sectionId ? cost('Same section same day') : 0
        this.sameDayCost[i * n + j] = this.sameDayCost[j * n + i] = sameDay
      }
    }

    const attendees = new Map<string, number>()
    input.teachers.forEach(t => attendees.set('t' + t.id, attendees.size))
    groups.forEach(g => attendees.set('g' + g.id, attendees.size))
    this.gapCost = Float64Array.from([
      ...input.teachers.map(() => cost('Teacher gaps')),
      ...groups.map(g => cost('Student gaps') * g.size),
    ])
    this.mostHours = Float64Array.from([...input.teachers.map(t => teacherLimit(input, t)), ...groups.map(() => groupLimit(input))])
    this.extraHourCost = Float64Array.from([
      ...input.teachers.map(() => cost('Teacher daily hours')),
      ...groups.map(() => cost('Group daily hours')),
    ])
    this.mostDays = Float64Array.from([
      ...input.teachers.map(t => (t.freeDays ? grid.days.length - t.freeDays : Infinity)),
      ...groups.map(() => Infinity),
    ])
    this.extraDayCost = cost('Teacher free days')
    this.attendeesOf = lessons.map((l, i) =>
      Int32Array.from([attendees.get('t' + teacherOf[i])!, ...l.groupIds.map(g => attendees.get('g' + g)!)]))
    const attended: number[][] = Array.from(this.gapCost, () => [])
    this.attendeesOf.forEach((list, i) => list.forEach(a => attended[a].push(i)))
    this.lessonsOf = attended.map(list => Int32Array.from(list))
  }

  randomGenes(random: () => number): Int32Array {
    return Int32Array.from({ length: 2 * this.count }, (_, gene) =>
      gene % 2 ? this.randomRoom(gene >> 1, random) : this.randomStart(gene >> 1, random))
  }

  randomStart(i: number, random: () => number): number {
    const first = this.firstStart[i]
    return first + Math.floor(random() * (this.firstStart[i + 1] - first))
  }

  randomRoom(i: number, random: () => number): number {
    const first = this.firstRoom[i]
    return first + Math.floor(random() * (this.firstRoom[i + 1] - first))
  }

  /** The start that puts lesson i where the given start puts another lesson, or -1 if it may not go there. */
  sameSlot(i: number, start: number): number {
    return this.startBySlot[i * this.slots + this.day[start] * this.periods + this.startSlot[start].period]
  }

  /** The genes of a timetable. Lessons it does not contain keep the genes they have in `genes`. */
  genesOf(lessons: Lesson[], genes = this.randomGenes(() => 0)): Int32Array {
    const byId = new Map(lessons.map(l => [l.id, l]))
    this.problem.lessons.forEach(({ id }, i) => {
      const lesson = byId.get(id)
      if (!lesson) return
      const slot = this.input.grid.days.indexOf(lesson.day) * this.periods + lesson.period
      // A pin made after the timetable outranks it, so an unknown place falls back to the only one there is.
      const start = this.startBySlot[i * this.slots + slot]
      genes[2 * i] = start < 0 ? this.firstStart[i] : start
      const room = this.roomIdOf.indexOf(lesson.roomId, this.firstRoom[i])
      genes[2 * i + 1] = room < 0 || room >= this.firstRoom[i + 1] ? this.firstRoom[i] : room
    })
    return genes
  }

  lessonsFrom(genes: Int32Array): Lesson[] {
    const pinned = new Set(this.input.pins.map(p => p.lessonId))
    return this.problem.lessons.map((lesson, i) => ({
      ...lesson,
      ...this.startSlot[genes[2 * i]],
      roomId: this.roomIdOf[genes[2 * i + 1]],
      pinned: pinned.has(lesson.id),
    }))
  }

  cost(genes: Int32Array): number {
    let cost = 0
    for (let i = 0; i < this.count; i++) cost += this.placeCost(genes, i, i)
    for (let a = 0; a < this.gapCost.length; a++) {
      for (let day = 0; day < this.input.grid.days.length; day++) cost += this.dayCost(genes, a, day)
      cost += this.daysCost(genes, a)
    }
    return cost
  }

  /** Moves one lesson and returns how much the total cost changed, without counting everything again. */
  move(genes: Int32Array, i: number, start: number, room: number): number {
    const oldStart = genes[2 * i]
    const n = this.count
    let before = this.placeCost(genes, i, n)
    if (oldStart !== start) before += this.daysAround(genes, i, this.day[oldStart], this.day[start])
    genes[2 * i] = start
    genes[2 * i + 1] = room
    let after = this.placeCost(genes, i, n)
    if (oldStart !== start) after += this.daysAround(genes, i, this.day[oldStart], this.day[start])
    return after - before
  }

  /** Lesson i's own cost plus its clashes with the lessons before number `others`. */
  private placeCost(genes: Int32Array, i: number, others: number): number {
    const { day, mask, room, overlapCost, sameDayCost, roomConflict } = this
    const start = genes[2 * i]
    const myDay = day[start]
    const myMask = mask[start]
    const myRoom = room[genes[2 * i + 1]]
    const row = i * this.count
    let cost = this.startCost[start] + this.roomCost[genes[2 * i + 1]]
    for (let j = 0; j < others; j++) {
      const other = genes[2 * j]
      if (day[other] !== myDay || j === i) continue
      cost += sameDayCost[row + j]
      if ((mask[other] & myMask) !== 0) {
        cost += overlapCost[row + j]
        if (room[genes[2 * j + 1]] === myRoom) cost += roomConflict
      }
    }
    return cost
  }

  private daysAround(genes: Int32Array, i: number, day: number, otherDay: number): number {
    const attendees = this.attendeesOf[i]
    let cost = 0
    for (let k = 0; k < attendees.length; k++) {
      cost += this.dayCost(genes, attendees[k], day)
      if (otherDay !== day) cost += this.dayCost(genes, attendees[k], otherDay) + this.daysCost(genes, attendees[k])
    }
    return cost
  }

  /** What too many days cost. */
  private daysCost(genes: Int32Array, attendee: number): number {
    const most = this.mostDays[attendee]
    if (most === Infinity) return 0
    const lessons = this.lessonsOf[attendee]
    let days = 0
    for (let k = 0; k < lessons.length; k++) days |= 1 << this.day[genes[2 * lessons[k]]]
    return Math.max(0, bits(days) - most) * this.extraDayCost
  }

  /** What gaps and too many hours cost on one day. */
  private dayCost(genes: Int32Array, attendee: number, onDay: number): number {
    const { day, mask } = this
    const lessons = this.lessonsOf[attendee]
    let busy = 0
    for (let k = 0; k < lessons.length; k++) {
      const start = genes[2 * lessons[k]]
      if (day[start] === onDay) busy |= mask[start]
    }
    if (busy === 0) return 0
    const most = this.mostHours[attendee]
    const excess = most === Infinity ? 0 : Math.max(0, bits(busy) - most) * this.extraHourCost[attendee]
    // Shift out the free periods before the first lesson; what is left must be all ones to have no gaps.
    let rest = busy >>> (31 - Math.clz32(busy & -busy))
    if ((rest & (rest + 1)) === 0) return excess
    let idle = 32 - Math.clz32(rest)
    for (; rest !== 0; rest &= rest - 1) idle--
    return excess + idle * this.gapCost[attendee]
  }
}

/** How many bits are set. */
function bits(mask: number): number {
  let count = 0
  for (; mask !== 0; mask &= mask - 1) count++
  return count
}
