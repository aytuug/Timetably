import { count, lower, t } from './language'
import { ROOM_TYPES, RULES } from './labels'
import { evaluate, fitsDay, groupLimit, teacherLimit, weightOf } from './solver/evaluate'
import { lessonsOf, type OpenLesson } from './solver/lessons'
import type { Lesson, PlanInput, RoomType, Slot, Teacher } from './types'

/** Something that rules out a timetable, and what could be done about it. */
export type Obstacle = { problem: string; fix: string }
/** How much of somebody's or something's time is taken. */
export type Load = { name: string; needed: number; available: number }
export type Diagnosis = { obstacles: Obstacle[]; tightest: Load[] }

/** A lesson with the cells it might cover. A cell is one period of one day, numbered through the week. */
type Task = { lesson: OpenLesson; cells: Set<number>; pinned: boolean }

/**
 * Looks for proof that no timetable can follow all hard rules. Each obstacle is certain, because it counts more hours
 * than there is room for even under generous assumptions. Finding none proves nothing: the lessons may still not fit.
 */
export function diagnose(input: PlanInput): Diagnosis {
  const { grid } = input
  const { lessons, groups } = lessonsOf(input)
  const periods = grid.periods.length
  const week = grid.days.length * periods
  const sections = new Map(input.sections.map(s => [s.id, s]))
  const teachers = new Map(input.teachers.map(t => [t.id, t]))
  const pins = new Map(input.pins.map(p => [p.lessonId, p]))
  const sectionOf = (l: OpenLesson) => sections.get(l.sectionId)!
  const names = (list: OpenLesson[]) => [...new Set(list.map(l => `“${sectionOf(l).name}”`))]
  const obstacles: Obstacle[] = []

  const away = new Map(input.teachers.map(t => [t.id, awayCells(input, t)]))
  const cellsOf = (first: number, duration: number) => Array.from({ length: duration }, (_, i) => first + i)
  const startsOf = (duration: number, blocked?: Set<number>) =>
    Array.from({ length: week }, (_, first) => first).filter(first =>
      fitsDay(input, first % periods, duration) && !cellsOf(first, duration).some(c => blocked?.has(c)))

  const tasks: Task[] = []
  const reported = new Set<string>()
  const once = (id: string, obstacle: Obstacle) => {
    if (!reported.has(id)) obstacles.push(obstacle)
    reported.add(id)
  }
  for (const lesson of lessons) {
    const section = sectionOf(lesson)
    const { duration, studentCount } = lesson
    const teacher = teachers.get(section.teacherId)!
    const closed = slotCells(input, section.unavailable ?? [])
    const starts = startsOf(duration, new Set([...away.get(teacher.id)!, ...closed]))
    if (!startsOf(duration).length) {
      once(`time ${section.id}`, {
        problem: t(`“${section.name}” aralıksız ${duration} saat istiyor, ama hiçbir günde bu kadar uzun bir bölüm yok.`, `“${section.name}” needs ${count(duration, 'hour')} in a row, but no day has a stretch that long.`),
        fix: t('Haftalık saatlerini daha kısa parçalara böl, örneğin 4 yerine 2+2.', 'Split its weekly hours into shorter parts, for example 2+2 instead of 4.'),
      })
    } else if (!starts.length) {
      once(`time ${section.id}`, {
        problem: closed.size
          ? t(`“${section.name}” hiçbir saate sığmıyor: dersin olabileceği ve ${teacher.name} için uygun aralıksız ${duration} saat yok.`, `“${section.name}” does not fit anywhere: there are no ${count(duration, 'hour')} in a row when the lesson may take place and ${teacher.name} is available.`)
          : t(`“${section.name}” hiçbir saate sığmıyor: ${teacher.name} haftanın hiçbir gününde aralıksız ${duration} saat müsait değil.`, `“${section.name}” does not fit anywhere: ${teacher.name} is not available for ${count(duration, 'hour')} in a row on any day.`),
        fix: t(`Öğretmenin müsait saatlerini${closed.size ? ' ya da dersin olabileceği saatleri' : ''} artır ya da dersin haftalık saatlerini böl.`, `Add available hours for the teacher${closed.size ? ' or possible hours for the lesson' : ''}, or split its weekly hours.`),
      })
    }
    const sameType = input.rooms.filter(r => r.type === section.roomType)
    const largest = Math.max(0, ...sameType.map(r => r.capacity))
    if (!sameType.length) {
      const all = lessons.filter(l => sectionOf(l).roomType === section.roomType)
      once(`type ${section.roomType}`, {
        problem: t(`${some(names(all))} için ${lower(ROOM_TYPES[section.roomType])} gerekiyor, ama bu türde mekân yok.`, `${some(names(all))} ${names(all).length > 1 ? 'need' : 'needs'} a room of the type “${ROOM_TYPES[section.roomType]}”, but there is none.`),
        fix: t('Bu türde bir mekân ekle ya da derslerin mekân türünü değiştir.', 'Add a room of this type or change the room type of the lessons.'),
      })
    } else if (largest < studentCount) {
      once(`room ${section.id}`, {
        problem: t(`“${section.name}” ${studentCount} öğrenci alıyor, ama en büyük ${lower(ROOM_TYPES[section.roomType])} ${largest} kişilik.`, `“${section.name}” has ${count(studentCount, 'student')}, but the largest ${lower(ROOM_TYPES[section.roomType])} seats ${largest}.`),
        fix: t('Daha büyük bir mekân ekle ya da dersi şubelere böl.', 'Add a larger room or split the lesson into sections.'),
      })
    }
    const pin = pins.get(lesson.id)
    if (pin) {
      const first = grid.days.indexOf(pin.day) * periods + pin.period
      const length = Math.min(duration, periods - pin.period)
      tasks.push({ lesson, cells: new Set(cellsOf(first, length)), pinned: true })
    } else if (starts.length) {
      tasks.push({ lesson, cells: new Set(starts.flatMap(first => cellsOf(first, duration))), pinned: false })
    }
  }

  // Pinned lessons stay put even against the rules, so what they break stays broken.
  const pinned = lessons.flatMap((l): Lesson[] => {
    const pin = pins.get(l.id)
    return pin ? [{ ...l, day: pin.day, period: pin.period, roomId: pin.roomId, pinned: true }] : []
  })
  const byId = new Map(lessons.map(l => [l.id, l]))
  for (const { rule, lessonIds, detail } of evaluate(input, { groups, lessons }, pinned).violations) {
    const involved = names(lessonIds.map(id => byId.get(id)!))
    once(`pin ${rule} ${lessonIds}`, {
      problem: t(`Sabitlenen ${detail ? some(involved) : involved.join(' ve ')} kurala uymuyor: ${lowerFirst(RULES[rule])}${detail ? ` (${detail})` : ''}.`, `${detail ? some(involved) : involved.join(' and ')}, as pinned, ${involved.length > 1 ? 'break' : 'breaks'} a rule: ${lowerFirst(RULES[rule])}${detail ? ` (${detail})` : ''}.`),
      fix: involved.length > 1 ? t('Birinin sabitini kaldır ya da yerini değiştir.', 'Unpin or move one of them.') : t('Sabitini kaldır ya da yerini değiştir.', 'Unpin or move it.'),
    })
  }

  /** Lessons that cannot overlap, compared with the time there is for them. `lanes` may be used side by side. */
  function compare(own: Task[], lanes: { blocked: Set<number> }[], report: (kind: 'hours' | 'blocks', facts: Facts) => Obstacle) {
    const tooMany = shortage(own, lanes.length)
    if (tooMany) {
      const key = `hours ${tooMany.tasks.map(t => t.lesson.id).sort()}`
      once(key, report('hours', { ...tooMany, all: tooMany.tasks.length === own.length, length: 1 }))
      return true
    }
    // A lesson of five hours holds two separate blocks of two hours, and so on for every length.
    const open = own.filter(t => !t.pinned)
    for (const length of new Set(open.map(t => t.lesson.duration).filter(d => d > 1).sort((a, b) => a - b))) {
      const long = open.filter(t => t.lesson.duration >= length)
      const cells = new Set(long.flatMap(t => [...t.cells]))
      const needed = sum(long.map(t => Math.floor(t.lesson.duration / length)))
      const available = sum(lanes.map(lane => blocks(input, cells, lane.blocked, length)))
      if (needed > available) {
        const key = `blocks ${long.map(t => t.lesson.id).sort()}`
        once(key, report('blocks', { tasks: long, needed, available, all: long.length === own.length, length }))
        return true
      }
    }
    return false
  }
  /** The same for limits on hours a day and on days. */
  function compareDays(own: Task[], who: string, hours: number, freeDays: number, fix: string) {
    const long = own.find(t => t.lesson.duration > hours)
    if (long) {
      once(`limit ${who}`, { problem: t(`${who} için günde en çok ${hours} saat ders olabilir, ama “${sectionOf(long.lesson).name}” tek seferde ${long.lesson.duration} saat.`, `${who} can have at most ${count(hours, 'hour')} of lessons a day, but “${sectionOf(long.lesson).name}” takes ${count(long.lesson.duration, 'hour')} at once.`), fix: t('Dersin haftalık saatlerini böl ya da günlük sınırı yükselt.', 'Split its weekly hours or raise the daily limit.') })
      return
    }
    const days = Math.max(0, grid.days.length - freeDays)
    for (const length of new Set([1, ...own.map(t => t.lesson.duration).sort((a, b) => a - b)])) {
      const list = own.filter(t => t.lesson.duration >= length)
      const cells = new Set(list.flatMap(t => [...t.cells]))
      const perDay = (length === 1
        ? grid.days.map((_, d) => Math.min(hours, [...cells].filter(c => Math.floor(c / periods) === d).length))
        : blocksByDay(input, cells, new Set(), length).map(n => Math.min(n, Math.floor(hours / length)))
      ).sort((a, b) => b - a)
      const available = sum(perDay.slice(0, days))
      const needed = sum(list.map(t => Math.floor(t.lesson.duration / length)))
      if (needed <= available) continue
      const limits = [hours < Infinity && t(`günde en çok ${hours} saat`, `at most ${count(hours, 'hour')} a day`), freeDays > 0 && t(`haftada ${freeDays} boş gün`, `${count(freeDays, 'free day')} a week`)].filter(Boolean).join(t(' ve ', ' and '))
      once(`limit ${who}`, {
        problem: length === 1
          ? t(`${who} için toplam ${needed} saat ders var, ama ${limits} kuralıyla en çok ${available} saat yapılabilir.`, `${who} must have ${count(needed, 'hour')} of lessons, but with ${limits} there is room for only ${available}.`)
          : t(`${who} için aralıksız ${length} saatlik ${needed} boşluk gerekiyor, ama ${limits} kuralıyla en çok ${available} tane çıkıyor.`, `${who} must have ${count(needed, 'block')} of ${length} hours in a row, but with ${limits} there is room for only ${available}.`),
        fix,
      })
      return
    }
  }
  const strict = (rule: string) => weightOf(input, rule).hard > 0
  type Facts = Shortage & { all: boolean; length: number }
  const pinnedCells = (list: Task[]) => new Set(list.filter(t => t.pinned).flatMap(t => [...t.cells]))

  for (const teacher of input.teachers) {
    const own = tasks.filter(t => sectionOf(t.lesson).teacherId === teacher.id)
    const hours = strict('Teacher daily hours') ? teacherLimit(input, teacher) : Infinity
    const freeDays = strict('Teacher free days') ? (teacher.freeDays ?? 0) : 0
    if (hours < Infinity || freeDays) {
      compareDays(own, teacher.name, hours, freeDays, t('Günlük sınırı yükselt, boş gün sayısını azalt ya da bir dersini başka bir öğretmene ver.', 'Raise the daily limit, reduce the free days, or give a lesson to another teacher.'))
    }
    compare(own, [{ blocked: pinnedCells(own) }], (kind, facts) => kind === 'hours'
      ? {
          problem: t(`${teacher.name}: ${facts.all ? 'dersleri' : some(names(facts.tasks.map(t => t.lesson)))} toplam ${facts.needed} saat tutuyor, ama bunlara uygun yalnızca ${facts.available} saat var.`, `${teacher.name}: ${facts.all ? 'the lessons' : some(names(facts.tasks.map(t => t.lesson)))} take ${count(facts.needed, 'hour')} in total, but only ${facts.available} are possible for them.`),
          fix: t('Müsait saatlerini artır ya da derslerinden birini başka bir öğretmene ver.', 'Add available hours or give one of the lessons to another teacher.'),
        }
      : {
          problem: t(`${teacher.name}: aralıksız ${facts.length} saatlik ${facts.needed} boşluk gerekiyor, ama müsait olduğu saatlerden en çok ${facts.available} tane çıkıyor.`, `${teacher.name}: needs ${count(facts.needed, 'block')} of ${facts.length} hours in a row, but the available hours hold only ${facts.available}.`),
          fix: t('Müsait saatlerini artır ya da uzun derslerinden birini böl, örneğin 2 yerine 1+1.', 'Add available hours or split one of the long lessons, for example 1+1 instead of 2.'),
        })
  }
  for (const group of groups) {
    const own = tasks.filter(t => t.lesson.groupIds.includes(group.id))
    const daily = strict('Group daily hours') ? groupLimit(input) : Infinity
    if (daily < Infinity) {
      compareDays(own, input.enrollments.length ? t(`${some(names(own.map(t => t.lesson)))} derslerini alan öğrenciler`, `Students taking ${some(names(own.map(t => t.lesson)))}`) : group.name,
        daily, 0, t('Günlük sınırı yükselt, ders saatlerini azalt ya da haftaya gün ekle.', 'Raise the daily limit, reduce the lesson hours, or add a day to the week.'))
    }
    // Groups made from enrollments have no name that anybody knows.
    const who = input.enrollments.length ? t('Aynı öğrencilerin aldığı', 'For the same students,') : `${group.name}:`
    compare(own, [{ blocked: pinnedCells(own) }], (kind, facts) => {
      const which = facts.all && !input.enrollments.length ? t('dersleri', 'the lessons') : some(names(facts.tasks.map(t => t.lesson)))
      return kind === 'hours'
        ? {
            problem: t(`${who} ${which} toplam ${facts.needed} saat tutuyor, ama bunlara uygun yalnızca ${facts.available} saat var.`, `${who} ${which} take ${count(facts.needed, 'hour')} in total, but only ${facts.available} are possible for them.`),
            fix: facts.available === week ? t('Ders saatlerini azalt ya da haftaya saat veya gün ekle.', 'Reduce the lesson hours, or add periods or days to the week.') : t('Bu derslerin öğretmenlerinin müsait saatlerini artır.', 'Add available hours for the teachers of these lessons.'),
          }
        : {
            problem: t(`${who} ${which} için aralıksız ${facts.length} saatlik ${facts.needed} boşluk gerekiyor, ama en çok ${facts.available} tane çıkıyor.`, `${who} ${which} need ${count(facts.needed, 'block')} of ${facts.length} hours in a row, but there is room for only ${facts.available}.`),
            fix: t('Uzun derslerden birini böl, örneğin 2 yerine 1+1.', 'Split one of the long lessons, for example 1+1 instead of 2.'),
          }
    })
  }
  for (const type of Object.keys(ROOM_TYPES) as RoomType[]) {
    const ofType = tasks.filter(t => sectionOf(t.lesson).roomType === type)
    // Large lessons compete for the large rooms only. The largest come first, to name the narrowest cause.
    const sizes = [...new Set(ofType.map(t => t.lesson.studentCount))].sort((a, b) => b - a)
    for (const size of sizes) {
      const rooms = input.rooms.filter(r => r.type === type && r.capacity >= size)
      if (!rooms.length) continue
      const ids = new Set(rooms.map(r => r.id))
      const inRoom = (id: string) => tasks.filter(t => t.pinned && pins.get(t.lesson.id)!.roomId === id)
      const own = [
        ...ofType.filter(t => !t.pinned && t.lesson.studentCount >= size),
        ...tasks.filter(t => t.pinned && ids.has(pins.get(t.lesson.id)!.roomId)),
      ].filter(t => t.pinned || input.rooms.some(r => r.type === type && r.capacity >= t.lesson.studentCount))
      const what = `${ROOM_TYPES[type]}${rooms.length < input.rooms.filter(r => r.type === type).length ? t(` (en az ${size} kişilik)`, ` (seating at least ${size})`) : ''}`
      const found = compare(own, rooms.map(r => ({ blocked: pinnedCells(inRoom(r.id)) })), (kind, facts) => kind === 'hours'
        ? {
            problem: t(`${what}: ${facts.all ? 'dersler' : some(names(facts.tasks.map(t => t.lesson)))} toplam ${facts.needed} saat istiyor, ama ${rooms.length} mekânda bunlara uygun ${facts.available} saat var.`, `${what}: ${facts.all ? 'the lessons' : some(names(facts.tasks.map(t => t.lesson)))} take ${count(facts.needed, 'hour')} in total, but ${count(rooms.length, 'room')} can offer only ${facts.available}.`),
            fix: t('Bu türde bir mekân ekle ya da bazı derslerin mekân türünü değiştir.', 'Add a room of this type or change the room type of some lessons.'),
          }
        : {
            problem: t(`${what}: aralıksız ${facts.length} saatlik ${facts.needed} boşluk gerekiyor, ama ${rooms.length} mekânda en çok ${facts.available} tane çıkıyor.`, `${what}: ${count(facts.needed, 'block')} of ${facts.length} hours in a row are needed, but ${count(rooms.length, 'room')} can offer only ${facts.available}.`),
            fix: t('Bu türde bir mekân ekle ya da uzun derslerden birini böl.', 'Add a room of this type or split one of the long lessons.'),
          })
      if (found) break
    }
  }
  if (weightOf(input, 'Same section same day').hard) {
    for (const section of input.sections) {
      const own = tasks.filter(t => t.lesson.sectionId === section.id)
      const days = own.map(t => ({ ...t, lesson: { ...t.lesson, duration: 1 }, cells: new Set([...t.cells].map(c => Math.floor(c / periods))) }))
      const tooMany = shortage(days, 1)
      if (tooMany) {
        once(`days ${section.id}`, {
          problem: t(`“${section.name}” haftada ${tooMany.needed} ayrı gün istiyor, ama yalnızca ${tooMany.available} gün uygun.`, `“${section.name}” needs ${count(tooMany.needed, 'separate day')} a week, but only ${tooMany.available} are possible.`),
          fix: t('Kurallar sekmesinde “Aynı dersin iki oturumu aynı günde” kuralını tercih yap ya da oturumları birleştir.', 'Under Rules, make “Same lesson twice on one day” a preference, or combine the sessions.'),
        })
      }
    }
  }

  const load = (name: string, list: OpenLesson[], available: number): Load =>
    ({ name, needed: sum(list.map(l => l.duration)), available })
  const tightest = [
    ...input.teachers.map(t => load(t.name, lessons.filter(l => sectionOf(l).teacherId === t.id), week - away.get(t.id)!.size)),
    ...(input.enrollments.length ? [] : groups.map(g => load(g.name, lessons.filter(l => l.groupIds.includes(g.id)), week))),
    ...(Object.keys(ROOM_TYPES) as RoomType[]).map(type => load(ROOM_TYPES[type],
      lessons.filter(l => sectionOf(l).roomType === type), week * input.rooms.filter(r => r.type === type).length)),
  ]
    .filter(l => l.needed > 0 && l.needed >= 0.8 * l.available)
    .sort((a, b) => b.needed / b.available - a.needed / a.available)
    .slice(0, 5)
  return { obstacles, tightest }
}

