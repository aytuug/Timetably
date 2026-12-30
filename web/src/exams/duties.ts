import type { PlanInput } from '../types'
import { slotKey, staffAt, staffDuring, timing, type Duty, type ExamPlace, type ExamPlan } from './exams'

type Seat = { place: ExamPlace; roomId: string }

/**
 * Gives every room of every exam its invigilators, as evenly as the hours of the teachers allow. Duties that are still
 * possible stay as they are, unless all is to be handed out afresh; those chosen by hand stay in any case.
 */
export function withDuties(input: PlanInput, plan: ExamPlan, afresh = false): ExamPlan {
  const { invigilation } = plan
  if (!invigilation?.perRoom) return { ...plan, duties: [] }
  const staff = staffAt(input, plan)
  const clock = timing(plan)
  const stay = new Map<string, string[]>()
  /** Who can be there until the end. */
  const staffOf = (place: ExamPlace) => {
    if (!clock.long(place)) return staff.get(slotKey(place))!
    const { start, end } = clock.span(place)
    const key = `${place.date} ${start} ${end}`
    if (!stay.has(key)) stay.set(key, staffDuring(input, plan, place.date, start, end))
    return stay.get(key)!
  }
  /** All sessions during which it goes on. */
  const keysOf = (place: ExamPlace) => Array.from({ length: clock.last(place) - place.session + 1 }, (_, i) => slotKey({ date: place.date, session: place.session + i }))
  const teachers = new Map(input.teachers.map(t => [t.id, t]))
  const teacherOf = new Map(input.sections.map(s => [s.id, s.teacherId]))
  const examiners = new Map(plan.exams.map(e => [e.id, new Set(e.sectionIds.map(id => teacherOf.get(id)!))]))
  const places = new Map(plan.places.map(p => [p.examId, p]))
  const load = new Map(input.teachers.map(t => [t.id, 0]))
  /** Who already has something to do in a session. */
  const busy = new Map<string, Set<string>>()
  const duties: Duty[] = []

  const open = (place: ExamPlace, roomId: string) =>
    place.roomIds.includes(roomId) && duties.filter(d => d.examId === place.examId && d.roomId === roomId).length < invigilation.perRoom
  const give = (place: ExamPlace, roomId: string, teacherId: string, pinned = false) => {
    for (const key of keysOf(place)) busy.set(key, (busy.get(key) ?? new Set()).add(teacherId))
    load.set(teacherId, load.get(teacherId)! + 1)
    duties.push({ examId: place.examId, roomId, teacherId, pinned })
  }
  const isFree = (place: ExamPlace, teacherId: string) => !keysOf(place).some(key => busy.get(key)?.has(teacherId))

  const old = plan.duties ?? []
  for (const duty of [...old.filter(d => d.pinned), ...(afresh ? [] : old.filter(d => !d.pinned))]) {
    const place = places.get(duty.examId)
    if (!place || !teachers.has(duty.teacherId) || !open(place, duty.roomId) || !isFree(place, duty.teacherId)) continue
    if (duty.pinned || staffOf(place).includes(duty.teacherId)) give(place, duty.roomId, duty.teacherId, duty.pinned)
  }
  if (invigilation.own === 'prefer') {
    for (const place of plan.places) {
      for (const id of examiners.get(place.examId)!) {
        const room = place.roomIds.find(r => open(place, r))
        if (room && isFree(place, id) && staffOf(place).includes(id)) give(place, room, id)
      }
    }
  }

  const avoid = invigilation.own === 'avoid'
  const suits = (id: string, seat: Seat) => !avoid || !examiners.get(seat.place.examId)!.has(id)
  // Exams beyond the end of their session come first, in order of time, each room to whoever has the fewest duties.
  const inOrder = [...plan.places].sort((a, b) => a.date.localeCompare(b.date) || a.session - b.session)
  for (const place of inOrder.filter(clock.long)) {
    for (const roomId of place.roomIds) {
      while (open(place, roomId)) {
        const free = staffOf(place).filter(id => isFree(place, id))
        const suitable = free.filter(id => suits(id, { place, roomId }))
        const [next] = (suitable.length ? suitable : free).sort((a, b) => load.get(a)! - load.get(b)!)
        if (!next) break
        give(place, roomId, next)
      }
    }
  }

  // Within a session everybody can take any of the other rooms, so first decide only who has a duty then.
  const seats = new Map<string, Seat[]>()
  for (const place of plan.places) {
    if (clock.long(place)) continue
    for (const roomId of place.roomIds) {
      const filled = duties.filter(d => d.examId === place.examId && d.roomId === roomId).length
      for (let i = filled; i < invigilation.perRoom; i++) seats.set(slotKey(place), [...(seats.get(slotKey(place)) ?? []), { place, roomId }])
    }
  }
  const candidates = new Map<string, string[]>()
  const chosen = new Map<string, Set<string>>()
  for (const [key, list] of seats) {
    const free = staff.get(key)!.filter(id => !busy.get(key)?.has(id))
    const suitable = free.filter(id => list.some(seat => suits(id, seat)))
    const possible = suitable.length >= list.length ? suitable : free
    candidates.set(key, possible)
    const picked = [...possible].sort((a, b) => load.get(a)! - load.get(b)!).slice(0, list.length)
    for (const id of picked) load.set(id, load.get(id)! + 1)
    chosen.set(key, new Set(picked))
  }
  if (afresh) balance(load, candidates, chosen)

  for (const [key, list] of seats) {
    const ids = [...chosen.get(key)!]
    seatEveryone(ids, list, suits).forEach((seat, i) => duties.push({ examId: seat.place.examId, roomId: seat.roomId, teacherId: ids[i], pinned: false }))
  }
  return { ...plan, duties }
}

