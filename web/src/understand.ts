import { ALL_DAYS, DAYS, ROOM_TYPES, RULES } from './labels'
import { unavailableText } from './logic'
import { DEFAULT_WEIGHTS } from './solver/evaluate'
import type { Day, Grid, PlanInput, Room, RoomType, Section, Slot, Teacher, Weight } from './types'

/**
 * Turns rules written as Turkish sentences into changes to the plan, right here in the browser.
 *
 * It knows a limited set of sentences and says so when it meets others: each word has to have a known meaning. One
 * ignored word, such as "hariç", could turn a sentence into its opposite.
 */
export type Understood =
  | { sentence: string; meaning: string; apply: (input: PlanInput) => PlanInput }
  | { sentence: string; problem: string }

export const EXAMPLES = [
  'Ayşe Yılmaz pazartesi ve salı öğleden sonra gelemez',
  'Mehmet Demir yalnızca çarşamba ve perşembe gelebilir',
  'Cuma son iki saat ders olmasın',
  'Fizik dersleri fen laboratuvarında olsun',
  '9-A Matematik haftada 2+2+1 saat olsun',
  'Matematik dersleri sabah olsun',
  'Öğretmenler günde en çok 6 saat ders versin',
  'Öğrencilerin boş saati kesinlikle olmasın',
]

export function understand(text: string, input: PlanInput): Understood[] {
  let current = input
  return sentencesOf(text).map(sentence => {
    try {
      const { meaning, apply } = read(sentence, current)
      // Later sentences build on earlier ones, such as on a day that was added.
      current = apply(current)
      return { sentence, meaning, apply }
    } catch (e) {
      if (e instanceof Misunderstanding) return { sentence, problem: e.message }
      throw e
    }
  })
}

class Misunderstanding extends Error {}
type Meaning = { meaning: string; apply: (input: PlanInput) => PlanInput }
/** `word` is without Turkish letters and endings after an apostrophe; `raw` is what was typed. */
type Token = { word: string; raw: string; used: boolean }

/** A full stop also follows ordinals, initials and titles, where no sentence ends. */
const sentencesOf = (text: string) =>
  text.split(/[\n;!]+|(?<!\d|(?<!\p{L})\p{L}|(?<!\p{L})(?:dr|prof|doç|öğr|gör|arş|yrd|uzm))\.(?=\s|$)/iu).map(s => s.trim()).filter(Boolean)

/** Many people type without Turkish letters. Keeps the length, so that positions stay the same. */
const fold = (text: string) =>
  text.normalize('NFC').replace(/[Iİ]/g, 'i').toLowerCase().replace(/[ıîşçğöüûâ]/g, c => 'iiscgouua'['ıîşçğöüûâ'.indexOf(c)])

