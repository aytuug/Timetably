import { count, t } from '../language'
import { newId, time } from '../logic'
import type { Hall } from './seating'
import { lessonsOf } from '../solver/lessons'
import type { Day, Group, Period, PlanInput } from '../types'

/** An exam timetable for the same students, lessons and rooms as the weekly one. */

/** Several lessons may share an exam, such as the same subject in parallel classes. */
export type Exam = {
  id: string
  name: string
  sectionIds: string[]
  /** How long it takes from the start of its session. Without this, it lasts as long as the session. */
  minutes?: number
}
export type ExamPlace = {
  examId: string
  /** Like 2027-01-18. */
  date: string
  /** Counts from zero within the day. */
  session: number
  /** Large exams are spread over several rooms. */
  roomIds: string[]
  /** Stays when the timetable is improved. */
  pinned: boolean
}
/** Who watches over an exam, room by room. */
export type Duty = { examId: string; roomId: string; teacherId: string; /** Chosen by hand. */ pinned: boolean }
export type Invigilation = {
  /** None at all if zero. */
  perRoom: number
  /** Whether teachers watch over the exams of their own lessons. */
  own: 'any' | 'prefer' | 'avoid'
  /** Heed the hours in which teachers are not available in a normal week. */
  hours: boolean
  closedTeacherIds: string[]
}
export type ExamPlan = {
  from: string
  to: string
  /** The days between them on which there are exams. */
  dates: string[]
  sessions: Period[]
  closedRoomIds: string[]
  /** How much of a room's capacity is used, in percent, to leave space between students. */
  seating: number
  /** Most exams a day for a student. */
  perDay: number
  exams: Exam[]
  places: ExamPlace[]
  /** Plans from before there were invigilators have neither of these. */
  invigilation?: Invigilation
  duties?: Duty[]
  /** How students are seated, once anything about it is changed. */
  hall?: Hall
}

export const NO_INVIGILATION: Invigilation = { perRoom: 0, own: 'any', hours: true, closedTeacherIds: [] }
export const MOST_DAYS = 62
export const MOST_MINUTES = 600
const DAY = 24 * 60 * 60 * 1000
export const dateOf = (iso: string) => new Date(`${iso}T12:00:00Z`)
export const isoOf = (date: Date) => date.toISOString().slice(0, 10)
export const isWeekend = (iso: string) => dateOf(iso).getUTCDay() % 6 === 0

/** Every day from one to the other, up to a limit. */
export function daysBetween(from: string, to: string, most = MOST_DAYS): string[] {
  const days: string[] = []
  for (let time = dateOf(from).getTime(); time <= dateOf(to).getTime() && days.length < most; time += DAY) days.push(isoOf(new Date(time)))
  return days
}

export const dateText = (iso: string, style: 'long' | 'short' = 'long') =>
  dateOf(iso).toLocaleDateString(t('tr', 'en-GB'), { weekday: style, day: 'numeric', month: style, timeZone: 'UTC' })

/** Two weeks of exams, one for each lesson, beginning on a Monday some time from now. */
export function newExamPlan(input: PlanInput, today = new Date()): ExamPlan {
  const start = new Date(today.getTime() + 14 * DAY)
  start.setTime(start.getTime() + ((8 - start.getUTCDay()) % 7) * DAY)
  const [from, to] = [isoOf(start), isoOf(new Date(start.getTime() + 11 * DAY))]
  const classrooms = input.rooms.some(r => r.type === 'CLASSROOM')
  return {
    from,
    to,
    dates: daysBetween(from, to).filter(d => !isWeekend(d)),
    sessions: [['09:00', '10:30'], ['11:00', '12:30'], ['13:30', '15:00'], ['15:30', '17:00']].map(([start, end]) => ({ start, end })),
    closedRoomIds: classrooms ? input.rooms.filter(r => r.type !== 'CLASSROOM').map(r => r.id) : [],
    seating: 50,
    perDay: 2,
    exams: input.sections.map(s => ({ id: newId(), name: s.name, sectionIds: [s.id] })),
    places: [],
    invigilation: { ...NO_INVIGILATION, perRoom: 1 },
    duties: [],
  }
}

