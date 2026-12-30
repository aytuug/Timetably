import { FileError } from '../files'
import { language, t, type Language } from '../language'
import { ALL_DAYS, DAY_NAMES, DAYS, ROOM_TYPE_NAMES, ROOM_TYPES } from '../labels'
import { EMPTY_PLAN, time, unavailableText } from '../logic'
import type { Day, Group, Limits, Period, PlanInput, Room, RoomType, Section, Slot, Teacher } from '../types'
import { readWorkbook, writeWorkbook, type Cell, type ReadCell, type ReadSheet, type Sheet } from './workbook'

/**
 * Filling in a plan's data with Excel: the workbook people edit, and reading it back. Sheets and columns are known
 * here by their Turkish names; files are written in the language of the site and read in either.
 */

const COLUMNS = {
  Saatler: ['Başlangıç', 'Bitiş', 'Sonrasında uzun ara'],
  Öğretmenler: ['Ad', 'Gelemediği saatler', 'Günde en çok saat', 'Boş gün sayısı'],
  Mekânlar: ['Ad', 'Tür', 'Kapasite'],
  Gruplar: ['Ad', 'Öğrenci sayısı'],
  Dersler: ['Ad', 'Öğretmen', 'Haftalık saatler', 'Mekân türü', 'Tercih edilen mekân', 'Gruplar', 'Olamayacağı saatler'],
  'Öğrenci kayıtları': ['Öğrenci no', 'Ders'],
}
/** Files made before these existed are still welcome. */
const NEW_COLUMNS = ['Günde en çok saat', 'Boş gün sayısı', 'Olamayacağı saatler']
const TEACHER_LIMIT = 'Öğretmen günde en çok (saat)'
const GROUP_LIMIT = 'Öğrenci günde en çok (saat)'
type TableName = keyof typeof COLUMNS

const ENGLISH: Record<string, string> = {
  Genel: 'General', Saatler: 'Periods', Öğretmenler: 'Teachers', Mekânlar: 'Rooms', Gruplar: 'Groups', Dersler: 'Lessons',
  'Öğrenci kayıtları': 'Enrollments',
  'Plan adı': 'Plan name', 'Ders günleri': 'School days', [TEACHER_LIMIT]: 'Most hours a day for a teacher', [GROUP_LIMIT]: 'Most hours a day for students',
  Başlangıç: 'Start', Bitiş: 'End', 'Sonrasında uzun ara': 'Long break after', Evet: 'Yes', Hayır: 'No',
  Ad: 'Name', 'Gelemediği saatler': 'Unavailable hours', 'Günde en çok saat': 'Most hours a day', 'Boş gün sayısı': 'Free days',
  Tür: 'Type', Kapasite: 'Capacity', 'Öğrenci sayısı': 'Students',
  Öğretmen: 'Teacher', 'Haftalık saatler': 'Weekly hours', 'Mekân türü': 'Room type', 'Tercih edilen mekân': 'Preferred room',
  'Olamayacağı saatler': 'Hours not possible', 'Öğrenci no': 'Student no.', Ders: 'Lesson',
}
const wordIn = (lang: Language, turkish: string) => (lang === 'en' ? ENGLISH[turkish] : turkish)
const word = (turkish: string) => wordIn(language, turkish)