function tokensOf(text: string): Token[] {
  const plain = text.normalize('NFC').replace(/['’‘`]\p{L}+/gu, '').replace(/\s*\+\s*/g, '+').replace(/[–—]/g, '-')
  return [...fold(plain).matchAll(/\d{1,2}[:.]\d{2}(?!\d)|\d+(?:\+\d+)+|\d+|\p{L}+|-|[^\s\p{L}\d.,"“”()]/gu)]
    .map(m => ({ word: m[0], raw: plain.slice(m.index, m.index + m[0].length), used: false }))
}

function read(sentence: string, input: PlanInput): Meaning {
  const tokens = tokensOf(sentence)
  if (!tokens.length) throw new Misunderstanding('Burada bir cümle yok.')
  return readLimit(tokens, input) ?? readRule(tokens) ?? readMeetings(tokens, input) ?? readRoom(tokens, input) ?? readAvailability(tokens, input)
}

const left = (tokens: Token[]) => tokens.filter(t => !t.used)
const has = (tokens: Token[], pattern: RegExp) => tokens.some(t => !t.used && pattern.test(t.word))
/** Marks all matching words as understood. */
function take(tokens: Token[], pattern: RegExp): boolean {
  const found = left(tokens).filter(t => pattern.test(t.word))
  found.forEach(t => (t.used = true))
  return found.length > 0
}
/** The same for words that follow each other. */
function takePhrase(tokens: Token[], ...patterns: RegExp[]): boolean {
  const at = tokens.findIndex((_, i) => patterns.every((p, k) => tokens[i + k] && !tokens[i + k].used && p.test(tokens[i + k].word)))
  if (at < 0) return false
  patterns.forEach((_, k) => (tokens[at + k].used = true))
  return true
}

const FILLER = /^(ve|ile|de|da|gun(u|ler|leri|lerde|lerinde)?|her|haftada|haftalik|lutfen|icin|olarak|hoca(nin|lar|larin)?|bey|hanim|ders(i|e|in|ler|leri|lere|lerin|lerinin)?|okula|okulda|saat(i|ler|leri|lerde|lerinde)?|toplam)$/

function nothingLeft(tokens: Token[]) {
  take(tokens, FILLER)
  const rest = left(tokens)
  if (rest.length) throw new Misunderstanding(`${rest.map(t => `“${t.raw}”`).join(', ')} anlaşılmadı.`)
}

// ---- "Öğrencilerin boş saati olmasın"

function readRule(tokens: Token[]): Meaning | undefined {
  const rules: string[] = []
  if (takePhrase(tokens, /^bos$/, /^(saat|ders)/) || take(tokens, /^bosluk/)) {
    if (take(tokens, /^(ogrenci|sinif|grup)/)) rules.push('Student gaps')
    if (take(tokens, /^(ogretmen|hoca)/)) rules.push('Teacher gaps')
    if (!rules.length) throw new Misunderstanding('Öğrencilerin mi, öğretmenlerin mi boş saati? Onu da yaz.')
  } else if (tokens.filter(t => /^ayni$/.test(t.word)).length && tokens.some((t, i) => t.word === 'ayni' && /^gun/.test(tokens[i + 1]?.word))) {
    takePhrase(tokens, /^ayni$/, /^gun/)
    take(tokens, /^(ayni|bir|iki|oturum(u|lari)?|kez|kere)$/)
    rules.push('Same section same day')
  } else if (takePhrase(tokens, /^tercih$/, /^edilen$/, /^mekan/)) {
    rules.push('Preferred room')
  } else return undefined

  const free = takePhrase(tokens, /^onemli$/, /^degil$/) || takePhrase(tokens, /^sorun$/, /^degil$/) || takePhrase(tokens, /^fark$/, /^etmez$/) || take(tokens, /^olabilir$/)
  const strict = take(tokens, /^(kesinlikle|asla|yasak|zorunlu|hic|mutlaka)$/)
  const strong = takePhrase(tokens, /^cok$/, /^onemli$/)
  const mild = takePhrase(tokens, /^mumkun$/, /^oldugunca$/) || take(tokens, /^(mumkunse|tercihen|az|azalsin|kacinilsin|onemli)$/)
  // "Tercih edilen mekânda olsun" is to be kept, whereas the others are to be avoided.
  const wish = take(tokens, rules[0] === 'Preferred room' ? /^(olsun|yapilsin|kalsin)$/ : /^(olmasin|olmaz|olamaz|yapilmasin|kalmasin|bulunmasin)$/)
  if (mild) take(tokens, /^olsun$/)
  take(tokens, /^(arasinda|arasi|programinda)$/)
  nothingLeft(tokens)
  if ([free, strict, strong || mild].filter(Boolean).length > 1) throw new Misunderstanding('Bu kural hem gevşek hem kesin yazılmış.')
  if (free && wish) throw new Misunderstanding('Bu kural hem isteniyor hem önemsiz deniyor.')
  if (!free && !strict && !strong && !mild && !wish) throw new Misunderstanding('Ne istendiği anlaşılmadı. “olmasın” ya da “önemli değil” gibi bitir.')

  const weightFor = (rule: string): Weight =>
    strict ? { hard: 1, soft: 0 } : { hard: 0, soft: free ? 0 : DEFAULT_WEIGHTS[rule].soft * (strong ? 5 : 1) }
  const how = strict ? 'yasak' : free ? 'önemsiz' : strong ? 'özellikle kaçınılsın' : 'kaçınılsın'
  return {
    meaning: rules.map(rule => `${RULES[rule]}: ${how}`).join('; '),
    apply: input => ({ ...input, weights: { ...input.weights, ...Object.fromEntries(rules.map(r => [r, weightFor(r)])) } }),
  }
}

// ---- "Öğretmenler günde en çok 6 saat ders versin", "Ayşe Yılmaz'ın bir günü boş kalsın"

const NUMBER = /^(\d{1,2}|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on)$/
const numberIn = (word: string) => (/^\d/.test(word) ? Number(word) : NUMBERS.indexOf(word))

function readLimit(tokens: Token[], input: PlanInput): Meaning | undefined {
  const find = (...patterns: RegExp[]) => {
    const at = tokens.findIndex((_, i) => patterns.every((p, k) => tokens[i + k] && p.test(tokens[i + k].word)))
    if (at < 0) return undefined
    mark(tokens, at, patterns.length)
    return numberIn(tokens.slice(at, at + patterns.length).find(t => NUMBER.test(t.word))!.word)
  }
  const free = find(NUMBER, /^gun(u|leri)?$/, /^bos$/, /^(olsun|kalsin)$/) ?? find(NUMBER, /^bos$/, /^gun(u|leri)?$/, /^(olsun|kalsin)$/)
  const hours = free !== undefined ? undefined
    : find(/^gun(de|luk)$/, /^en$/, /^(cok|fazla)$/, NUMBER, /^saat$/)
      ?? find(/^gun(de|luk)$/, NUMBER, /^saatten$/, /^(cok|fazla)$/, /^(ders)$/, NOT) ?? find(/^gun(de|luk)$/, NUMBER, /^saatten$/, /^(cok|fazla)$/, NOT)
  if (free === undefined && hours === undefined) return undefined

  if (hours !== undefined) take(tokens, /^((ver|gir|gel|calis|gor|al|yap)(sin|sinler|ebilir|ebilirler|abilir|abilirler)|versin|girsin|gelsin|calissin|gorsun(ler)?|alsin(lar)?|olsun|olabilir|dersi)$/)
  const students = hours !== undefined && take(tokens, /^(ogrenci|sinif|grup)/)
  const everyone = takePhrase(tokens, /^(butun|tum|her)$/, /^(ogretmen|hoca)/) || take(tokens, /^(ogretmenler|hocalar)(in)?$/)
  const teachers = everyone ? input.teachers : students ? [] : teachersIn(tokens, input.teachers)
  nothingLeft(tokens)
  if (students && everyone) throw new Misunderstanding('Öğrencilerin ve öğretmenlerin sınırını ayrı cümlelerle yaz.')
  if (!students && !everyone && !teachers.length) throw new Misunderstanding('Kimin için? Öğretmenin adını, “öğretmenler” ya da “öğrenciler” yaz.')

  const change = (patch: Partial<Teacher>) => {
    const ids = new Set(teachers.map(t => t.id))
    return (plan: PlanInput): PlanInput => ({ ...plan, teachers: plan.teachers.map(t => (ids.has(t.id) ? { ...t, ...patch } : t)) })
  }
  if (free !== undefined) {
    if (free < 1 || free >= input.grid.days.length) throw new Misunderstanding(`Boş gün sayısı 1 ile ${input.grid.days.length - 1} arasında olmalı.`)
    return { meaning: `${everyone ? 'Bütün öğretmenler' : listed(teachers)}: haftada en az ${free} gün boş`, apply: change({ freeDays: free }) }
  }
  const most = input.grid.periods.length
  if (hours! < 1 || hours! > most) throw new Misunderstanding(`Günlük sınır 1 ile ${most} saat arasında olmalı.`)
  if (students || everyone) {
    return {
      meaning: `${students ? 'Öğrenciler' : 'Öğretmenler'} günde en çok ${hours} saat`,
      apply: plan => ({ ...plan, limits: { ...plan.limits, [students ? 'groupHours' : 'teacherHours']: hours } }),
    }
  }
  return { meaning: `${listed(teachers)}: günde en çok ${hours} saat`, apply: change({ maxHours: hours }) }
}

// ---- "9-A Matematik haftada 2+2+1 saat olsun"

function readMeetings(tokens: Token[], input: PlanInput): Meaning | undefined {
  const token = tokens.find(t => /^\d+\+/.test(t.word))
  if (!token) return undefined
  token.used = true
  take(tokens, /^(olsun|yapilsin|bolunsun|islensin)$/)
  const meetings = token.word.split('+').map(Number)
  const most = input.grid.periods.length
  if (meetings.some(m => m < 1 || m > most)) throw new Misunderstanding(`Bir oturum 1 ile ${most} saat arasında olmalı.`)
  const sections = sectionsIn(tokens, input)
  nothingLeft(tokens)
  return {
    meaning: `${listed(sections)}: haftalık saatler ${meetings.join('+')}`,
    apply: change(sections, () => ({ meetings })),
  }
}

const change = (sections: Section[], patch: (s: Section) => Partial<Section>) => {
  const ids = new Set(sections.map(s => s.id))
  return (input: PlanInput): PlanInput =>
    ({ ...input, sections: input.sections.map(s => (ids.has(s.id) ? { ...s, ...patch(s) } : s)) })
}

// ---- "Fizik dersleri fen laboratuvarında olsun"

const TYPE_NAMES: [RoomType, string][] = [
  ...(Object.entries(ROOM_TYPES) as [RoomType, string][]),
  ['CLASSROOM', 'dersliği'], ['COMPUTER_LAB', 'bilgisayar labı'], ['COMPUTER_LAB', 'bilgisayar lab'],
  ['SCIENCE_LAB', 'fen labı'], ['SCIENCE_LAB', 'fen lab'],
]

function readRoom(tokens: Token[], input: PlanInput): Meaning | undefined {
  if (!has(tokens, /^(olsun|yapilsin|islensin)$/)) return undefined
  const room = takeName(tokens, input.rooms.map(r => [r, r.name]))
  const type = room?.type ?? takeName(tokens, TYPE_NAMES)
  if (!type) return undefined
  take(tokens, /^(olsun|yapilsin|islensin)$/)
  const sections = sectionsIn(tokens, input)
  nothingLeft(tokens)
  return {
    meaning: `${listed(sections)}: ${room ? `tercih edilen mekân ${room.name}` : `mekân türü ${ROOM_TYPES[type]}`}`,
    apply: change(sections, s => ({
      roomType: type,
      preferredRoomId: room ? room.id : input.rooms.find((r: Room) => r.id === s.preferredRoomId)?.type === type ? s.preferredRoomId : null,
    })),
  }
}

const nameTokens = (tokens: Token[]) => left(tokens).filter(t => !FILLER.test(t.word) && t.word !== '-')

/** Every lesson whose name has all the words that are left. */
function sectionsNamed(tokens: Token[], input: PlanInput): Section[] {
  const words = nameTokens(tokens)
  return input.sections.filter(s => {
    const name = tokensOf(s.name).map(t => t.word)
    return words.every(w => name.some(n => sameWord(w.word, n)))
  })
}

/** The same, insisting that there are some. */
function sectionsIn(tokens: Token[], input: PlanInput): Section[] {
  const all = takePhrase(tokens, /^(butun|tum)$/, /^dersler/)
  const words = nameTokens(tokens)
  if (!words.length && all) return input.sections
  if (!words.length) throw new Misunderstanding('Hangi ders? Adını da yaz.')
  const found = sectionsNamed(tokens, input)
  if (!found.length) throw new Misunderstanding(`Adında ${words.map(t => `“${t.raw}”`).join(' ve ')} geçen bir ders yok.`)
  left(tokens).forEach(t => (t.used ||= words.includes(t) || t.word === '-'))
  return found
}

const listed = (things: { name: string }[]) =>
  things.length > 4 ? `${things.slice(0, 3).map(s => s.name).join(', ')} ve ${things.length - 3} tane daha` : things.map(s => s.name).join(', ')

// ---- "Ayşe Yılmaz pazartesi öğleden sonra gelemez", "Matematik sabah olsun", "Cumartesi ders olmasın"

const NOT = /^((gelemez|gelmez|calisamaz|calismaz|veremez|vermez|giremez|girmez)(ler)?|(gelemiyor|gelmiyor|calisamiyor|calismiyor|veremiyor|vermiyor|giremiyor|girmiyor)(lar)?|(gelme|calisma|verme|girme|olma|konma|konulma|yapilma|verilme)(sin|yecek|yacak)(ler|lar)?|gelemeyecek|olmaz|olamaz|yapilmaz|yok|izinli|mesgul)$/
const CAN = /^((gelir|gelebilir|calisir|calisabilir|verir|verebilir|girer|girebilir)(ler)?|geliyor(lar)?|gelsin(ler)?|calissin(lar)?|musait(tir)?|uygun(dur)?|olsun|olabilir|var|yapilsin|yapilir)$/

function readAvailability(tokens: Token[], input: PlanInput): Meaning {
  const { grid } = input
  const everyone = takePhrase(tokens, /^(hicbir|butun|tum)$/, /^(ogretmen|hoca)/) || take(tokens, /^(ogretmenler|hocalar)$/)
  // Lessons "are" at some time, whereas teachers "come": with these verbs a word like "Fizik" is the lesson's name
  // rather than part of a teacher's.
  const aboutLessons = has(tokens, /^(ol|kon|yapil|islen)/) && !everyone
  let teachers = everyone ? input.teachers : aboutLessons ? fullNames(tokens, input.teachers) : teachersIn(tokens, input.teachers)

  const only = take(tokens, /^(yalniz|yalnizca|sadece|ancak)$/)
  const not = [
    takePhrase(tokens, /^(musait|uygun)$/, /^degil(dir)?$/), takePhrase(tokens, /^gelmek$/, /^istemiyor$/),
    takePhrase(tokens, /^(izin|bos)$/, /^gunu$/), takePhrase(tokens, /^bos$/, /^(olsun|kalsin)$/), take(tokens, NOT),
  ].some(Boolean)
  const wish = has(tokens, /^(olsun|yapilsin|islensin)$/)
  const can = take(tokens, CAN) || take(tokens, /^islensin$/)
  const when = readTimes(tokens, grid)
  let sections: Section[] = []
  if (aboutLessons && !teachers.length && left(tokens).some(t => !FILLER.test(t.word) && t.word !== '-')) {
    if (sectionsNamed(tokens, input).length) sections = sectionsIn(tokens, input)
    else teachers = teachersIn(tokens, input.teachers)
  }
  const unknown = left(tokens).filter(t => !FILLER.test(t.word))
  if (!teachers.length && !sections.length && unknown.length && when.segments.length) {
    throw new Misunderstanding(`“${unknown.map(t => t.raw).join(' ')}” anlaşılmadı: bu adda bir öğretmen ya da ders yok ya da kelime tanınmıyor.`)
  }
  nothingLeft(tokens)
  if (not === can) throw new Misunderstanding('Ne istendiği anlaşılmadı. “gelemez”, “yalnızca … gelebilir” ya da “ders olmasın” gibi bitir.')
  if (!when.segments.length) throw new Misunderstanding('Hangi gün ya da saat? Onu da yaz.')

  const nobody = !teachers.length && !sections.length
  // "Matematik sabah olsun" leaves no other time, unlike "olabilir".
  const exclusive = can && (only || (wish && !nobody))
  if (nobody && !when.segments.some(s => s.periods)) return schoolDays(when.segments.flatMap(s => s.days), grid, not, only)
  if (nobody && (can || only)) throw new Misunderstanding('Bunu “… ders olmasın” biçiminde yaz.')

  for (const day of when.segments.flatMap(s => s.days)) {
    if (!when.anyDay && !grid.days.includes(day)) throw new Misunderstanding(`${DAYS[day]} zaten ders günü değil.`)
  }
  // Someone who cannot come after 13:30 also misses the period from 13:00 to 14:00; whoever can only then, too.
  const partly = !exclusive
  const named = slotsOf(grid).filter(({ day, period }) =>
    when.segments.some(s => s.days.includes(day) && (!s.periods || s.periods(period, partly))))
  if (!named.length) throw new Misunderstanding('Bu zamanda zaten ders saati yok.')

  const same = (a: Slot) => (b: Slot) => a.day === b.day && a.period === b.period
  const others = slotsOf(grid).filter(s => !named.some(same(s)))
  const text = unavailableText(input, named)
  // What is forbidden afterwards, given what was before.
  const [kind, next]: ['only' | 'not' | 'can', (before: Slot[]) => Slot[]] =
    exclusive ? ['only', () => others]
    : only ? ['not', () => named]
    : not ? ['not', before => [...before, ...named.filter(s => !before.some(same(s)))]]
    : ['can', before => before.filter(s => !named.some(same(s)))]

  if (sections.length) {
    const phrase = { only: 'yalnızca şu saatlerde olur', not: 'şu saatlerde olmaz', can: 'şu saatlerde de olabilir' }[kind]
    return {
      meaning: `${listed(sections)} ${phrase}: ${text}`,
      apply: change(sections, s => ({ unavailable: next(s.unavailable ?? []) })),
    }
  }
  const affected = teachers.length ? teachers : input.teachers
  if (!affected.length) throw new Misunderstanding('Önce öğretmenleri ekle.')
  const who = teachers.length === input.teachers.length ? 'Bütün öğretmenler' : listed(teachers)
  const phrase = {
    only: 'yalnızca şu saatlerde gelebilir',
    not: only ? 'yalnızca şu saatlerde gelemez, kalanında gelebilir' : 'gelemez',
    can: 'gelebilir',
  }[kind]
  const ids = new Set(affected.map(t => t.id))
  return {
    meaning: teachers.length ? `${who} ${phrase}: ${text}` : `Hiç ders olmaz: ${text}`,
    apply: plan => ({ ...plan, teachers: plan.teachers.map(t => (ids.has(t.id) ? { ...t, unavailable: next(t.unavailable) } : t)) }),
  }
}

function schoolDays(days: Day[], grid: Grid, not: boolean, only: boolean): Meaning {
  if (only && not) throw new Misunderstanding('Bunu “Yalnızca … ders olsun” ya da “… ders olmasın” biçiminde yaz.')
  const next = ALL_DAYS.filter(d => (only ? days.includes(d) : days.includes(d) ? !not : grid.days.includes(d)))
  if (!next.length) throw new Misunderstanding('Geriye hiç ders günü kalmıyor.')
  return {
    meaning: `Ders günleri: ${next.map(d => DAYS[d]).join(', ')}`,
    apply: input => ({ ...input, grid: { ...input.grid, days: next } }),
  }
}

const slotsOf = (grid: Grid): Slot[] => grid.days.flatMap(day => grid.periods.map((_, period) => ({ day, period })))

/** No `periods` means the whole day. `partly` also counts periods of which only a part is meant. */
type Segment = { days: Day[]; periods?: (period: number, partly: boolean) => boolean }

/** "pazartesi ve salı öğleden sonra, cuma ilk iki ders": hours belong to the days before them. */
function readTimes(tokens: Token[], grid: Grid): { segments: Segment[]; anyDay: boolean } {
  const segments: Segment[] = []
  let anyDay = false
  let days: Day[] = []
  let hours: NonNullable<Segment['periods']>[] = []
  const close = () => {
    if (!days.length && !hours.length) return
    const these = hours
    if (!days.length) anyDay = true
    segments.push({ days: days.length ? days : ALL_DAYS, periods: these.length ? (p, partly) => these.some(h => h(p, partly)) : undefined })
    days = []
    hours = []
  }
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].used) continue
    const day = daysAt(tokens, i)
    if (day) {
      if (hours.length) {
        // "Öğleden sonra pazartesi" would silently mean something else.
        if (!days.length) throw new Misunderstanding('Önce günü, sonra saati yaz: “pazartesi öğleden sonra” gibi.')
        close()
      }
      days = [...days, ...day.days]
      if (day.any) anyDay = true
      mark(tokens, i, day.length)
      i += day.length - 1
      continue
    }
    const hour = hoursAt(tokens, i, grid)
    if (hour) {
      hours.push(hour.periods)
      mark(tokens, i, hour.length)
      i += hour.length - 1
    }
  }
  takePhrase(tokens, /^(butun|tam|tum)$/, /^gun$/)
  close()
  return { segments, anyDay }
}

const mark = (tokens: Token[], from: number, length: number) => tokens.slice(from, from + length).forEach(t => (t.used = true))

const DAY_WORDS = ALL_DAYS.map(day => [day, new RegExp(`^${fold(DAYS[day])}(ler|lar|leri|lari|ye|ya|yi|den|dan|de|da)?$`)] as const)
const dayOf = (token?: Token) => (token && !token.used ? DAY_WORDS.find(([, word]) => word.test(token.word))?.[0] : undefined)

function daysAt(tokens: Token[], i: number): { days: Day[]; length: number; any?: boolean } | undefined {
  const [a, b, c] = tokens.slice(i, i + 3)
  const first = dayOf(a)
  const last = b?.word === '-' ? dayOf(c) : undefined
  if (first && last) {
    const [from, to] = [ALL_DAYS.indexOf(first), ALL_DAYS.indexOf(last)]
    if (from > to) throw new Misunderstanding(`“${a.raw}-${c.raw}” ters sırada.`)
    return { days: ALL_DAYS.slice(from, to + 1), length: 3 }
  }
  if (first) return { days: [first], length: 1 }
  const pair = `${a.word} ${b?.word}`
  if (/^haftaici/.test(a.word)) return { days: ALL_DAYS.slice(0, 5), length: 1 }
  if (/^haftasonu/.test(a.word)) return { days: ALL_DAYS.slice(5), length: 1 }
  if (/^hafta ici/.test(pair)) return { days: ALL_DAYS.slice(0, 5), length: 2 }
  if (/^hafta sonu/.test(pair)) return { days: ALL_DAYS.slice(5), length: 2 }
  if (/^(her|hicbir) gun$/.test(pair)) return { days: ALL_DAYS, length: 2, any: true }
  return undefined
}

const NUMBERS = ['', 'bir', 'iki', 'uc', 'dort', 'bes', 'alti', 'yedi', 'sekiz', 'dokuz', 'on']
const PERIOD_WORD = /^(ders|saat)/

function hoursAt(tokens: Token[], start: number, grid: Grid): { periods: NonNullable<Segment['periods']>; length: number } | undefined {
  const word = (i: number) => (tokens[i] && !tokens[i].used ? tokens[i].word : '')
  const count = grid.periods.length
  const w = word(start)
  // The long break divides the day; without one, noon does.
  const noon = grid.breakAfter.length ? Math.min(...grid.breakAfter) + 1 : grid.periods.filter(p => p.start < '12:00').length
  if (/^ogle(n)?den$/.test(w) && word(start + 1) === 'once') return { periods: p => p < noon, length: 2 }
  if (/^ogle(n)?den$/.test(w) && word(start + 1) === 'sonra') return { periods: p => p >= noon, length: 2 }
  if (/^sabah(lari|leyin|tan)?$/.test(w)) return { periods: p => p < noon, length: 1 }

  if (w === 'ilk' || w === 'son') {
    const next = word(start + 1)
    const number = NUMBERS.includes(next) ? NUMBERS.indexOf(next) : /^\d+$/.test(next) ? Number(next) : 0
    const length = number ? 3 : 2
    if (!PERIOD_WORD.test(word(start + length - 1))) return undefined
    const n = number || 1
    if (n > count) throw new Misunderstanding(`Günde yalnızca ${count} ders saati var.`)
    return { periods: w === 'ilk' ? p => p < n : p => p >= count - n, length }
  }

  // Times of day: "13:00'ten sonra", "saat 10'dan önce", "9:00-12:00 arası"
  const introduced = w === 'saat'
  const at = introduced ? start + 1 : start
  const from = clock(word(at), introduced)
  if (from) {
    if (word(at + 1) === 'once') return { periods: (p, partly) => (partly ? grid.periods[p].start : grid.periods[p].end) < plus(from, partly), length: at + 2 - start }
    if (word(at + 1) === 'sonra') return { periods: (p, partly) => (partly ? grid.periods[p].end > from : grid.periods[p].start >= from), length: at + 2 - start }
    const to = /^(-|ile|ve)$/.test(word(at + 1)) ? clock(word(at + 2), introduced) : undefined
    if (!to || to <= from) return undefined
    const length = at + 3 - start + (/^aras/.test(word(at + 3)) ? 1 : 0)
    return {
      periods: (p, partly) => {
        const { start: s, end: e } = grid.periods[p]
        return partly ? s < to && e > from : s >= from && e <= to
      },
      length,
    }
  }

  // Numbered periods: "3. ders", "1-4. dersler", "2. ve 5. saat", "5. dersten sonra"
  const chosen: number[] = []
  let wrong = false
  let i = start
  while (/^\d+$/.test(word(i))) {
    const a = Number(word(i))
    const b = word(i + 1) === '-' && /^\d+$/.test(word(i + 2)) ? Number(word(i + 2)) : a
    wrong ||= a < 1 || b > count || a > b
    for (let n = a; n <= Math.min(b, count); n++) chosen.push(n - 1)
    i += b === a && word(i + 1) !== '-' ? 1 : 3
    if (word(i) === 've' && /^\d+$/.test(word(i + 1))) i++
  }
  // Numbers also occur in the names of classes, so only now is it certain that periods are meant.
  if (i === start || !PERIOD_WORD.test(word(i))) return undefined
  if (wrong) throw new Misunderstanding(`Ders saatleri 1 ile ${count} arasında olmalı.`)
  const single = chosen.length === 1
  if (single && word(i + 1) === 'once') return { periods: p => p < chosen[0], length: i + 2 - start }
  if (single && word(i + 1) === 'sonra') return { periods: p => p > chosen[0], length: i + 2 - start }
  return { periods: p => chosen.includes(p), length: i + 1 - start }
}

/** A period that ends exactly at the limit is still before it. */
const plus = (time: string, partly: boolean) => (partly ? time : `${time}~`)

/** "9", "9.30" and "09:30"; a bare number only when it is clear that a time of day is meant. */
function clock(word: string, bare: boolean): string | undefined {
  const match = word.match(/^(\d{1,2})[:.](\d{2})$/) ?? (bare ? word.match(/^(\d{1,2})$/) : null)
  if (!match || Number(match[1]) > 23 || Number(match[2] ?? 0) > 59) return undefined
  return `${match[1].padStart(2, '0')}:${match[2] ?? '00'}`
}

// ---- Names

const TITLES = /^(dr|prof|doc|ogr|gor|ars|yrd|uzm|uyesi|ogretmen|hoca)$/
const ENDING = /^(n?[dt][ae]n?|[yns]?[aeiu]|n?[iu]n|nd[ae]|l[ae]r[iu]?n?)$/

const sameWord = (typed: string, name: string) =>
  typed === name || (name.length > 2 && !/\d/.test(name) && typed.startsWith(name) && ENDING.test(typed.slice(name.length)))

const nameWords = (name: string) => {
  const words = tokensOf(name).map(t => t.word)
  const untitled = words.filter(w => !TITLES.test(w))
  return untitled.length ? untitled : words
}

/** Finds the longest of the names written out in full. */
function takeName<T>(tokens: Token[], names: (readonly [T, string])[]): T | undefined {
  const sorted = names.map(([thing, name]) => [thing, nameWords(name)] as const).filter(([, words]) => words.length)
    .sort((a, b) => b[1].length - a[1].length)
  // Exact spelling first: an ending could make one name look like another.
  for (const matches of [(a: string, b: string) => a === b, sameWord]) {
    for (const [thing, words] of sorted) {
      for (let i = 0; i + words.length <= tokens.length; i++) {
        const here = tokens.slice(i, i + words.length)
        if (here.some(t => t.used)) continue
        if (words.every((w, k) => (k < words.length - 1 ? here[k].word === w : matches(here[k].word, w)))) {
          mark(tokens, i, words.length)
          return thing
        }
      }
    }
  }
  return undefined
}

function fullNames(tokens: Token[], teachers: Teacher[]): Teacher[] {
  const found: Teacher[] = []
  // Two teachers of the same name cannot be told apart in a sentence.
  const twins = (teacher: Teacher) => teachers.filter(t => nameWords(t.name).join(' ') === nameWords(teacher.name).join(' '))
  for (let next; (next = takeName(tokens, teachers.map(t => [t, t.name]))); ) {
    if (twins(next).length > 1) throw new Misunderstanding(`“${next.name}” adında birden çok öğretmen var.`)
    found.push(next)
  }
  return found
}

/** Full names, or a part of a name if only one teacher has it. */
function teachersIn(tokens: Token[], teachers: Teacher[]): Teacher[] {
  const found = fullNames(tokens, teachers)
  for (let i = 0; i < tokens.length; i++) {
    let candidates: Teacher[] = []
    let length = 0
    for (; tokens[i + length] && !tokens[i + length].used; length++) {
      const { word } = tokens[i + length]
      if (word.length < 3 || /^\d/.test(word) || FILLER.test(word) || dayOf(tokens[i + length])) break
      const narrower = (length ? candidates : teachers).filter(t => nameWords(t.name).some(n => n.length > 2 && sameWord(word, n)))
      if (!narrower.length) break
      candidates = narrower
    }
    if (!length) continue
    const raw = tokens.slice(i, i + length).map(t => t.raw).join(' ')
    if (candidates.length > 1) throw new Misunderstanding(`“${raw}” birden çok öğretmene uyuyor: ${listed(candidates)}. Tam adını yaz.`)
    mark(tokens, i, length)
    found.push(candidates[0])
  }
  take(tokens, /^(dr|prof|doc|hoca(nin|m)?|ogretmen)$/)
  return [...new Set(found)]
}