const minutesOf = (clock: string) => +clock.slice(0, 2) * 60 + +clock.slice(3, 5)
const clockOf = (minutes: number) => [minutes / 60, minutes % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':')
const LAST_MINUTE = 24 * 60 - 1
type Start = Pick<ExamPlace, 'examId' | 'session'>

/** When exams really begin and end. Long ones may reach into the sessions after their own. */
export function timing(plan: Pick<ExamPlan, 'exams' | 'sessions'>) {
  const minutes = new Map(plan.exams.map(e => [e.id, e.minutes]))
  const sessions = plan.sessions.map(s => ({ start: minutesOf(s.start), end: minutesOf(s.end) }))
  const endOfDay = Math.max(...sessions.map(s => s.end))
  /** In minutes since midnight. */
  const span = ({ examId, session }: Start) => {
    const { start, end } = sessions[session]
    const own = minutes.get(examId)
    return { start, end: own ? start + own : end }
  }
  return {
    span,
    text: (exam: Start) => ({ start: clockOf(span(exam).start), end: clockOf(Math.min(LAST_MINUTE, span(exam).end)) }),
    /** The last session during which it is still going on. */
    last: (exam: Start) => {
      const { end } = span(exam)
      return sessions.reduce((last, s, i) => (i > last && s.start < end ? i : last), exam.session)
    },
    /** Whether it goes on after the last session of the day. */
    late: (exam: Start) => !!minutes.get(exam.examId) && span(exam).end > endOfDay,
    /** Whether it goes on after the end of its own session. */
    long: (exam: Start) => span(exam).end > sessions[exam.session].end,
    overlap: (a: Start & { date: string }, b: Start & { date: string }) => {
      if (a.date !== b.date) return false
      const [x, y] = [span(a), span(b)]
      return a.session === b.session || (x.start < y.end && y.start < x.end)
    },
  }
}

export const slotKey = ({ date, session }: Pick<ExamPlace, 'date' | 'session'>) => `${date} ${session}`
export const WEEK: Day[] = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY']

/** The teachers who can watch over exams on a day from one time to another, in minutes since midnight. */
export function staffDuring(input: PlanInput, plan: ExamPlan, date: string, start: number, end: number): string[] {
  const { closedTeacherIds, hours } = plan.invigilation ?? NO_INVIGILATION
  const teachers = input.teachers.filter(x => !closedTeacherIds.includes(x.id))
  const day = WEEK[dateOf(date).getUTCDay()]
  const during = new Set(input.grid.periods.flatMap((p, i) => (minutesOf(p.start) < end && start < minutesOf(p.end) ? [i] : [])))
  return teachers.filter(x => !hours || !x.unavailable.some(s => s.day === day && during.has(s.period))).map(x => x.id)
}

/** The same for each whole session. */
export const staffAt = (input: PlanInput, plan: ExamPlan): Map<string, string[]> =>
  new Map(plan.dates.flatMap(date => plan.sessions.map(({ start, end }, session) =>
    [slotKey({ date, session }), staffDuring(input, plan, date, minutesOf(start), minutesOf(end))] as const)))

/** Drops what refers to deleted lessons, rooms, days or sessions. */
export function tidyExams(input: PlanInput, plan: ExamPlan): ExamPlan {
  const sections = new Set(input.sections.map(s => s.id))
  const rooms = new Set(input.rooms.map(r => r.id))
  const taken = new Set<string>()
  const exams = plan.exams.map(e => ({
    ...e,
    sectionIds: e.sectionIds.filter(id => sections.has(id) && !taken.has(id) && taken.add(id)),
  })).filter(e => e.sectionIds.length)
  const examIds = new Set(exams.map(e => e.id))
  const teachers = new Set(input.teachers.map(x => x.id))
  return {
    ...plan,
    exams,
    ...(plan.invigilation && { invigilation: { ...plan.invigilation, closedTeacherIds: plan.invigilation.closedTeacherIds.filter(id => teachers.has(id)) } }),
    ...(plan.duties && { duties: plan.duties.filter(d => examIds.has(d.examId) && rooms.has(d.roomId) && teachers.has(d.teacherId)) }),
    ...(plan.hall && { hall: {
      ...plan.hall,
      roomColumns: Object.fromEntries(Object.entries(plan.hall.roomColumns).filter(([id]) => rooms.has(id))),
      students: input.enrollments.length ? plan.hall.students : plan.hall.students.filter(s => input.groups.some(g => g.id === s.groupId)),
    } }),
    closedRoomIds: plan.closedRoomIds.filter(id => rooms.has(id)),
    places: plan.places
      .filter(p => examIds.has(p.examId) && plan.dates.includes(p.date) && p.session < plan.sessions.length)
      .map(p => ({ ...p, roomIds: p.roomIds.filter(id => rooms.has(id)) })),
  }
}