const HELP = t([
  'Nasıl doldurulur?',
  'Örnek satırları silip kendi verilerini yaz. Sayfa ve sütun adlarını değiştirme.',
  '',
  'Genel: Planın adı ve ders yapılan günler (virgülle ayır).',
  '     Günde en çok kaç saat ders olabileceğini de yazabilirsin; sınır yoksa boş bırak.',
  'Saatler: Her ders saati bir satır. Öğle arası gibi uzun bir aradan önceki satıra Evet yaz.',
  'Öğretmenler: Gelemediği saatleri gün ve ders saati sırasıyla yaz. Örnek: Pazartesi 1-4; Cuma 7; Salı',
  '     (Pazartesi ilk dört ders, cuma yedinci ders ve salı bütün gün gelemiyor.)',
  '     Günde en çok saat ve boş gün sayısı isteğe bağlıdır. Boş gün sayısı 1 ise haftada en az bir gün dersi olmaz.',
  'Mekânlar: Türü listeden seç.',
  'Gruplar: Bütün derslere birlikte giren öğrenciler. Sınıf bazı derslerde bölünüyorsa her yarıyı ayrı yaz.',
  'Dersler: Haftalık saatler 2+2+1 ise ders iki kez ikişer, bir kez bir saat yapılır.',
  '     Öğretmen, mekân ve grup adları kendi sayfalarındakilerle aynı olmalı. Birden çok grubu ; ile ayır.',
  '     Olamayacağı saatler isteğe bağlıdır ve öğretmenlerdeki gibi yazılır.',
  'Öğrenci kayıtları: Yalnızca öğrencilerin tek tek ders seçtiği üniversiteler içindir. Her öğrencinin her dersi',
  '     bir satırdır. Bunu doldurursan Gruplar sayfasını ve sütununu boş bırak.',
  '',
  'Kuralların önemi, sabitlenen dersler ve oluşturulan program bu dosyada yer almaz; onlar için sitedeki “Yedek indir”.',
], [
  'How to fill this in',
  'Replace the example rows with your own data. Do not change the names of sheets and columns.',
  '',
  'General: The name of the plan and the school days, separated by commas.',
  '     You can also enter the most hours of lessons a day; leave it empty if there is no limit.',
  'Periods: One row for each period. Write Yes in the row before a long break such as lunch.',
  'Teachers: Give unavailable hours as a day and the numbers of the periods. Example: Monday 1-4; Friday 7; Tuesday',
  '     (Not available on Monday for the first four periods, on Friday for the seventh, and on Tuesday all day.)',
  '     Most hours a day and free days are optional. With 1 free day there is at least one day a week without lessons.',
  'Rooms: Choose the type from the list.',
  'Groups: Students who attend all lessons together. If a class is split for some lessons, enter each half separately.',
  'Lessons: Weekly hours of 2+2+1 mean that the lesson takes place twice for two hours and once for one hour.',
  '     Names of teachers, rooms and groups have to match those on their own sheets. Separate several groups with ;',
  '     Hours not possible are optional and written like those of teachers.',
  'Enrollments: Only for universities where students choose their courses one by one. Each course of each student',
  '     is one row. If you fill this in, leave the Groups sheet and column empty.',
  '',
  'The importance of rules, pinned lessons and the timetable are not in this file; use “Download backup” on the site for those.',
])

/** A small filled-in example, which explains the format better than empty columns. */
const EXAMPLE: PlanInput = {
  ...EMPTY_PLAN,
  name: t('Örnek Okul', 'Sample School'),
  rooms: [
    { id: 'r1', name: t('9-A Dersliği', '9-A Classroom'), capacity: 30, type: 'CLASSROOM' },
    { id: 'r2', name: t('Spor Salonu', 'Sports Hall'), capacity: 60, type: 'SPORTS_HALL' },
  ],
  teachers: [
    { id: 't1', name: t('Ayşe Yılmaz', 'Alice Miller'), unavailable: [{ day: 'MONDAY', period: 0 }, { day: 'MONDAY', period: 1 }, { day: 'FRIDAY', period: 6 }] },
    { id: 't2', name: t('Mehmet Demir', 'Mark Davis'), unavailable: [] },
  ],
  groups: [{ id: 'g1', name: t('9-A Kızlar', '9-A Girls'), size: 14 }, { id: 'g2', name: t('9-A Erkekler', '9-A Boys'), size: 15 }],
  sections: [
    { id: 's1', name: t('9-A Matematik', '9-A Maths'), teacherId: 't1', meetings: [2, 2, 1], roomType: 'CLASSROOM', preferredRoomId: 'r1', groupIds: ['g1', 'g2'] },
    { id: 's2', name: t('9-A Beden Eğitimi', '9-A PE'), teacherId: 't2', meetings: [2], roomType: 'SPORTS_HALL', preferredRoomId: null, groupIds: ['g1', 'g2'] },
  ],
}

