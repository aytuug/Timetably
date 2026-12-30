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
        problem: `“${section.name}” aralıksız ${duration} saat istiyor, ama hiçbir günde bu kadar uzun bir bölüm yok.`,
        fix: 'Haftalık saatlerini daha kısa parçalara böl, örneğin 4 yerine 2+2.',
      })
    } else if (!starts.length) {
      once(`time ${section.id}`, {
        problem: closed.size
          ? `“${section.name}” hiçbir saate sığmıyor: dersin olabileceği ve ${teacher.name} için uygun aralıksız ${duration} saat yok.`
          : `“${section.name}” hiçbir saate sığmıyor: ${teacher.name} haftanın hiçbir gününde aralıksız ${duration} saat müsait değil.`,
        fix: `Öğretmenin müsait saatlerini${closed.size ? ' ya da dersin olabileceği saatleri' : ''} artır ya da dersin haftalık saatlerini böl.`,
      })
    }
    const sameType = input.rooms.filter(r => r.type === section.roomType)
    const largest = Math.max(0, ...sameType.map(r => r.capacity))
    if (!sameType.length) {
      const all = lessons.filter(l => sectionOf(l).roomType === section.roomType)
      once(`type ${section.roomType}`, {
        problem: `${some(names(all))} için ${lower(ROOM_TYPES[section.roomType])} gerekiyor, ama bu türde mekân yok.`,
        fix: 'Bu türde bir mekân ekle ya da derslerin mekân türünü değiştir.',
      })
    } else if (largest < studentCount) {
      once(`room ${section.id}`, {
        problem: `“${section.name}” ${studentCount} öğrenci alıyor, ama en büyük ${lower(ROOM_TYPES[section.roomType])} ${largest} kişilik.`,
        fix: 'Daha büyük bir mekân ekle ya da dersi şubelere böl.',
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
      problem: `Sabitlenen ${detail ? some(involved) : involved.join(' ve ')} kurala uymuyor: ${lowerFirst(RULES[rule])}${detail ? ` (${detail})` : ''}.`,
      fix: involved.length > 1 ? 'Birinin sabitini kaldır ya da yerini değiştir.' : 'Sabitini kaldır ya da yerini değiştir.',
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
      once(`limit ${who}`, { problem: `${who} günde en çok ${hours} saat ders olabilir, ama “${sectionOf(long.lesson).name}” tek seferde ${long.lesson.duration} saat.`, fix: 'Dersin haftalık saatlerini böl ya da günlük sınırı yükselt.' })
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
      const limits = [hours < Infinity && `günde en çok ${hours} saat`, freeDays > 0 && `haftada ${freeDays} boş gün`].filter(Boolean).join(' ve ')
      once(`limit ${who}`, {
        problem: length === 1
          ? `${who} toplam ${needed} saat ders var, ama ${limits} kuralıyla en çok ${available} saat yapılabilir.`
          : `${who} aralıksız ${length} saatlik ${needed} boşluk gerekiyor, ama ${limits} kuralıyla en çok ${available} tane çıkıyor.`,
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
      compareDays(own, `${teacher.name} için`, hours, freeDays, 'Günlük sınırı yükselt, boş gün sayısını azalt ya da bir dersini başka bir öğretmene ver.')
    }
    compare(own, [{ blocked: pinnedCells(own) }], (kind, facts) => kind === 'hours'
      ? {
          problem: `${teacher.name}: ${facts.all ? 'dersleri' : some(names(facts.tasks.map(t => t.lesson)))} toplam ${facts.needed} saat tutuyor, ama bunlara uygun yalnızca ${facts.available} saat var.`,
          fix: 'Müsait saatlerini artır ya da derslerinden birini başka bir öğretmene ver.',
        }
      : {
          problem: `${teacher.name}: aralıksız ${facts.length} saatlik ${facts.needed} boşluk gerekiyor, ama müsait olduğu saatlerden en çok ${facts.available} tane çıkıyor.`,
          fix: 'Müsait saatlerini artır ya da uzun derslerinden birini böl, örneğin 2 yerine 1+1.',
        })
  }
  for (const group of groups) {
    const own = tasks.filter(t => t.lesson.groupIds.includes(group.id))
    const daily = strict('Group daily hours') ? groupLimit(input) : Infinity
    if (daily < Infinity) {
      compareDays(own, input.enrollments.length ? `${some(names(own.map(t => t.lesson)))} derslerini alan öğrenciler için` : `${group.name} için`,
        daily, 0, 'Günlük sınırı yükselt, ders saatlerini azalt ya da haftaya gün ekle.')
    }
    // Groups made from enrollments have no name that anybody knows.
    const who = input.enrollments.length ? 'Aynı öğrencilerin aldığı' : `${group.name}:`
    compare(own, [{ blocked: pinnedCells(own) }], (kind, facts) => {
      const which = facts.all && !input.enrollments.length ? 'dersleri' : some(names(facts.tasks.map(t => t.lesson)))
      return kind === 'hours'
        ? {
            problem: `${who} ${which} toplam ${facts.needed} saat tutuyor, ama bunlara uygun yalnızca ${facts.available} saat var.`,
            fix: facts.available === week ? 'Ders saatlerini azalt ya da haftaya saat veya gün ekle.' : 'Bu derslerin öğretmenlerinin müsait saatlerini artır.',
          }
        : {
            problem: `${who} ${which} için aralıksız ${facts.length} saatlik ${facts.needed} boşluk gerekiyor, ama en çok ${facts.available} tane çıkıyor.`,
            fix: 'Uzun derslerden birini böl, örneğin 2 yerine 1+1.',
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
      const what = `${ROOM_TYPES[type]}${rooms.length < input.rooms.filter(r => r.type === type).length ? ` (en az ${size} kişilik)` : ''}`
      const found = compare(own, rooms.map(r => ({ blocked: pinnedCells(inRoom(r.id)) })), (kind, facts) => kind === 'hours'
        ? {
            problem: `${what}: ${facts.all ? 'dersler' : some(names(facts.tasks.map(t => t.lesson)))} toplam ${facts.needed} saat istiyor, ama ${rooms.length} mekânda bunlara uygun ${facts.available} saat var.`,
            fix: 'Bu türde bir mekân ekle ya da bazı derslerin mekân türünü değiştir.',
          }
        : {
            problem: `${what}: aralıksız ${facts.length} saatlik ${facts.needed} boşluk gerekiyor, ama ${rooms.length} mekânda en çok ${facts.available} tane çıkıyor.`,
            fix: 'Bu türde bir mekân ekle ya da uzun derslerden birini böl.',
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
          problem: `“${section.name}” haftada ${tooMany.needed} ayrı gün istiyor, ama yalnızca ${tooMany.available} gün uygun.`,
          fix: 'Kurallar sekmesinde “Aynı dersin iki oturumu aynı günde” kuralını tercih yap ya da oturumları birleştir.',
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
const lower = (text: string) => text.toLocaleLowerCase('tr')
const lowerFirst = (text: string) => lower(text[0]) + text.slice(1)
const some = (names: string[]) => names.length > 4 ? `${names.slice(0, 3).join(', ')} ve ${names.length - 3} ders daha` : names.join(', ')