/** "9-A Maths" and "9-B Maths" are the same subject in parallel classes. */
const PARALLEL = /^(\d{1,2})\s*[-/.]?\s*\p{Lu}\s+(.+)$/u

/** Gives parallel classes one exam for each subject. */
export function withSharedExams(plan: ExamPlan): ExamPlan {
  const subjects = new Map<string, Exam[]>()
  for (const exam of plan.exams) {
    const match = exam.name.match(PARALLEL)
    const subject = match ? t(`${match[1]}. sınıf ${match[2]}`, `Year ${match[1]} ${match[2]}`) : exam.name
    subjects.set(match ? subject : exam.id, [...(subjects.get(match ? subject : exam.id) ?? []), exam])
  }
  const exams = [...subjects].map(([subject, list]) => {
    if (list.length === 1) return list[0]
    const minutes = Math.max(...list.map(e => e.minutes ?? 0))
    return { id: list[0].id, name: subject, sectionIds: list.flatMap(e => e.sectionIds), ...(minutes && { minutes }) }
  })
  const changed = new Set(exams.filter(e => e.sectionIds.length > (plan.exams.find(x => x.id === e.id)!.sectionIds.length)).map(e => e.id))
  const kept = new Set(exams.map(e => e.id))
  return { ...plan, exams, places: plan.places.filter(p => kept.has(p.examId) && !changed.has(p.examId)) }
}

/** Lets a lesson take part in this exam and no other, or in none at all. */
export function withSection(plan: ExamPlan, examId: string, sectionId: string, joins: boolean): ExamPlan {
  const exams = plan.exams.map(e => {
    const others = e.sectionIds.filter(id => id !== sectionId)
    return e.id === examId && joins ? { ...e, sectionIds: [...others, sectionId] } : { ...e, sectionIds: others }
  }).filter(e => e.sectionIds.length)
  const left = new Set(exams.map(e => e.id))
  return { ...plan, exams, places: plan.places.filter(p => left.has(p.examId)) }
}

/** What still has to be filled in before exams can be placed. */
export function missingForExams(plan: ExamPlan, input: PlanInput): string[] {
  const problems: string[] = []
  if (!plan.dates.length) problems.push(t('En az bir sınav günü seç.', 'Choose at least one exam day.'))
  if (!plan.sessions.length) problems.push(t('En az bir oturum ekle.', 'Add at least one session.'))
  plan.sessions.forEach((s, i) => {
    if (!s.start || !s.end || s.start >= s.end) problems.push(t(`${i + 1}. oturumun bitişi başlangıcından sonra olmalı.`, `Session ${i + 1} has to end after it starts.`))
    else if (i > 0 && s.start < plan.sessions[i - 1].end) problems.push(t(`${i + 1}. oturum bir öncekiyle çakışıyor.`, `Session ${i + 1} overlaps the one before.`))
  })
  if (input.rooms.every(r => plan.closedRoomIds.includes(r.id))) problems.push(t('En az bir sınav salonu seç.', 'Choose at least one exam room.'))
  if (!plan.exams.length) problems.push(t('En az bir sınav ekle.', 'Add at least one exam.'))
  return problems
}

export type Seats = { id: string; seats: number }
export type Sitting = Exam & { groupIds: string[]; students: number }
export type ExamProblem = { sittings: Sitting[]; groups: Group[]; rooms: Seats[] }