export const templateWorkbook = () => dataWorkbook(EXAMPLE)

export function dataWorkbook(input: PlanInput) {
  const nameIn = (list: { id: string; name: string }[]) => {
    const names = new Map(list.map(x => [x.id, x.name]))
    return (id: string | null) => (id && names.get(id)) || ''
  }
  const [teacher, room, group, section] = [input.teachers, input.rooms, input.groups, input.sections].map(nameIn)
  const table = (name: TableName, widths: number[], rows: (string | number)[][], choices?: Sheet['choices']): Sheet => ({
    name: word(name),
    widths,
    choices,
    textColumns: true,
    headerRow: 0,
    rows: [
      COLUMNS[name].map((column): Cell => ({ value: word(column), style: 'header' })),
      ...rows.map(row => row.map((value): Cell => ({ value, style: typeof value === 'number' ? 'plain' : 'text' }))),
    ],
  })
  const types = Object.values(ROOM_TYPES)
  return writeWorkbook([
    { name: t('Açıklama', 'Help'), widths: [110], rows: HELP.map((value, i) => [{ value, style: i ? 'plain' : 'title' }]) },
    {
      name: word('Genel'),
      widths: [30, 60],
      rows: [
        [{ value: word('Plan adı'), style: 'header' }, { value: input.name, style: 'text' }],
        [{ value: word('Ders günleri'), style: 'header' }, { value: input.grid.days.map(d => DAYS[d]).join(', '), style: 'text' }],
        [{ value: word(TEACHER_LIMIT), style: 'header' }, { value: input.limits?.teacherHours ?? '' }],
        [{ value: word(GROUP_LIMIT), style: 'header' }, { value: input.limits?.groupHours ?? '' }],
      ],
    },
    table('Saatler', [14, 14, 24],
      input.grid.periods.map((p, i) => [time(p.start), time(p.end), input.grid.breakAfter.includes(i) ? word('Evet') : '']),
      [{ column: 2, values: [word('Evet')] }]),
    table('Öğretmenler', [32, 60, 20, 16], input.teachers.map(t =>
      [t.name, unavailableText(input, t.unavailable), t.maxHours ?? '', t.freeDays ?? ''])),
    table('Mekânlar', [32, 26, 12], input.rooms.map(r => [r.name, ROOM_TYPES[r.type], r.capacity]), [{ column: 1, values: types }]),
    table('Gruplar', [32, 16], input.groups.map(g => [g.name, g.size])),
    table('Dersler', [32, 28, 18, 26, 26, 50, 40],
      input.sections.map(s => [s.name, teacher(s.teacherId), s.meetings.join('+'), ROOM_TYPES[s.roomType],
        room(s.preferredRoomId), s.groupIds.map(group).join('; '), unavailableText(input, s.unavailable ?? [])]),
      [{ column: 1, values: { sheet: word('Öğretmenler') } }, { column: 3, values: types }, { column: 4, values: { sheet: word('Mekânlar') } }]),
    table('Öğrenci kayıtları', [20, 32], input.enrollments.map(e => [e.studentId, section(e.sectionId)]),
      [{ column: 1, values: { sheet: word('Dersler') } }]),
  ])
}

/** People do not type names the same way twice: ignores case and extra spaces. */
const key = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase(language)
/** For our own words, which may be in either language: "SALI" and "TIMES" lose their capitals differently. */
const same = (a: string, b: string) => plain(a) === plain(b)
const plain = (text: string) => key(text.replace(/[Iıİ]/g, 'i'))

/** Reads a workbook laid out like the template. Whatever has a name gets the name as its id. */
export function readDataWorkbook(data: Uint8Array): PlanInput {
  let sheets: ReadSheet[]
  try {
    sheets = readWorkbook(data)
  } catch {
    throw new FileError([t('Dosya okunamadı. Şifresiz bir Excel dosyası (.xlsx) olduğundan emin ol.', 'The file could not be read. Make sure that it is an Excel file (.xlsx) without a password.')])
  }
  const reader = new Reader(sheets)
  const input = reader.read()
  if (reader.problems.length) throw new FileError([...new Set(reader.problems)])
  return input
}

