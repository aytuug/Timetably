import type { PlanInput } from '../types'
import { slotKey, staffAt, type Duty, type ExamPlace, type ExamPlan } from './exams'

type Seat = { place: ExamPlace; roomId: string }

/**
 * Gives every room of every exam its invigilators, as evenly as the hours of the teachers allow. Duties that are still
 * possible stay as they are, unless all is to be handed out afresh; those chosen by hand stay in any case.
 */
export function withDuties(input: PlanInput, plan: ExamPlan, afresh = false): ExamPlan {
  const { invigilation } = plan
  if (!invigilation?.perRoom) return { ...plan, duties: [] }
  const staff = staffAt(input, plan)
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
    const key = slotKey(place)
    busy.set(key, (busy.get(key) ?? new Set()).add(teacherId))
    load.set(teacherId, load.get(teacherId)! + 1)
    duties.push({ examId: place.examId, roomId, teacherId, pinned })
  }
  const isFree = (place: ExamPlace, teacherId: string) => !busy.get(slotKey(place))?.has(teacherId)

  const old = plan.duties ?? []
  for (const duty of [...old.filter(d => d.pinned), ...(afresh ? [] : old.filter(d => !d.pinned))]) {
    const place = places.get(duty.examId)
    if (!place || !teachers.has(duty.teacherId) || !open(place, duty.roomId) || !isFree(place, duty.teacherId)) continue
    if (duty.pinned || staff.get(slotKey(place))!.includes(duty.teacherId)) give(place, duty.roomId, duty.teacherId, duty.pinned)
  }
  if (invigilation.own === 'prefer') {
    for (const place of plan.places) {
      for (const id of examiners.get(place.examId)!) {
        const room = place.roomIds.find(r => open(place, r))
        if (room && isFree(place, id) && staff.get(slotKey(place))!.includes(id)) give(place, room, id)
      }
    }
  }

  // Within a session everybody can take any room, so first decide only who has a duty then.
  const seats = new Map<string, Seat[]>()
  for (const place of plan.places) {
    for (const roomId of place.roomIds) {
      const filled = duties.filter(d => d.examId === place.examId && d.roomId === roomId).length
      for (let i = filled; i < invigilation.perRoom; i++) seats.set(slotKey(place), [...(seats.get(slotKey(place)) ?? []), { place, roomId }])
    }
  }
  const avoid = invigilation.own === 'avoid'
  const suits = (id: string, seat: Seat) => !avoid || !examiners.get(seat.place.examId)!.has(id)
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