/** Who sits which exam, and the usable rooms from the smallest to the largest. */
export function examProblem(input: PlanInput, plan: ExamPlan): ExamProblem {
  const { groups, lessons } = lessonsOf(input)
  const groupsOf = new Map(lessons.map(l => [l.sectionId, l.groupIds]))
  const sizes = new Map(groups.map(g => [g.id, g.size]))
  const sittings = plan.exams.map(exam => {
    const groupIds = [...new Set(exam.sectionIds.flatMap(id => groupsOf.get(id) ?? []))]
    return { ...exam, groupIds, students: groupIds.reduce((sum, id) => sum + sizes.get(id)!, 0) }
  })
  const rooms = input.rooms.filter(r => !plan.closedRoomIds.includes(r.id))
    .map(r => ({ id: r.id, seats: seatsIn(plan, r.capacity) })).sort((a, b) => a.seats - b.seats)
  return { sittings, groups, rooms }
}

export const seatsIn = (plan: ExamPlan, capacity: number) => Math.max(1, Math.floor((capacity * plan.seating) / 100))

/** Takes the smallest room that is large enough, or else fills the largest ones. `free` has the smallest first. */
export function takeRooms(free: Seats[], students: number): { roomIds: string[]; standing: number } {
  const roomIds: string[] = []
  let standing = students
  while (free.length && (standing > 0 || !roomIds.length)) {
    const enough = free.findIndex(r => r.seats >= standing)
    const [room] = free.splice(enough < 0 ? free.length - 1 : enough, 1)
    roomIds.push(room.id)
    standing -= room.seats
  }
  return { roomIds, standing: Math.max(0, standing) }
}

/** Puts one exam somewhere by hand. Without rooms given, it gets suitable ones that are free. */
export function withPlace(input: PlanInput, plan: ExamPlan, place: Omit<ExamPlace, 'roomIds'> & { roomIds?: string[] }): ExamPlan {
  const others = plan.places.filter(p => p.examId !== place.examId)
  const { sittings, rooms } = examProblem(input, plan)
  const { overlap } = timing(plan)
  const taken = new Set(others.filter(p => overlap(p, place)).flatMap(p => p.roomIds))
  const roomIds = place.roomIds
    ?? takeRooms(rooms.filter(r => !taken.has(r.id)), sittings.find(s => s.id === place.examId)!.students).roomIds
  return { ...plan, places: [...others, { ...place, roomIds }] }
}

export type ExamRule = 'clash' | 'late' | 'day' | 'room' | 'seats' | 'duty' | 'twice'
export const EXAM_RULES: Record<ExamRule, string> = {
  clash: t('Öğrencilerin aynı anda iki sınavı var', 'Students have two exams at once'),
  late: t('Sınav günün son oturumundan sonra bitiyor', 'Exam ends after the last session of the day'),
  day: t('Öğrencilerin günlük sınav sınırı aşılıyor', 'Students have too many exams in a day'),
  room: t('Salonda aynı anda iki sınav var', 'Two exams in the same room at once'),
  duty: t('Salonda gözetmen eksik', 'Room without enough invigilators'),
  twice: t('Gözetmen aynı anda iki yerde', 'Invigilator in two places at once'),
  seats: t('Salonlarda yeterince yer yok', 'Not enough seats in the rooms'),
}
export type ExamViolation = { rule: ExamRule; examIds: string[]; detail: string }
export type ExamReport = {
  valid: boolean
  missing: number
  violations: ExamViolation[]
  /** Students with several exams on a day, and those with one right after another; counted once for each time. */
  sameDay: number
  backToBack: number
}

const quoted = (names: string[]) => names.map(n => `“${n}”`).join(', ')