/** One filled row of a table. */
type Line = { where: string; has: (column: string) => boolean; value: (column: string) => ReadCell | undefined; text: (column: string) => string }

const textOf = (value: ReadCell | undefined) =>
  // The way it looks in Excel, so that messages quote what people see.
  (typeof value === 'number' ? String(value).replace('.', t(',', '.')) : (value ?? '')).trim()

class Reader {
  readonly problems: string[] = []

  /** The language of the file, which need not be that of the site. */
  private readonly language: Language

  constructor(private readonly sheets: ReadSheet[]) {
    const known = (lang: Language) => ['Genel', ...Object.keys(COLUMNS)].filter(name => sheets.some(s => same(s.name, wordIn(lang, name)))).length
    const other = language === 'en' ? 'tr' : 'en'
    this.language = known(other) > known(language) ? other : language
  }

  /** What the file calls it. */
  private word(turkish: string) {
    return wordIn(this.language, turkish)
  }


  read(): PlanInput {
    const name = this.general('Plan adı')
    if (name.length > 200) this.problems.push(t(`${this.word('Genel')}: ${this.word('Plan adı')} en çok 200 harf olabilir.`, `${this.word('Genel')}: ${this.word('Plan adı')} can have at most 200 characters.`))
    const days = this.days()
    const { periods, breakAfter } = this.periods()

    const teacherIds = new Map<string, string>()
    const teachers: Teacher[] = []
    for (const line of this.lines('Öğretmenler')) {
      const id = this.newName(line, teacherIds)
      const unavailable = this.unavailable(line, 'Gelemediği saatler', days, periods.length)
      const limits = {
        ...(line.has('Günde en çok saat') && { maxHours: this.limit(line, 'Günde en çok saat', 1, 24) }),
        ...(line.has('Boş gün sayısı') && { freeDays: this.limit(line, 'Boş gün sayısı', 0, 7) }),
      }
      if (id) teachers.push({ id, name: id, unavailable, ...limits })
    }
    const roomIds = new Map<string, string>()
    const rooms: Room[] = []
    for (const line of this.lines('Mekânlar')) {
      const id = this.newName(line, roomIds)
      const type = this.roomType(line, 'Tür')
      const capacity = this.count(line, 'Kapasite')
      if (id) rooms.push({ id, name: id, type, capacity })
    }
    const groupIds = new Map<string, string>()
    const groups: Group[] = []
    for (const line of this.lines('Gruplar')) {
      const id = this.newName(line, groupIds)
      const size = this.count(line, 'Öğrenci sayısı')
      if (id) groups.push({ id, name: id, size })
    }

    // Several lessons may share a name; only enrollments have to tell them apart.
    const sectionIds = new Map<string, string[]>()
    const used = new Set<string>()
    const sections: Section[] = []
    for (const line of this.lines('Dersler')) {
      const name = this.required(line, 'Ad')
      let id = name
      for (let i = 2; used.has(id); i++) id = `${name} (${i})`
      used.add(id)
      sectionIds.set(key(name), [...(sectionIds.get(key(name)) ?? []), id])
      sections.push({
        id,
        name,
        teacherId: this.reference(line, 'Öğretmen', teacherIds, 'Öğretmenler', true) ?? '',
        meetings: this.meetings(line, periods.length),
        roomType: this.roomType(line, 'Mekân türü'),
        preferredRoomId: this.reference(line, 'Tercih edilen mekân', roomIds, 'Mekânlar', false),
        groupIds: this.groupsOf(line, groupIds),
        ...(line.has('Olamayacağı saatler') && { unavailable: this.unavailable(line, 'Olamayacağı saatler', days, periods.length) }),
      })
    }

    const enrollments = new Map<string, PlanInput['enrollments'][number]>()
    for (const line of this.lines('Öğrenci kayıtları', false)) {
      const studentId = this.required(line, 'Öğrenci no')
      const name = this.required(line, 'Ders')
      if (!studentId || !name) continue
      const ids = sectionIds.get(key(name)) ?? []
      if (ids.length === 1) enrollments.set(JSON.stringify([studentId, ids[0]]), { studentId, sectionId: ids[0] })
      else if (ids.length) this.problem(line, t(`“${name}” adında birden çok ders var; ${this.word('Dersler')} sayfasında adlarını ayır.`, `There are several lessons called “${name}”; tell them apart on the sheet ${this.word('Dersler')}.`))
      else this.problem(line, t(`“${name}” ${this.word('Dersler')} sayfasında yok.`, `“${name}” is not on the sheet ${this.word('Dersler')}.`))
    }
    if (enrollments.size && groups.length) {
      this.problems.push(t(`Hem ${this.word('Gruplar')} hem ${this.word('Öğrenci kayıtları')} dolu. Yalnızca birini kullan.`, `Both ${this.word('Gruplar')} and ${this.word('Öğrenci kayıtları')} are filled in. Use only one of them.`))
    }
    return {
      name, grid: { days, periods, breakAfter }, rooms, teachers, groups, sections,
      enrollments: [...enrollments.values()], limits: this.limits(), weights: {}, pins: [],
    }
  }

