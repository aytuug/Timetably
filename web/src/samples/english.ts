import type { PlanInput } from '../types'

/** The samples are stored in Turkish. Longer names come before those they contain. */
const NAMES: [string, string][] = [
  ['Örnek Lise', 'Sample High School'], ['Örnek Üniversite', 'Sample University'],
  ['Spor Salonu', 'Sports Hall'], ['Bilişim Laboratuvarı', 'Computer Lab'], ['Bilgisayar Lab', 'Computer Lab'],
  ['Resim Atölyesi', 'Art Room'], ['Müzik Odası', 'Music Room'], ['Dersliği', 'Classroom'], ['Derslik', 'Classroom'],
  ['Öğretmeni', 'Teacher'], ['Öğretim Üyesi', 'Lecturer'], ['1. yarı', 'half 1'], ['2. yarı', 'half 2'],
  ['Edebiyat', 'Literature'], ['Matematik', 'Maths'], ['Fizik', 'Physics'], ['Kimya', 'Chemistry'], ['Biyoloji', 'Biology'],
  ['Tarih', 'History'], ['Coğrafya', 'Geography'], ['İngilizce', 'English'], ['Almanca', 'German'], ['Din Kültürü', 'Religious Studies'],
  ['Beden Eğitimi', 'PE'], ['Bilişim', 'Computing'], ['Rehberlik', 'Guidance'], ['Resim', 'Art'], ['Müzik', 'Music'],
  ['Grup', 'Group'], ['BIL', 'CS'], ['ELK', 'EE'], ['END', 'IE'], ['Seçmeli', 'Elective'],
]
const translate = (name: string) => NAMES.reduce((text, [turkish, english]) => text.replace(turkish, english), name)
const named = <T extends { name: string }>(list: T[]) => list.map(x => ({ ...x, name: translate(x.name) }))

export const inEnglish = (input: PlanInput): PlanInput => ({
  ...input,
  name: translate(input.name),
  rooms: named(input.rooms),
  teachers: named(input.teachers),
  groups: named(input.groups),
  sections: named(input.sections),
})
