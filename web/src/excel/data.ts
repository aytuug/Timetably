import { FileError } from '../files'
import { ALL_DAYS, DAYS, ROOM_TYPES } from '../labels'
import { EMPTY_PLAN, time, unavailableText } from '../logic'
import type { Day, Group, Limits, Period, PlanInput, Room, RoomType, Section, Slot, Teacher } from '../types'
import { readWorkbook, writeWorkbook, type Cell, type ReadCell, type ReadSheet, type Sheet } from './workbook'

/** Filling in a plan's data with Excel: the workbook people edit, and reading it back. */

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

const HELP = [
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
]

/** A small filled-in example, which explains the format better than empty columns. */
const EXAMPLE: PlanInput = {
  ...EMPTY_PLAN,
  name: 'Örnek Okul',
  rooms: [
    { id: 'r1', name: '9-A Dersliği', capacity: 30, type: 'CLASSROOM' },
    { id: 'r2', name: 'Spor Salonu', capacity: 60, type: 'SPORTS_HALL' },
  ],
  teachers: [
    { id: 't1', name: 'Ayşe Yılmaz', unavailable: [{ day: 'MONDAY', period: 0 }, { day: 'MONDAY', period: 1 }, { day: 'FRIDAY', period: 6 }] },
    { id: 't2', name: 'Mehmet Demir', unavailable: [] },
  ],
  groups: [{ id: 'g1', name: '9-A Kızlar', size: 14 }, { id: 'g2', name: '9-A Erkekler', size: 15 }],
  sections: [
    { id: 's1', name: '9-A Matematik', teacherId: 't1', meetings: [2, 2, 1], roomType: 'CLASSROOM', preferredRoomId: 'r1', groupIds: ['g1', 'g2'] },
    { id: 's2', name: '9-A Beden Eğitimi', teacherId: 't2', meetings: [2], roomType: 'SPORTS_HALL', preferredRoomId: null, groupIds: ['g1', 'g2'] },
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
    name,
    widths,
    choices,
    textColumns: true,
    headerRow: 0,
    rows: [
      COLUMNS[name].map((value): Cell => ({ value, style: 'header' })),
      ...rows.map(row => row.map((value): Cell => ({ value, style: typeof value === 'number' ? 'plain' : 'text' }))),
    ],
  })
  const types = Object.values(ROOM_TYPES)
  return writeWorkbook([
    { name: 'Açıklama', widths: [110], rows: HELP.map((value, i) => [{ value, style: i ? 'plain' : 'title' }]) },
    {
      name: 'Genel',
      widths: [30, 60],
      rows: [
        [{ value: 'Plan adı', style: 'header' }, { value: input.name, style: 'text' }],
        [{ value: 'Ders günleri', style: 'header' }, { value: input.grid.days.map(d => DAYS[d]).join(', '), style: 'text' }],
        [{ value: TEACHER_LIMIT, style: 'header' }, { value: input.limits?.teacherHours ?? '' }],
        [{ value: GROUP_LIMIT, style: 'header' }, { value: input.limits?.groupHours ?? '' }],
      ],
    },
    table('Saatler', [14, 14, 24],
      input.grid.periods.map((p, i) => [time(p.start), time(p.end), input.grid.breakAfter.includes(i) ? 'Evet' : '']),
      [{ column: 2, values: ['Evet'] }]),
    table('Öğretmenler', [32, 60, 20, 16], input.teachers.map(t =>
      [t.name, unavailableText(input, t.unavailable), t.maxHours ?? '', t.freeDays ?? ''])),
    table('Mekânlar', [32, 26, 12], input.rooms.map(r => [r.name, ROOM_TYPES[r.type], r.capacity]), [{ column: 1, values: types }]),
    table('Gruplar', [32, 16], input.groups.map(g => [g.name, g.size])),
    table('Dersler', [32, 28, 18, 26, 26, 50, 40],
      input.sections.map(s => [s.name, teacher(s.teacherId), s.meetings.join('+'), ROOM_TYPES[s.roomType],
        room(s.preferredRoomId), s.groupIds.map(group).join('; '), unavailableText(input, s.unavailable ?? [])]),
      [{ column: 1, values: { sheet: 'Öğretmenler' } }, { column: 3, values: types }, { column: 4, values: { sheet: 'Mekânlar' } }]),
    table('Öğrenci kayıtları', [20, 32], input.enrollments.map(e => [e.studentId, section(e.sectionId)]),
      [{ column: 1, values: { sheet: 'Dersler' } }]),
  ])
}