  private limits(): Limits {
    const limits: Limits = {}
    for (const [key_, label] of [['teacherHours', TEACHER_LIMIT], ['groupHours', GROUP_LIMIT]] as const) {
      const row = [...(this.sheet('Genel', false)?.rows.values() ?? [])].find(r => same(textOf(r.get(0)), this.word(label)))
      if (!row) continue
      const text = textOf(row.get(1))
      if (text && !between(text, 1, 24)) this.problems.push(t(`${this.word('Genel')}: “${this.word(label)}” 1 ile 24 arasında bir tam sayı olmalı ya da boş kalmalı.`, `${this.word('Genel')}: “${this.word(label)}” has to be a whole number from 1 to 24, or empty.`))
      limits[key_] = text ? Number(text) : null
    }
    return limits
  }

  private limit(line: Line, column: string, min: number, max: number): number | null {
    const text = line.text(column)
    if (text && !between(text, min, max)) this.problem(line, t(`“${this.word(column)}” ${min} ile ${max} arasında bir tam sayı olmalı ya da boş kalmalı.`, `“${this.word(column)}” has to be a whole number from ${min} to ${max}, or empty.`))
    return text ? Number(text) : null
  }

  private general(label: string): string {
    const sheet = this.sheet('Genel', true)
    if (!sheet) return ''
    for (const row of sheet.rows.values()) {
      if (same(textOf(row.get(0)), this.word(label)) && textOf(row.get(1))) return textOf(row.get(1))
    }
    this.problems.push(t(`${this.word('Genel')}: “${this.word(label)}” boş.`, `${this.word('Genel')}: “${this.word(label)}” is empty.`))
    return ''
  }

  private days(): Day[] {
    const found = new Set<Day>()
    for (const part of this.general('Ders günleri').split(/[,;\n]/)) {
      if (!part.trim()) continue
      const day = dayNamed(part)
      if (day) found.add(day)
      else this.problems.push(t(`${this.word('Genel')}: “${part.trim()}” bir gün adı değil.`, `${this.word('Genel')}: “${part.trim()}” is not the name of a day.`))
    }
    return ALL_DAYS.filter(day => found.has(day))
  }

  private periods(): { periods: Period[]; breakAfter: number[] } {
    const periods: Period[] = []
    const breakAfter: number[] = []
    for (const line of this.lines('Saatler')) {
      const start = this.time(line, 'Başlangıç')
      const end = this.time(line, 'Bitiş')
      if (!start || !end) continue
      if (start >= end) this.problem(line, t('Bitiş, başlangıçtan sonra olmalı.', 'The end has to be after the start.'))
      else if (periods.length && start < periods.at(-1)!.end) this.problem(line, t('Önceki ders saati bitmeden başlıyor.', 'Starts before the previous period ends.'))
      const then = line.text('Sonrasında uzun ara')
      const says = (answer: string) => same(then, answer) || same(then, ENGLISH[answer])
      if (says('Evet')) breakAfter.push(periods.length)
      else if (then && !says('Hayır')) this.problem(line, t(`“${this.word('Sonrasında uzun ara')}” sütununa ${this.word('Evet')} yaz ya da boş bırak.`, `Write ${this.word('Evet')} in the column “${this.word('Sonrasında uzun ara')}” or leave it empty.`))
      periods.push({ start, end })
    }
    if (!periods.length || periods.length > 24) this.problems.push(t(`${this.word('Saatler')}: 1 ile 24 arasında ders saati olmalı.`, `${this.word('Saatler')}: there have to be 1 to 24 periods.`))
    return { periods, breakAfter }
  }