/** Checks an exam timetable, sharing nothing with the solver's own bookkeeping. */
export function checkExams(input: PlanInput, plan: ExamPlan): ExamReport {
  const { sittings, groups } = examProblem(input, plan)
  const byId = new Map(sittings.map(s => [s.id, s]))
  const rooms = new Map(input.rooms.map(r => [r.id, r]))
  const violations: ExamViolation[] = []
  const clock = timing(plan)
  const names = (places: ExamPlace[]) => quoted(places.map(p => byId.get(p.examId)!.name))
  const report = (rule: ExamRule, places: ExamPlace[], detail: string) => violations.push({ rule, examIds: places.map(p => p.examId), detail })

  // The same two exams usually clash for several groups, which is one thing to say.
  const clashes = new Map<string, { pair: ExamPlace[]; students: number }>()
  let [sameDay, backToBack] = [0, 0]
  for (const group of groups) {
    const own = plan.places.filter(p => byId.get(p.examId)!.groupIds.includes(group.id))
    for (const date of new Set(own.map(p => p.date))) {
      const today = own.filter(p => p.date === date).sort((a, b) => a.session - b.session)
      if (today.length > 1) sameDay += group.size
      today.forEach((a, i) => today.slice(i + 1).forEach(b => {
        if (b.session === clock.last(a) + 1) backToBack += group.size
        if (!clock.overlap(a, b)) return
        const pair = [a, b].sort((x, y) => (x.examId < y.examId ? -1 : 1))
        const key = pair.map(p => p.examId).join()
        clashes.set(key, { pair, students: (clashes.get(key)?.students ?? 0) + group.size })
      }))
      if (today.length > plan.perDay) {
        const who = input.enrollments.length ? t(`${group.size} öğrenci`, count(group.size, 'student')) : group.name
        report('day', today, t(`${who}, ${dateText(date)}: ${today.length} sınav, sınır ${plan.perDay}`, `${who}, ${dateText(date)}: ${today.length} exams, limit ${plan.perDay}`))
      }
    }
  }
  for (const { pair, students } of clashes.values()) report('clash', pair, `${names(pair)}: ${t(`${students} öğrenci`, count(students, 'student'))}`)
  plan.places.forEach((a, i) => {
    for (const b of plan.places.slice(i + 1)) {
      if (!clock.overlap(a, b)) continue
      for (const id of a.roomIds) if (b.roomIds.includes(id)) report('room', [a, b], `${rooms.get(id)!.name}: ${names([a, b])}`)
    }
    if (clock.late(a)) report('late', [a], `${names([a])}: ${clock.text(a).start}–${clock.text(a).end}`)
    const seats = a.roomIds.reduce((sum, id) => sum + seatsIn(plan, rooms.get(id)!.capacity), 0)
    const { students, name } = byId.get(a.examId)!
    if (!a.roomIds.length || students > seats) report('seats', [a], t(`“${name}”: ${students} öğrenci, ${seats} yer`, `“${name}”: ${count(students, 'student')}, ${count(seats, 'seat')}`))
  })
  if (plan.invigilation?.perRoom) {
    const teachers = new Map(input.teachers.map(x => [x.id, x.name]))
    const duties = plan.duties ?? []
    for (const p of plan.places) {
      for (const roomId of p.roomIds) {
        const here = duties.filter(d => d.examId === p.examId && d.roomId === roomId).length
        if (here < plan.invigilation.perRoom) report('duty', [p], `${rooms.get(roomId)!.name}, ${dateText(p.date, 'short')} ${time(plan.sessions[p.session].start)}`)
      }
    }
    for (const teacherId of new Set(duties.map(d => d.teacherId))) {
      const own = plan.places.flatMap(p => duties.filter(d => d.teacherId === teacherId && d.examId === p.examId && p.roomIds.includes(d.roomId)).map(() => p))
      own.forEach((a, i) => own.slice(i + 1).forEach(b => {
        if (clock.overlap(a, b)) report('twice', [a, b], `${teachers.get(teacherId)}: ${names([a, b])}`)
      }))
    }
  }
  const missing = plan.exams.length - plan.places.length
  return { valid: !missing && !violations.length, missing, violations, sameDay, backToBack }
}