type Shortage = { tasks: Task[]; needed: number; available: number }

/**
 * Finds lessons that together need more hours than there are cells for them, by giving every hour a cell of its own
 * (bipartite matching). It ignores that a lesson's hours belong together, so whatever fails here fails in reality.
 */
function shortage(tasks: Task[], lanes: number): Shortage | undefined {
  const users = new Map<number, Task[]>()
  /** Makes room for one more hour of the task, moving others out of the way. */
  const seat = (task: Task, seen: Set<number>): boolean => {
    for (const cell of task.cells) {
      if (seen.has(cell)) continue
      seen.add(cell)
      const here = users.get(cell) ?? []
      if (here.length < lanes) {
        users.set(cell, [...here, task])
        return true
      }
      for (let i = 0; i < here.length; i++) {
        if (seat(here[i], seen)) {
          here[i] = task
          return true
        }
      }
    }
    return false
  }
  for (const task of tasks) {
    for (let hour = 0; hour < task.lesson.duration; hour++) {
      const seen = new Set<number>()
      if (task.cells.size && seat(task, seen)) continue
      // Every cell that was tried is full, and with lessons that have no other cells either.
      const lack = (list: Task[]): Shortage => ({
        tasks: list,
        needed: sum(list.map(t => t.lesson.duration)),
        available: lanes * new Set(list.flatMap(t => [...t.cells])).size,
      })
      let found = lack(tasks.filter(t => [...t.cells].every(c => seen.has(c))))
      if (found.needed <= found.available) return undefined // a pinned lesson running past the end of the day
      for (const t of found.tasks) {
        const fewer = lack(found.tasks.filter(x => x !== t))
        // The fewer lessons it takes to show the problem, the easier it is to see.
        if (fewer.needed > fewer.available) found = fewer
      }
      return found.tasks.every(t => t.pinned) ? undefined : found // clashing pins are reported as such
    }
  }
  return undefined
}