  /** As text, or the fraction of a day that Excel makes of a time. */
  private time(line: Line, column: string): string | undefined {
    const value = line.value(column)
    let hours, minutes
    if (typeof value === 'number' && value >= 0 && value < 1) {
      const total = Math.round(value * 24 * 60)
      hours = Math.floor(total / 60)
      minutes = total % 60
    } else {
      const text = this.required(line, column)
      if (!text) return undefined
      const match = text.match(/^(\d{1,2})[:.](\d{2})(?::00)?$/)
      hours = Number(match?.[1] ?? 99)
      minutes = Number(match?.[2])
      if (hours > 23 || minutes > 59) {
        this.problem(line, t(`“${text}” bir saat değil. 09:00 gibi yaz.`, `“${text}” is not a time. Write it like 09:00.`))
        return undefined
      }
    }
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
  }

  private unavailable(line: Line, column: string, days: Day[], periods: number): Slot[] {
    const slots = new Map<string, Slot>()
    for (const part of line.text(column).split(/[,;\n]/).map(p => p.trim())) {
      if (!part) continue
      const match = part.match(/^(\p{L}+)(?:\s+(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?)?\.?$/u)
      const day = match && dayNamed(match[1])
      if (!day) {
        this.problem(line, t(`“${part}” anlaşılmadı. “Pazartesi 1-4; Cuma 7; Salı” gibi yaz.`, `“${part}” was not understood. Write it like “Monday 1-4; Friday 7; Tuesday”.`))
        continue
      }
      const from = Number(match[2] ?? 1)
      const to = match[2] ? Number(match[3] ?? from) : periods
      if (from < 1 || to > periods || from > to) {
        this.problem(line, t(`“${part}”: ders saatleri 1 ile ${periods} arasında olmalı.`, `“${part}”: periods have to be from 1 to ${periods}.`))
      } else if (days.includes(day)) {
        for (let period = from - 1; period < to; period++) slots.set(day + period, { day, period })
      }
    }
    return [...slots.values()]
  }

  private meetings(line: Line, periods: number): number[] {
    const text = this.required(line, 'Haftalık saatler')
    if (!text) return []
    const meetings = /^\d{1,2}(\s*\+\s*\d{1,2})*$/.test(text) ? text.split('+').map(Number) : []
    if (!meetings.length || meetings.includes(0)) {
      this.problem(line, t(`“${text}” anlaşılmadı. Haftalık saatleri 2+2+1 gibi yaz.`, `“${text}” was not understood. Write weekly hours like 2+2+1.`))
    } else if (periods && Math.max(...meetings) > periods) {
      this.problem(line, t(`Bir günde yalnızca ${periods} ders saati var; “${text}” sığmaz. 2+2+1 gibi böl.`, `A day has only ${periods} periods; “${text}” does not fit. Split it like 2+2+1.`))
    }
    return meetings
  }

  /** Separated by semicolons, or by commas as long as no group has a comma in its name. */
  private groupsOf(line: Line, known: Map<string, string>): string[] {
    const found = new Set<string>()
    for (const part of line.text('Gruplar').split(/[;\n]/)) {
      for (const piece of known.has(key(part)) ? [part] : part.split(',')) {
        const id = known.get(key(piece))
        if (id) found.add(id)
        else if (piece.trim()) this.problem(line, t(`“${piece.trim()}” ${this.word('Gruplar')} sayfasında yok.`, `“${piece.trim()}” is not on the sheet ${this.word('Gruplar')}.`))
      }
    }
    return [...found]
  }

  private roomType(line: Line, column: string): RoomType {
    const text = this.required(line, column)
    const type = Object.entries(ROOM_TYPE_NAMES).find(([, names]) => names.some(name => same(name, text)))?.[0]
    if (text && !type) {
      this.problem(line, t(`“${text}” bir mekân türü değil. Şunlardan biri olmalı: ${Object.values(ROOM_TYPES).join(', ')}.`, `“${text}” is not a room type. It has to be one of these: ${Object.values(ROOM_TYPES).join(', ')}.`))
    }
    return (type ?? 'CLASSROOM') as RoomType
  }

  private count(line: Line, column: string): number {
    const text = this.required(line, column)
    if (text && !/^0*[1-9]\d{0,5}$/.test(text)) {
      this.problem(line, t(`“${this.word(column)}” pozitif bir tam sayı olmalı, “${text}” değil.`, `“${this.word(column)}” has to be a positive whole number, not “${text}”.`))
    }
    return Number(text)
  }

  private newName(line: Line, known: Map<string, string>): string | undefined {
    const name = this.required(line, 'Ad')
    if (!name) return undefined
    if (known.has(key(name))) {
      this.problem(line, t(`“${name}” bu sayfada ikinci kez geçiyor.`, `“${name}” is on this sheet twice.`))
      return undefined
    }
    known.set(key(name), name)
    return name
  }

  private reference(line: Line, column: string, known: Map<string, string>, sheet: TableName, required: boolean): string | null {
    const name = required ? this.required(line, column) : line.text(column)
    if (!name) return null
    const id = known.get(key(name))
    if (!id) this.problem(line, t(`“${name}” ${this.word(sheet)} sayfasında yok.`, `“${name}” is not on the sheet ${this.word(sheet)}.`))
    return id ?? null
  }

  private required(line: Line, column: string): string {
    const text = line.text(column)
    if (!text) this.problem(line, t(`“${this.word(column)}” boş.`, `“${this.word(column)}” is empty.`))
    return text
  }

  private lines(name: TableName, required = true): Line[] {
    const sheet = this.sheet(name, required)
    if (!sheet) return []
    const columns = new Map([...(sheet.rows.get(1) ?? [])].map(([index, value]) => [plain(textOf(value)), index]))
    const at = (column: string) => columns.get(plain(this.word(column)))
    const missing = COLUMNS[name].filter(column => at(column) === undefined && !NEW_COLUMNS.includes(column))
    if (missing.length) {
      this.problems.push(t(`${this.word(name)}: ilk satırda şu sütunlar eksik: ${missing.map(c => this.word(c)).join(', ')}.`, `${this.word(name)}: these columns are missing from the first row: ${missing.map(c => this.word(c)).join(', ')}.`))
      return []
    }
    return [...sheet.rows]
      .filter(([number]) => number > 1)
      .map(([number, cells]): Line => {
        const value = (column: string) => cells.get(at(column) ?? -1)
        return { where: t(`${this.word(name)}, ${number}. satır`, `${this.word(name)}, row ${number}`), has: column => at(column) !== undefined, value, text: column => textOf(value(column)) }
      })
      .filter(line => COLUMNS[name].some(line.text))
  }

  private sheet(name: string, required: boolean): ReadSheet | undefined {
    const sheet = this.sheets.find(s => same(s.name, this.word(name)))
    if (!sheet && required) this.problems.push(t(`“${this.word(name)}” sayfası yok. Şablondaki sayfa adlarını değiştirme.`, `There is no sheet “${this.word(name)}”. Do not change the names of the sheets in the template.`))
    return sheet
  }

  private problem(line: Line, message: string) {
    this.problems.push(`${line.where}: ${message}`)
  }
}

const between = (text: string, min: number, max: number) => /^\d{1,2}$/.test(text) && Number(text) >= min && Number(text) <= max
const dayNamed = (text: string) => ALL_DAYS.find(day => DAY_NAMES[day].some(name => same(name, text)))