/** People do not type names the same way twice: ignores case and extra spaces. */
const key = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr')

/** Reads a workbook laid out like the template. Whatever has a name gets the name as its id. */
export function readDataWorkbook(data: Uint8Array): PlanInput {
  let sheets: ReadSheet[]
  try {
    sheets = readWorkbook(data)
  } catch {
    throw new FileError(['Dosya okunamadı. Şifresiz bir Excel dosyası (.xlsx) olduğundan emin ol.'])
  }
  const reader = new Reader(sheets)
  const input = reader.read()
  if (reader.problems.length) throw new FileError([...new Set(reader.problems)])
  return input
}

/** One filled row of a table. */
type Line = { where: string; has: (column: string) => boolean; value: (column: string) => ReadCell | undefined; text: (column: string) => string }

const textOf = (value: ReadCell | undefined) =>
  // The way it looks in a Turkish Excel, so that messages quote what people see.
  (typeof value === 'number' ? String(value).replace('.', ',') : (value ?? '')).trim()

class Reader {
  readonly problems: string[] = []

  constructor(private readonly sheets: ReadSheet[]) {}

  read(): PlanInput {
    const name = this.general('Plan adı')
    if (name.length > 200) this.problems.push('Genel: Plan adı en çok 200 harf olabilir.')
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
      else if (ids.length) this.problem(line, `“${name}” adında birden çok ders var; Dersler sayfasında adlarını ayır.`)
      else this.problem(line, `“${name}” Dersler sayfasında yok.`)
    }
    if (enrollments.size && groups.length) {
      this.problems.push('Hem Gruplar hem Öğrenci kayıtları dolu. Yalnızca birini kullan.')
    }
    return {
      name, grid: { days, periods, breakAfter }, rooms, teachers, groups, sections,
      enrollments: [...enrollments.values()], limits: this.limits(), weights: {}, pins: [],
    }
  }

  private limits(): Limits {
    const limits: Limits = {}
    for (const [key_, label] of [['teacherHours', TEACHER_LIMIT], ['groupHours', GROUP_LIMIT]] as const) {
      const row = [...(this.sheets.find(s => key(s.name) === key('Genel'))?.rows.values() ?? [])].find(r => key(textOf(r.get(0))) === key(label))
      if (!row) continue
      const text = textOf(row.get(1))
      if (text && !between(text, 1, 24)) this.problems.push(`Genel: “${label}” 1 ile 24 arasında bir tam sayı olmalı ya da boş kalmalı.`)
      limits[key_] = text ? Number(text) : null
    }
    return limits
  }

  private limit(line: Line, column: string, min: number, max: number): number | null {
    const text = line.text(column)
    if (text && !between(text, min, max)) this.problem(line, `“${column}” ${min} ile ${max} arasında bir tam sayı olmalı ya da boş kalmalı.`)
    return text ? Number(text) : null
  }

  private general(label: string): string {
    const sheet = this.sheet('Genel', true)
    if (!sheet) return ''
    for (const row of sheet.rows.values()) {
      if (key(textOf(row.get(0))) === key(label) && textOf(row.get(1))) return textOf(row.get(1))
    }
    this.problems.push(`Genel: “${label}” boş.`)
    return ''
  }

  private days(): Day[] {
    const found = new Set<Day>()
    for (const part of this.general('Ders günleri').split(/[,;\n]/)) {
      if (!part.trim()) continue
      const day = dayNamed(part)
      if (day) found.add(day)
      else this.problems.push(`Genel: “${part.trim()}” bir gün adı değil.`)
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
      if (start >= end) this.problem(line, 'Bitiş, başlangıçtan sonra olmalı.')
      else if (periods.length && start < periods.at(-1)!.end) this.problem(line, 'Önceki ders saati bitmeden başlıyor.')
      const then = key(line.text('Sonrasında uzun ara'))
      if (then === 'evet') breakAfter.push(periods.length)
      else if (then && then !== 'hayır') this.problem(line, '“Sonrasında uzun ara” sütununa Evet yaz ya da boş bırak.')
      periods.push({ start, end })
    }
    if (!periods.length || periods.length > 24) this.problems.push('Saatler: 1 ile 24 arasında ders saati olmalı.')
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
        this.problem(line, `“${text}” bir saat değil. 09:00 gibi yaz.`)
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
        this.problem(line, `“${part}” anlaşılmadı. “Pazartesi 1-4; Cuma 7; Salı” gibi yaz.`)
        continue
      }
      const from = Number(match[2] ?? 1)
      const to = match[2] ? Number(match[3] ?? from) : periods
      if (from < 1 || to > periods || from > to) {
        this.problem(line, `“${part}”: ders saatleri 1 ile ${periods} arasında olmalı.`)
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
      this.problem(line, `“${text}” anlaşılmadı. Haftalık saatleri 2+2+1 gibi yaz.`)
    } else if (periods && Math.max(...meetings) > periods) {
      this.problem(line, `Bir günde yalnızca ${periods} ders saati var; “${text}” sığmaz. 2+2+1 gibi böl.`)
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
        else if (piece.trim()) this.problem(line, `“${piece.trim()}” Gruplar sayfasında yok.`)
      }
    }
    return [...found]
  }

  private roomType(line: Line, column: string): RoomType {
    const text = this.required(line, column)
    const type = Object.entries(ROOM_TYPES).find(([, label]) => key(label) === key(text))?.[0]
    if (text && !type) {
      this.problem(line, `“${text}” bir mekân türü değil. Şunlardan biri olmalı: ${Object.values(ROOM_TYPES).join(', ')}.`)
    }
    return (type ?? 'CLASSROOM') as RoomType
  }

  private count(line: Line, column: string): number {
    const text = this.required(line, column)
    if (text && !/^0*[1-9]\d{0,5}$/.test(text)) {
      this.problem(line, `“${column}” pozitif bir tam sayı olmalı, “${text}” değil.`)
    }
    return Number(text)
  }

  private newName(line: Line, known: Map<string, string>): string | undefined {
    const name = this.required(line, 'Ad')
    if (!name) return undefined
    if (known.has(key(name))) {
      this.problem(line, `“${name}” bu sayfada ikinci kez geçiyor.`)
      return undefined
    }
    known.set(key(name), name)
    return name
  }

  private reference(line: Line, column: string, known: Map<string, string>, sheet: TableName, required: boolean): string | null {
    const name = required ? this.required(line, column) : line.text(column)
    if (!name) return null
    const id = known.get(key(name))
    if (!id) this.problem(line, `“${name}” ${sheet} sayfasında yok.`)
    return id ?? null
  }

  private required(line: Line, column: string): string {
    const text = line.text(column)
    if (!text) this.problem(line, `“${column}” boş.`)
    return text
  }

  private lines(name: TableName, required = true): Line[] {
    const sheet = this.sheet(name, required)
    if (!sheet) return []
    const columns = new Map([...(sheet.rows.get(1) ?? [])].map(([index, value]) => [key(textOf(value)), index]))
    const missing = COLUMNS[name].filter(column => !columns.has(key(column)) && !NEW_COLUMNS.includes(column))
    if (missing.length) {
      this.problems.push(`${name}: ilk satırda şu sütunlar eksik: ${missing.join(', ')}.`)
      return []
    }
    return [...sheet.rows]
      .filter(([number]) => number > 1)
      .map(([number, cells]): Line => {
        const value = (column: string) => cells.get(columns.get(key(column)) ?? -1)
        return { where: `${name}, ${number}. satır`, has: column => columns.has(key(column)), value, text: column => textOf(value(column)) }
      })
      .filter(line => COLUMNS[name].some(line.text))
  }

  private sheet(name: string, required: boolean): ReadSheet | undefined {
    const sheet = this.sheets.find(s => key(s.name) === key(name))
    if (!sheet && required) this.problems.push(`“${name}” sayfası yok. Şablondaki sayfa adlarını değiştirme.`)
    return sheet
  }

  private problem(line: Line, message: string) {
    this.problems.push(`${line.where}: ${message}`)
  }
}

const between = (text: string, min: number, max: number) => /^\d{1,2}$/.test(text) && Number(text) >= min && Number(text) <= max
const dayNamed = (text: string) => ALL_DAYS.find(day => key(DAYS[day]) === key(text))
