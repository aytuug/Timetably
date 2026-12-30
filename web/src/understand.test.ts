import { describe, expect, test } from 'vitest'
import { EMPTY_PLAN, unavailableText } from './logic'
import { EXAMPLES, understand } from './understand'
import type { PlanInput, Section } from './types'

const section = (name: string): Section =>
  ({ id: name, name, teacherId: '1', meetings: [2], roomType: 'CLASSROOM', preferredRoomId: null, groupIds: [] })
const input: PlanInput = {
  ...EMPTY_PLAN,
  rooms: [
    { id: 'A101', name: 'A101', capacity: 30, type: 'CLASSROOM' },
    { id: 'S', name: 'Spor Salonu', capacity: 60, type: 'SPORTS_HALL' },
  ],
  teachers: ['Dr. Ayşe Yılmaz', 'Mehmet Demir', 'Mehmet Işık', 'Edebiyat Öğretmeni 1', 'Edebiyat Öğretmeni 2', 'Salih Cuma']
    .map(name => ({ id: name, name, unavailable: name.startsWith('Edebiyat') ? [{ day: 'MONDAY', period: 0 }] : [] })),
  sections: ['9-A Matematik', '9-B Matematik', '9-A Fizik', '9-A Beden Eğitimi'].map(section),
}
const apply = (text: string, to = input) =>
  understand(text, to).reduce((plan, r) => {
    if ('problem' in r) throw new Error(`${r.sentence}: ${r.problem}`)
    return r.apply(plan)
  }, to)
const problem = (text: string) => {
  const [r] = understand(text, input)
  return 'problem' in r ? r.problem : `understood: ${r.meaning}`
}
/** Who cannot come when, for the teachers a sentence changed. */
const away = (text: string) => {
  const after = apply(text)
  return Object.fromEntries(after.teachers.filter((t, i) => t.unavailable !== input.teachers[i].unavailable)
    .map(t => [t.name, unavailableText(after, t.unavailable)]))
}

// The day has eight periods, 09:00 to 17:50, with lunch after the fourth.
const AVAILABILITY: [string, Record<string, string>][] = [
  ['Ayşe Yılmaz pazartesi gelemez', { 'Dr. Ayşe Yılmaz': 'Pazartesi' }],
  ['ayse hoca pazartesi günleri gelemiyor.', { 'Dr. Ayşe Yılmaz': 'Pazartesi' }],
  ['AYŞE YILMAZ SALI ÖĞLEDEN SONRA MÜSAİT DEĞİL', { 'Dr. Ayşe Yılmaz': 'Salı 5-8' }],
  ["Yılmaz'ın izin günü cuma", { 'Dr. Ayşe Yılmaz': 'Cuma' }],
  ['Dr. Ayşe Yılmaz pazartesi sabah ve cuma son iki ders gelemez', { 'Dr. Ayşe Yılmaz': 'Pazartesi 1-4; Cuma 7-8' }],
  ['Mehmet Demir yalnızca çarşamba ve perşembe gelebilir', { 'Mehmet Demir': 'Pazartesi; Salı; Cuma' }],
  ['Mehmet Işık sadece öğleden önce gelebilir', { 'Mehmet Işık': 'Pazartesi 5-8; Salı 5-8; Çarşamba 5-8; Perşembe 5-8; Cuma 5-8' }],
  ['Ayşe Yılmaz ve Mehmet Demir salı ilk ders gelemez', { 'Dr. Ayşe Yılmaz': 'Salı 1', 'Mehmet Demir': 'Salı 1' }],
  ['Demir pazartesi-çarşamba 3. dersten sonra gelemez', { 'Mehmet Demir': 'Pazartesi 4-8; Salı 4-8; Çarşamba 4-8' }],
  ['Demir salı 1-2. ve 5. ders gelemez', { 'Mehmet Demir': 'Salı 1-2; Salı 5' }],
  ["Demir salı 15:30'dan sonra gelemez", { 'Mehmet Demir': 'Salı 6-8' }],
  ["Demir salı saat 10'dan önce gelemez", { 'Mehmet Demir': 'Salı 1' }],
  ['Demir salı 9:00-11:00 arası gelemez', { 'Mehmet Demir': 'Salı 1-2' }],
  ['Salih Cuma salı gelemez', { 'Salih Cuma': 'Salı' }],
  ['Edebiyat Öğretmeni 2 cuma gelemez', { 'Edebiyat Öğretmeni 2': 'Pazartesi 1; Cuma' }],
  ['Edebiyat Öğretmeni 1 pazartesi gelebilir', { 'Edebiyat Öğretmeni 1': '' }],
]