const blocks = (...args: Parameters<typeof blocksByDay>) => sum(blocksByDay(...args))

/** How many separate blocks of so many periods in a row fit into the cells of each day. */
function blocksByDay(input: PlanInput, cells: Set<number>, blocked: Set<number>, length: number): number[] {
  const periods = input.grid.periods.length
  return input.grid.days.map((_, d) => {
    let count = 0
    let run = 0
    for (let p = 0; p < periods; p++) {
      const cell = d * periods + p
      run = cells.has(cell) && !blocked.has(cell) ? run + 1 : 0
      if (run === length) {
        count++
        run = 0
      }
      if (input.grid.breakAfter.includes(p)) run = 0
    }
    return count
  })
}

const awayCells = (input: PlanInput, teacher: Teacher) => slotCells(input, teacher.unavailable)

function slotCells(input: PlanInput, slots: Slot[]): Set<number> {
  const { days, periods } = input.grid
  return new Set(slots.filter(s => days.includes(s.day) && s.period < periods.length)
    .map(s => days.indexOf(s.day) * periods.length + s.period))
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)
const lowerFirst = (text: string) => lower(text[0]) + text.slice(1)
const some = (names: string[]) => names.length > 4 ? t(`${names.slice(0, 3).join(', ')} ve ${names.length - 3} ders daha`, `${names.slice(0, 3).join(', ')} and ${names.length - 3} more lessons`) : names.join(', ')