/** Reasons why no exam timetable can follow all rules. All of them are certain; finding none proves nothing. */
export function examObstacles(input: PlanInput, plan: ExamPlan): { problem: string; fix: string }[] {
  if (missingForExams(plan, input).length) return []
  const { sittings, groups, rooms } = examProblem(input, plan)
  const obstacles: { problem: string; fix: string }[] = []
  const slots = plan.dates.length * plan.sessions.length
  const seats = rooms.reduce((sum, r) => sum + r.seats, 0)
  const large = sittings.filter(s => s.students > seats)
  for (const s of large) {
    obstacles.push({
      problem: t(`“${s.name}” sınavına ${s.students} öğrenci giriyor, ama bütün salonlarda toplam ${seats} yer var.`, `“${s.name}” has ${count(s.students, 'student')}, but all rooms together have only ${count(seats, 'seat')}.`),
      fix: t('Salon ekle, doluluk oranını artır ya da sınavı böl.', 'Add rooms, use more of their capacity, or split the exam.'),
    })
  }
  const { late } = timing(plan)
  for (const e of plan.exams.filter(e => plan.sessions.every((_, session) => late({ examId: e.id, session })))) {
    obstacles.push({
      problem: t(`“${e.name}” ${e.minutes} dakika sürüyor; hangi oturumda başlarsa başlasın günün son oturumundan sonra bitiyor.`, `“${e.name}” takes ${e.minutes} minutes and ends after the last session of the day, whichever session it starts in.`),
      fix: t('Süreyi kısalt, son oturumu uzat ya da oturum ekle.', 'Shorten it, extend the last session, or add a session.'),
    })
  }
  const most = plan.dates.length * Math.min(plan.perDay, plan.sessions.length)
  const busiest = groups.map(g => ({ g, exams: sittings.filter(s => s.groupIds.includes(g.id)).length })).sort((a, b) => b.exams - a.exams)[0]
  if (busiest && busiest.exams > most) {
    const who = input.enrollments.length ? t('Bazı öğrencilerin', 'Some students') : busiest.g.name
    obstacles.push({
      problem: input.enrollments.length
        ? t(`${who} ${busiest.exams} sınavı var, ama ${plan.dates.length} günde en çok ${most} sınav yapılabilir.`, `${who} have ${busiest.exams} exams, but ${count(plan.dates.length, 'day')} allow at most ${most}.`)
        : t(`${who}: ${busiest.exams} sınavı var, ama ${plan.dates.length} günde en çok ${most} sınav yapılabilir.`, `${who} has ${busiest.exams} exams, but ${count(plan.dates.length, 'day')} allow at most ${most}.`),
      fix: t('Sınav günü ekle ya da günlük sınırı yükselt.', 'Add exam days or raise the daily limit.'),
    })
  }
  if (!large.length) {
    // Even with the largest rooms, an exam takes up at least so many of them.
    const fewest = (students: number) => takeRooms([...rooms].map(r => ({ ...r, seats: rooms.at(-1)!.seats })), students).roomIds.length
    const needed = sittings.reduce((sum, s) => sum + fewest(s.students), 0)
    const perRoom = plan.invigilation?.perRoom ?? 0
    const staff = [...staffAt(input, plan).values()].map(ids => ids.length)
    const onDuty = staff.reduce((sum, n) => sum + n, 0)
    const crowd = Math.max(...sittings.map(s => fewest(s.students))) * perRoom
    if (perRoom && (needed * perRoom > onDuty || crowd > Math.max(...staff))) {
      obstacles.push({
        problem: needed * perRoom > onDuty
          ? t(`Sınavlar için en az ${needed * perRoom} gözetmenlik görevi gerekiyor, ama öğretmenlerin saatleri en çok ${onDuty} göreve yetiyor.`, `The exams need at least ${needed * perRoom} invigilator duties, but the hours of the teachers allow only ${onDuty}.`)
          : t(`En kalabalık sınav aynı anda ${crowd} gözetmen istiyor, ama hiçbir oturumda ${Math.max(...staff)} kişiden fazlası müsait değil.`, `The largest exam needs ${crowd} invigilators at once, but no session has more than ${Math.max(...staff)} available.`),
        fix: t('Salon başına gözetmeni azalt, daha çok öğretmen seç ya da gün ekle.', 'Reduce invigilators per room, choose more teachers, or add days.'),
      })
    }
    if (needed > rooms.length * slots) {
      obstacles.push({
        problem: t(`Sınavlar için en az ${needed} salon gerekiyor, ama ${slots} oturumda toplam ${rooms.length * slots} salon var.`, `The exams take up at least ${needed} rooms, but ${count(slots, 'session')} offer only ${rooms.length * slots}.`),
        fix: t('Gün, oturum ya da salon ekle; doluluk oranını artırmak da yer açar.', 'Add days, sessions or rooms; using more of their capacity helps too.'),
      })
    }
  }
  return obstacles
}