/**
 * Passes duties on, if need be through several people, as long as somebody has at least two more than another. What
 * is left then is the most even distribution there is.
 */
function balance(load: Map<string, number>, candidates: Map<string, string[]>, chosen: Map<string, Set<string>>) {
  const pass = (from: string): boolean => {
    const via = new Map<string, { giver: string; key: string } | undefined>([[from, undefined]])
    const queue = [from]
    for (const giver of queue) {
      for (const [key, ids] of chosen) {
        if (!ids.has(giver)) continue
        for (const taker of candidates.get(key)!) {
          if (ids.has(taker) || via.has(taker)) continue
          via.set(taker, { giver, key })
          if (load.get(taker)! > load.get(from)! - 2) {
            queue.push(taker)
            continue
          }
          load.set(from, load.get(from)! - 1)
          load.set(taker, load.get(taker)! + 1)
          for (let id = taker, step = via.get(id); step; id = step.giver, step = via.get(id)) {
            chosen.get(step.key)!.delete(step.giver)
            chosen.get(step.key)!.add(id)
          }
          return true
        }
      }
    }
    return false
  }
  while ([...load.keys()].sort((a, b) => load.get(b)! - load.get(a)!).some(pass));
}

/** Finds each of them a seat that suits, as far as possible (bipartite matching). */
function seatEveryone(ids: string[], seats: Seat[], suits: (id: string, seat: Seat) => boolean): Seat[] {
  const sitter = new Map<number, number>()
  const place = (i: number, seen: Set<number>): boolean => seats.some((seat, s) => {
    if (seen.has(s) || !suits(ids[i], seat)) return false
    seen.add(s)
    if (sitter.has(s) && !place(sitter.get(s)!, seen)) return false
    sitter.set(s, i)
    return true
  })
  ids.forEach((_, i) => place(i, new Set()))
  const seatOf = new Map([...sitter].map(([s, i]) => [i, s]))
  const left = seats.map((_, s) => s).filter(s => !sitter.has(s))
  return ids.map((_, i) => seats[seatOf.get(i) ?? left.shift()!])
}
