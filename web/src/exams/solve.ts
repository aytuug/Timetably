import { randomNumbers } from '../solver/solve'
import type { PlanInput } from '../types'
import { examProblem, seatsIn, staffAt, takeRooms, timing, type ExamPlace, type ExamPlan, type Seats } from './exams'

export type ExamResult = { places: ExamPlace[]; cost: number }
type Options = {
  milliseconds: number
  seed?: number
  /** Start from the places in the plan and change as few of them as possible. Pinned exams stay in any case. */
  repair: boolean
  onImprovement?: (result: ExamResult) => void
}

const HARD = 2 ** 32
const REPORT_INTERVAL = 300
/** What it costs each student to have two exams on one day, and in addition one right after the other. */
const SAME_DAY = 1
const BACK_TO_BACK = 2
/** Moving an exam that has been announced has to be worth this much. */
const CHANGE = 40

/**
 * Simulated annealing like for the weekly timetable, but over sessions only: which rooms the exams of a session get
 * follows from which exams these are.
 */
export function solveExams(input: PlanInput, plan: ExamPlan, options: Options): ExamResult {
  const random = randomNumbers(options.seed ?? 0)
  const search = new Search(input, plan, options.repair, random)
  const best = search.slot.slice()
  let bestCost = search.cost()
  const hard = 4 * Math.max(25, search.mostStudents)
  const [first, last] = [(hard / 2) * (options.repair ? 0.2 : 1), 1]
  let temperature = first
  const acceptable = (change: number) => {
    if (change <= 0) return true
    const hardPart = Math.round(change / HARD)
    const harm = hardPart * hard + (change - hardPart * HARD)
    return harm <= 0 || random() < Math.exp(-harm / temperature)
  }
  const start = performance.now()
  let reported = start
  let news = false
  let cost = bestCost
  const { movable } = search
  for (let step = 0; bestCost > 0 && movable.length; step++) {
    if (step % 64 === 0) {
      const now = performance.now()
      const progress = (now - start) / options.milliseconds
      if (progress >= 1) break
      temperature = first * (last / first) ** progress
      if (news && now - reported >= REPORT_INTERVAL) {
        options.onImprovement?.({ places: search.placesOf(best), cost: bestCost })
        reported = now
        news = false
      }
    }
    const a = movable[Math.floor(random() * movable.length)]
    const from = search.slot[a]
    let change: number
    let undo: () => void
    if (random() < 0.6) {
      change = search.move(a, Math.floor(random() * search.slots))
      undo = () => search.move(a, from)
    } else {
      const b = movable[Math.floor(random() * movable.length)]
      const to = search.slot[b]
      if (from === to) continue
      change = search.move(a, to) + search.move(b, from)
      undo = () => {
        search.move(b, to)
        search.move(a, from)
      }
    }
    if (!acceptable(change)) {
      undo()
      continue
    }
    cost += change
    if (cost < bestCost) {
      bestCost = cost
      best.set(search.slot)
      news = true
    }
  }
  return { places: search.placesOf(best), cost: bestCost }
}

/** Where every exam is at the moment, and what that costs. A slot is one session of one day, numbered throughout. */
export class Search {
  readonly slots: number
  readonly slot: Int32Array
  /** Exams that are not pinned. */
  readonly movable: number[]
  readonly mostStudents: number
  private readonly perDay: number
  private readonly sessions: number
  private readonly students: number[]
  /** For each exam, the others that share students with it, and how many. */
  private readonly neighbours: { other: number; shared: number }[][]
  private readonly groupsOf: number[][]
  /** Exams for each group and day. */
  private readonly daily: Int32Array
  /** How many more sessions each exam reaches into, and whether it ends too late, by the session it starts in. */
  private readonly reach: number[][]
  private readonly late: boolean[][]
  /** Rooms are handed out for so many slots at a time: for whole days if any exam takes more than one session. */
  private readonly stretch: number
  /** The exams that start in each stretch, and what its rooms cost. */
  private readonly inStretch: number[][]
  private readonly roomCost: Float64Array
  private readonly rooms: Seats[]
  private readonly pinned: Map<number, ExamPlace>
  /** Pinned exams whose rooms are large enough. The others keep their time but get new rooms. */
  private readonly settled: Set<number>
  /** How many rooms can be watched over in each slot. */
  private readonly watched: number[]
  /** Where the exams were before a repair. */
  private readonly before: Int32Array