test.each(AVAILABILITY)('%s', (sentence, expected) => {
  expect(away(sentence)).toEqual(expected)
})

test('a time that is only partly within a period counts against whoever is not there', () => {
  expect(away("Demir salı 12:30'dan önce gelemez")).toEqual({ 'Mehmet Demir': 'Salı 1-4' })
  expect(away("Demir yalnızca salı 12:30'dan önce gelebilir")).toEqual({ 'Mehmet Demir': 'Pazartesi; Salı 4-8; Çarşamba; Perşembe; Cuma' })
  expect(away("Demir yalnızca salı 12:50'den önce gelebilir")).toEqual({ 'Mehmet Demir': 'Pazartesi; Salı 5-8; Çarşamba; Perşembe; Cuma' })
})

test('the whole school', () => {
  expect(apply('Cuma ders olmasın').grid.days).toEqual(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY'])
  expect(apply('Cumartesi de ders var').grid.days).toHaveLength(6)
  expect(apply('Yalnızca hafta içi ders olsun', apply('Hafta sonu ders olsun')).grid.days).toEqual(input.grid.days)
  expect(Object.values(away('Cuma son iki saat ders olmasın')).every(t => t.endsWith('Cuma 7-8'))).toBe(true)
  expect(Object.keys(away('Hiçbir öğretmen çarşamba 8. ders gelemez'))).toHaveLength(input.teachers.length)
})

test('lessons: rooms and weekly hours', () => {
  const lesson = (text: string, name: string) => apply(text).sections.find(s => s.name === name)
  expect(lesson("Matematik dersleri A101'de olsun", '9-B Matematik')).toMatchObject({ preferredRoomId: 'A101' })
  expect(lesson("9-A Matematik A101'de olsun", '9-B Matematik')).toMatchObject({ preferredRoomId: null })
  expect(lesson('Fizik fen laboratuvarında yapılsın', '9-A Fizik')).toMatchObject({ roomType: 'SCIENCE_LAB', preferredRoomId: null })
  expect(lesson('Beden Eğitimi spor salonunda olsun', '9-A Beden Eğitimi')).toMatchObject({ roomType: 'SPORTS_HALL', preferredRoomId: 'S' })
  expect(lesson('9-A Matematik haftada 2 + 2 + 1 saat olsun', '9-A Matematik')).toMatchObject({ meetings: [2, 2, 1] })
})

test('the importance of rules', () => {
  expect(apply('Öğrencilerin boş saati kesinlikle olmasın').weights).toEqual({ 'Student gaps': { hard: 1, soft: 0 } })
  expect(apply('Öğretmenlerin dersleri arasında boşluk olmasın').weights).toEqual({ 'Teacher gaps': { hard: 0, soft: 10 } })
  expect(apply('Öğretmenlerin boş saati önemli değil').weights).toEqual({ 'Teacher gaps': { hard: 0, soft: 0 } })
  expect(apply('Aynı dersin iki oturumu aynı günde olmasın').weights).toEqual({ 'Same section same day': { hard: 0, soft: 50 } })
  expect(apply('Dersler mutlaka tercih edilen mekânda olsun').weights).toEqual({ 'Preferred room': { hard: 1, soft: 0 } })
})

describe('refuses rather than guesses', () => {
  test.each([
    ['Mehmet salı gelemez', '“Mehmet” birden çok öğretmene uyuyor: Mehmet Demir, Mehmet Işık. Tam adını yaz.'],
    ['Ayşe Yıldız salı gelemez', '“Yıldız” anlaşılmadı.'],
    ['Zeynep Kaya salı gelemez', '“Zeynep Kaya” anlaşılmadı: bu adda bir öğretmen ya da ders yok ya da kelime tanınmıyor.'],
    ['Ayşe Yılmaz salı hariç gelemez', '“hariç” anlaşılmadı.'],
    ['Ayşe Yılmaz salı veya çarşamba gelemez', '“veya” anlaşılmadı.'],
    ['Ayşe Yılmaz gelemez', 'Hangi gün ya da saat? Onu da yaz.'],
    ['Ayşe Yılmaz salı', 'Ne istendiği anlaşılmadı. “gelemez”, “yalnızca … gelebilir” ya da “ders olmasın” gibi bitir.'],
    ['Ayşe Yılmaz cumartesi gelemez', 'Cumartesi zaten ders günü değil.'],
    ['Ayşe Yılmaz salı 9. ders gelemez', 'Ders saatleri 1 ile 8 arasında olmalı.'],
    ['Ayşe Yılmaz öğleden sonra salı gelemez', 'Önce günü, sonra saati yaz: “pazartesi öğleden sonra” gibi.'],
    ["Kimya A101'de olsun", 'Adında “Kimya” geçen bir ders yok.'],
    ['Boş saat olmasın', 'Öğrencilerin mi, öğretmenlerin mi boş saati? Onu da yaz.'],
    ['Ayşe Yılmaz’ın öğretmenler gibi boş saati olmasın', '“Ayşe”, “Yılmaz”, “gibi” anlaşılmadı.'],
    ['merhaba', '“merhaba” anlaşılmadı.'],
  ])('%s', (sentence, expected) => expect(problem(sentence)).toBe(expected))

  test('any sentence as soon as it has a word it does not know', () => {
    const known = [...AVAILABILITY.map(([s]) => s), ...EXAMPLES]
    for (const sentence of known) {
      const words = sentence.replace(/\.$/, '').split(' ')
      expect(understand(sentence, input)[0], sentence).toHaveProperty('apply')
      for (let i = 0; i <= words.length; i++) {
        for (const extra of ['hariç', 'belki', 'zurna']) {
          const spoiled = [...words.slice(0, i), extra, ...words.slice(i)].join(' ')
          expect(understand(spoiled, input).some(r => 'apply' in r), spoiled).toBe(false)
        }
      }
    }
  })
})

test('reads several sentences, also in one line', () => {
  const results = understand('Dr. Ayşe Yılmaz salı gelemez. Mehmet Demir 1. ders gelemez\nolmadı; Cuma ders olmasın', input)
  expect(results.map(r => 'apply' in r)).toEqual([true, true, false, true])
})

test('times for lessons', () => {
  const closed = (text: string, to = input) => {
    const after = apply(text, to)
    return Object.fromEntries(after.sections.filter(s => s.unavailable).map(s => [s.name, unavailableText(after, s.unavailable!)]))
  }
  const afternoons = 'Pazartesi 5-8; Salı 5-8; Çarşamba 5-8; Perşembe 5-8; Cuma 5-8'
  expect(closed('9-A Matematik pazartesi olmasın')).toEqual({ '9-A Matematik': 'Pazartesi' })
  expect(closed('Matematik dersleri sabah olsun')).toEqual({ '9-A Matematik': afternoons, '9-B Matematik': afternoons })
  expect(closed('Fizik yalnızca salı olabilir')).toEqual({ '9-A Fizik': 'Pazartesi; Çarşamba; Perşembe; Cuma' })
  expect(closed('9-A Fizik salı ilk ders olabilir', apply('9-A Fizik salı olmasın'))).toEqual({ '9-A Fizik': 'Salı 2-8' })
  expect(apply('9-A Fizik salı olmasın').teachers).toEqual(input.teachers)
})

test('daily limits and free days', () => {
  expect(apply('Öğretmenler günde en çok 6 saat ders versin').limits).toEqual({ teacherHours: 6 })
  expect(apply('Öğrenciler günde en fazla yedi saat ders görsün').limits).toEqual({ groupHours: 7 })
  const teacher = (text: string) => apply(text).teachers.filter((t, i) => t !== input.teachers[i])
  expect(teacher('Ayşe Yılmaz günde en çok 4 saat ders versin')).toMatchObject([{ name: 'Dr. Ayşe Yılmaz', maxHours: 4 }])
  expect(teacher("Mehmet Demir'in bir günü boş kalsın")).toMatchObject([{ name: 'Mehmet Demir', freeDays: 1 }])
  expect(problem('Günde en çok 6 saat olsun')).toMatch(/^Kimin için/)
  expect(problem('Öğretmenler günde en çok 9 saat ders versin')).toMatch(/1 ile 8/)
  expect(problem("Mehmet Demir'in 5 günü boş kalsın")).toMatch(/1 ile 4/)
})