  constructor(input: PlanInput, private readonly plan: ExamPlan, repair: boolean, random: () => number) {
    const { sittings, groups, rooms } = examProblem(input, plan)
    this.sessions = plan.sessions.length
    this.slots = plan.dates.length * this.sessions
    this.perDay = plan.perDay
    this.rooms = rooms
    this.students = sittings.map(s => s.students)
    this.mostStudents = Math.max(0, ...this.students)
    const groupIndex = new Map(groups.map((g, i) => [g.id, i]))
    this.groupsOf = sittings.map(s => s.groupIds.map(id => groupIndex.get(id)!))
    const shared = sittings.map(() => new Map<number, number>())
    const examsOf = groups.map((): number[] => [])
    this.groupsOf.forEach((own, i) => own.forEach(g => examsOf[g].push(i)))
    examsOf.forEach((exams, g) => {
      for (const a of exams) for (const b of exams) if (a !== b) shared[a].set(b, (shared[a].get(b) ?? 0) + groups[g].size)
    })
    this.neighbours = shared.map(m => [...m].map(([other, n]) => ({ other, shared: n })))

    const index = new Map(sittings.map((s, i) => [s.id, i]))
    const slotOf = (p: ExamPlace) => plan.dates.indexOf(p.date) * this.sessions + p.session
    const clock = timing(plan)
    const bySession = <T>(of: (exam: { examId: string; session: number }) => T) => sittings.map(s => plan.sessions.map((_, session) => of({ examId: s.id, session })))
    this.reach = bySession(exam => clock.last(exam) - exam.session)
    this.late = bySession(clock.late)
    this.stretch = this.reach.some(r => r.some(n => n > 0)) ? this.sessions : 1
    this.pinned = new Map(plan.places.filter(p => p.pinned).map(p => [index.get(p.examId)!, p]))
    const perRoom = plan.invigilation?.perRoom ?? 0
    this.watched = [...staffAt(input, plan).values()].map(ids => (perRoom ? Math.floor(ids.length / perRoom) : Infinity))
    const seats = new Map(input.rooms.map(r => [r.id, seatsIn(plan, r.capacity)]))
    this.settled = new Set([...this.pinned].filter(([i, p]) =>
      p.roomIds.length && p.roomIds.reduce((sum, id) => sum + seats.get(id)!, 0) >= this.students[i]).map(([i]) => i))
    this.before = new Int32Array(sittings.length).fill(-1)
    if (repair) for (const p of plan.places) if (!p.pinned) this.before[index.get(p.examId)!] = slotOf(p)
    this.slot = Int32Array.from(sittings, (_, i) => {
      const pin = this.pinned.get(i)
      return pin ? slotOf(pin) : this.before[i] >= 0 ? this.before[i] : Math.floor(random() * this.slots)
    })
    this.movable = sittings.map((_, i) => i).filter(i => !this.pinned.has(i))
    this.daily = new Int32Array(groups.length * plan.dates.length)
    this.inStretch = Array.from({ length: this.slots / this.stretch }, () => [])
    this.slot.forEach((s, i) => {
      this.inStretch[this.stretchOf(s)].push(i)
      for (const g of this.groupsOf[i]) this.daily[g * plan.dates.length + this.dayOf(s)]++
    })
    this.roomCost = Float64Array.from(this.inStretch, (_, s) => this.costOfRooms(s))
  }

  private dayOf(slot: number) {
    return Math.floor(slot / this.sessions)
  }

  private stretchOf(slot: number) {
    return Math.floor(slot / this.stretch)
  }

  /** From scratch, for the start and for tests. */
  cost(): number {
    let cost = this.roomCost.reduce((a, b) => a + b, 0)
    for (let i = 0; i < this.slot.length; i++) cost += this.costOfNeighbours(i) / 2 + this.costOfTime(i)
    for (const n of this.daily) cost += Math.max(0, n - this.perDay) * HARD
    return cost
  }

  /** @returns the change in cost */
  move(i: number, to: number): number {
    const from = this.slot[i]
    if (from === to) return 0
    let change = -this.costOfNeighbours(i) - this.costOfTime(i)
    this.slot[i] = to
    change += this.costOfNeighbours(i) + this.costOfTime(i)
    const [oldDay, newDay] = [this.dayOf(from), this.dayOf(to)]
    if (oldDay !== newDay) {
      const days = this.plan.dates.length
      for (const g of this.groupsOf[i]) {
        if (this.daily[g * days + oldDay]-- > this.perDay) change -= HARD
        if (++this.daily[g * days + newDay] > this.perDay) change += HARD
      }
    }
    const [left, entered] = [this.stretchOf(from), this.stretchOf(to)]
    if (left !== entered) {
      const old = this.inStretch[left]
      old.splice(old.indexOf(i), 1)
      this.inStretch[entered].push(i)
    }
    for (const s of left === entered ? [left] : [left, entered]) {
      change -= this.roomCost[s]
      change += this.roomCost[s] = this.costOfRooms(s)
    }
    return change
  }

  /** What its own time costs, whatever the others do. */
  private costOfTime(i: number) {
    const late = this.late[i][this.slot[i] % this.sessions] ? HARD : 0
    return late + (this.before[i] >= 0 && this.before[i] !== this.slot[i] ? CHANGE : 0)
  }

  /** The last slot it reaches into. */
  private endOf(i: number, slot: number) {
    return slot + this.reach[i][slot % this.sessions]
  }

  private costOfNeighbours(i: number): number {
    const here = this.slot[i]
    const end = this.endOf(i, here)
    const day = this.dayOf(here)
    let cost = 0
    for (const { other, shared } of this.neighbours[i]) {
      const there = this.slot[other]
      if (this.dayOf(there) !== day) continue
      const thereEnd = this.endOf(other, there)
      if (there <= end && here <= thereEnd) cost += HARD + shared
      else cost += shared * (there === end + 1 || here === thereEnd + 1 ? SAME_DAY + BACK_TO_BACK : SAME_DAY)
    }
    return cost
  }

  private costOfRooms(stretch: number): number {
    let cost = 0
    const first = stretch * this.stretch
    const used = new Int32Array(this.stretch)
    for (const { exam, standing, roomIds } of this.seat(this.inStretch[stretch], this.slot)) {
      if (standing > 0) cost += HARD + standing
      for (let s = this.slot[exam]; s <= this.endOf(exam, this.slot[exam]); s++) used[s - first] += roomIds.length
    }
    for (let i = 0; i < used.length; i++) cost += Math.max(0, used[i] - this.watched[first + i]) * HARD
    return cost
  }

  /** Hands out the rooms of one stretch: to the longest exams first, as they are the hardest to fit in, then to the largest. */
  private seat(exams: number[], slots: Int32Array): { exam: number; roomIds: string[]; standing: number }[] {
    const taken = new Map<number, Set<string>>()
    const take = (exam: number, roomIds: string[]) => {
      for (let s = slots[exam]; s <= this.endOf(exam, slots[exam]); s++) {
        if (!taken.has(s)) taken.set(s, new Set())
        for (const id of roomIds) taken.get(s)!.add(id)
      }
    }
    const isFree = (exam: number, roomId: string) => {
      for (let s = slots[exam]; s <= this.endOf(exam, slots[exam]); s++) if (taken.get(s)?.has(roomId)) return false
      return true
    }
    const reach = (exam: number) => this.reach[exam][slots[exam] % this.sessions]
    const settled = exams.filter(i => this.settled.has(i)).map(exam => ({ exam, roomIds: this.pinned.get(exam)!.roomIds, standing: 0 }))
    for (const { exam, roomIds } of settled) take(exam, roomIds)
    const others = exams.filter(i => !this.settled.has(i)).sort((a, b) => reach(b) - reach(a) || this.students[b] - this.students[a] || a - b)
    return [...settled, ...others.map(exam => {
      const { roomIds, standing } = takeRooms(this.rooms.filter(r => isFree(exam, r.id)), this.students[exam])
      take(exam, roomIds)
      return { exam, roomIds, standing: roomIds.length ? standing : Math.max(1, standing) }
    })]
  }

  placesOf(slots: Int32Array): ExamPlace[] {
    const together = this.inStretch.map((): number[] => [])
    slots.forEach((s, i) => together[this.stretchOf(s)].push(i))
    const rooms = new Map(together.flatMap(exams => this.seat(exams, slots)).map(s => [s.exam, s.roomIds]))
    return this.plan.exams.map(({ id }, i) => this.settled.has(i) ? this.pinned.get(i)! : {
      examId: id,
      date: this.plan.dates[this.dayOf(slots[i])],
      session: slots[i] % this.sessions,
      roomIds: rooms.get(i)!,
      pinned: this.pinned.has(i),
    })
  }
}
