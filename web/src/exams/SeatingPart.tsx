import { useMemo, useState, type CSSProperties } from 'react'
import { count, language, t } from '../language'
import { Printer } from '../Print'
import type { PlanInput } from '../types'
import { dateText, timing, type ExamPlan } from './exams'
import { MOST_COLUMNS, NO_HALL, readStudents, seat, writeStudents, wrongSizes, type Hall, type Room, type Seating, type Sitter } from './seating'

/** Far apart from each other, in this order. The letters tell exams apart where colours do not. */
const HUES = [215, 25, 165, 45, 330, 125, 255, 0]
const letter = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1))

type Props = { input: PlanInput; plan: ExamPlan; onChange: (plan: ExamPlan) => void }

/** Seats for every student, session by session, to print and put on the doors. */
export function SeatingPart({ input, plan, onChange }: Props) {
  const hall = plan.hall ?? NO_HALL
  const slots = useMemo(() => [...new Map(plan.places.map(p => [`${p.date} ${p.session}`, { date: p.date, session: p.session }]))]
    .sort(([, a], [, b]) => a.date.localeCompare(b.date) || a.session - b.session), [plan])
  const [chosen, setChosen] = useState('')
  const [key, slot] = slots.find(([k]) => k === chosen) ?? slots[0] ?? []
  const seating = useMemo(() => (slot ? seat(input, plan, slot) : undefined), [input, plan, key])
  if (!slot || !seating) return <p className="empty">{t('Oturma planı sınav takvimine dayanır. Önce sınav programını oluştur.', 'Seating follows the exam calendar. Create the exam timetable first.')}</p>

  const set = (patch: Partial<Hall>) => onChange({ ...plan, hall: { ...hall, ...patch } })
  const exams = new Map(plan.exams.map(e => [e.id, e.name]))
  const rooms = new Map(input.rooms.map(r => [r.id, r.name]))
  const close = seating.rooms.reduce((sum, r) => sum + r.close, 0)
  const when = (r: { date: string; session: number }) => `${dateText(r.date)}, ${timing(plan).text({ examId: '', session: r.session }).start}`
  /** Position of each exam of this session, for its colour and letter. */
  const order = [...new Set(plan.places.filter(p => p.date === slot.date && p.session === slot.session).map(p => p.examId))]
  const colour = (id: string) => ({ '--hue': HUES[order.indexOf(id) % HUES.length] }) as CSSProperties
  /** Seated only when printing, as the whole period can be a lot. */
  const everything = () => seat(input, plan)
  const mixing = order.length > 1
  return (
    <>
      <p className="hint">{t('Her öğrenciye salon ve sıra verir. Veriler ve sınav takvimi değişmedikçe herkesin yeri aynı kalır; bu yüzden listeleri takvim kesinleşince yazdır.', 'Gives every student a room and a seat. Seats stay the same as long as the data and the exam calendar do, so print the lists once the calendar is final.')}</p>
      <label className="check">
        <input type="checkbox" checked={hall.mix} onChange={e => set({ mix: e.target.checked })} />
        {t('Aynı saatteki sınavları salonlarda karıştır', 'Mix the exams of a session in its rooms')}
      </label>
      <p className="hint">{t('Yan yana oturanlar olabildiğince farklı sınavdan olur. Öğrenci, takvimde sınavının yanında yazan salon dışında bir salona da düşebilir; geçerli olan bu listelerdir. Süreleri farklı olduğu için başka oturuma taşan sınavlar karıştırılmaz.', 'Neighbours write different exams wherever possible. Students may get another room than the calendar gives for their exam; these lists are what counts. Exams that run on into another session are not mixed with the others.')}</p>
      <label className="field">{t('Yan yana kaç kişi oturur', 'Seats side by side')}
        <Columns value={hall.columns} onSave={columns => set({ columns })} />
      </label>
      <Students input={input} hall={hall} onSave={students => set({ students })} />
      <div className="chooser">
        <select aria-label={t('Oturum', 'Session')} value={key} onChange={e => setChosen(e.target.value)}>
          {slots.map(([k, s]) => <option key={k} value={k}>{when(s)}</option>)}
        </select>
        <Printer label={t('Kapı listeleri', 'Door lists')} title={t('Kapı listelerini yazdır', 'Print door lists')} hint={t('Her salon için oturma düzeni ve isim listesi.', 'The seats and a list of names for each room.')}
          choices={[
            [t('Yalnızca bu oturum', 'Only this session'), () => doorPages(seating.rooms)],
            [t('Bütün oturumlar', 'All sessions'), () => doorPages(everything().rooms)],
          ]} />
        <Printer label={t('Öğrenci listeleri', 'Student lists')} title={t('Öğrenci listelerini yazdır', 'Print student lists')} hint={t('Her sınav için kimin hangi salonda, kaçıncı sırada oturduğu; panoya asmak için.', 'For each exam, who sits in which room and seat; for the notice board.')}
          choices={[
            [t('Yalnızca bu oturum', 'Only this session'), () => studentPages(seating)],
            [t('Bütün oturumlar', 'All sessions'), () => studentPages(everything())],
          ]} />
      </div>
      {seating.standing.length > 0 && <p className="warning">{t(`${seating.standing.length} öğrenciye yer kalmadı. Takvimde bu oturumun sınavlarına salon ekle.`, `${count(seating.standing.length, 'student')} without a seat. Add rooms to the exams of this session in the calendar.`)}</p>}
      <p>{close === 0 ? t('Aynı sınava giren iki kişi yan yana oturmuyor.', 'Nobody sits next to someone with the same exam.')
        : t(`Aynı sınava giren ${close} çift yan yana oturuyor.`, `${count(close, 'pair')} with the same exam sit side by side.`) + ' ' + (mixing && !hall.mix ? t('Karıştırmak bunu azaltabilir.', 'Mixing may help.') : t('Salonların doluluk oranını düşürmek bunu azaltır.', 'Using a smaller percentage of the seats helps.'))}</p>
      <div className="halls">
        {seating.rooms.map(r => (
          <section key={r.key} aria-label={rooms.get(r.roomId)}>
            <div className="title">
              <h2>{rooms.get(r.roomId)}</h2>
              <label>{t('Yan yana', 'Side by side')} <Columns value={hall.roomColumns[r.roomId] ?? hall.columns} onSave={n => set({ roomColumns: { ...hall.roomColumns, [r.roomId]: n } })} /></label>
            </div>
            <p className="legend">{order.map((id, i) => ({ id, i, n: r.seats.filter(s => s?.examId === id).length })).filter(x => x.n).map(x => <span key={x.id} style={colour(x.id)}>{letter(x.i)}: {exams.get(x.id)} ({x.n})</span>)}</p>
            <div className="scroll">
              <div className="seats" style={{ gridTemplateColumns: `repeat(${r.columns}, minmax(3.4rem, 1fr))` }}>
                {r.seats.map((s, i) => s
                  ? <div key={i} style={colour(s.examId)} title={[s.name, s.group, exams.get(s.examId)].filter(Boolean).join(' · ')}><b>{i + 1}</b><i>{letter(order.indexOf(s.examId))}</i><span>{s.id}</span><small>{s.name || s.group}</small></div>
                  : <div key={i} className="free"><b>{i + 1}</b></div>)}
              </div>
            </div>
          </section>
        ))}
      </div>
    </>
  )

  function doorPages(list: Room[]) {
    return list.map(r => {
      const taken = r.seats.flatMap((s, i) => (s ? [{ ...s, seat: i + 1 }] : []))
      return (
        <section key={r.key} className="sheet door">
          <header><h1>{rooms.get(r.roomId)}</h1><p>{input.name} · {when(r)} · {t(`${taken.length} öğrenci`, count(taken.length, 'student'))}</p></header>
          <p className="front">{t('Tahta', 'Front')}</p>
          <div className="seats" style={{ gridTemplateColumns: `repeat(${r.columns}, minmax(0, 1fr))` }}>
            {r.seats.map((s, i) => <div key={i}><b>{i + 1}</b>{s && <><span>{s.id}</span><small>{s.name || s.group}</small></>}</div>)}
          </div>
          <PeopleTable people={taken} columns={[t('Sıra', 'Seat'), t('No', 'No.'), t('Ad', 'Name'), t('Grup', 'Group'), t('Sınav', 'Exam')]} cells={p => [p.seat, p.id, p.name, p.group, exams.get(p.examId)!]} />
        </section>
      )
    })
  }

  function studentPages({ rooms: list }: Seating) {
    const byExam = new Map<string, { room: Room; people: (Sitter & { room: string; seat: number })[] }>()
    for (const r of list) {
      r.seats.forEach((s, i) => {
        if (!s) return
        if (!byExam.has(s.examId)) byExam.set(s.examId, { room: r, people: [] })
        byExam.get(s.examId)!.people.push({ ...s, room: rooms.get(r.roomId)!, seat: i + 1 })
      })
    }
    const order = new Intl.Collator(language, { numeric: true }).compare
    return [...byExam].map(([id, { room, people }]) => (
      <section key={id} className="sheet door">
        <header><h1>{exams.get(id)}</h1><p>{input.name} · {when(room)} · {t(`${people.length} öğrenci`, count(people.length, 'student'))}</p></header>
        <PeopleTable people={people.sort((a, b) => order(a.group, b.group) || order(a.id, b.id))} columns={[t('No', 'No.'), t('Ad', 'Name'), t('Grup', 'Group'), t('Salon', 'Room'), t('Sıra', 'Seat')]} cells={p => [p.id, p.name, p.group, p.room, p.seat]} />
      </section>
    ))
  }
}

/** Two columns on the page; those that would be empty throughout are left out. */
function PeopleTable<T>({ people, columns, cells }: { people: T[]; columns: string[]; cells: (person: T) => (string | number)[] }) {
  const rows = people.map(cells)
  const used = columns.map((_, i) => i).filter(i => rows.some(r => r[i] !== ''))
  const half = Math.ceil(rows.length / 2)
  return (
    <div className="halves">
      {[rows.slice(0, half), rows.slice(half)].map((part, n) => part.length > 0 && (
        <table key={n}>
          <thead><tr>{used.map(i => <th key={i}>{columns[i]}</th>)}</tr></thead>
          <tbody>{part.map((r, k) => <tr key={k}>{used.map(i => <td key={i}>{r[i]}</td>)}</tr>)}</tbody>
        </table>
      ))}
    </div>
  )
}

function Columns({ value, onSave }: { value: number; onSave: (columns: number) => void }) {
  return <input key={value} type="number" min={1} max={MOST_COLUMNS} step={1} required defaultValue={value} aria-label={t('Yan yana kaç kişi oturur', 'Seats side by side')}
    onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
    onBlur={e => (e.target.validity.valid ? +e.target.value !== value && onSave(+e.target.value) : (e.target.value = String(value)))} />
}

function Students({ input, hall, onSave }: { input: PlanInput; hall: Hall; onSave: (students: Hall['students']) => void }) {
  const saved = writeStudents(input, hall.students)
  const [text, setText] = useState(saved)
  const [problems, setProblems] = useState<string[]>([])
  const sizes = wrongSizes(input, hall.students)
  const school = !input.enrollments.length
  return (
    <details className="students">
      <summary>{t('Öğrenci isimleri (isteğe bağlı)', 'Names of students (optional)')}{hall.students.length > 0 && ` · ${hall.students.length}`}</summary>
      <p className="hint">{school
        ? t('Excel’den üç sütunu kopyalayıp buraya yapıştır: numara, ad soyad, grup. Grup adı Veriler sekmesindekiyle aynı olmalı. Listesi olmayan gruplarda isim yerine numara yazar.', 'Copy three columns from a spreadsheet and paste them here: number, name, group. Groups are called as on the Data tab. Groups without a list get numbers instead of names.')
        : t('Excel’den iki sütunu kopyalayıp buraya yapıştır: öğrenci numarası, ad soyad. Numaralar ders kayıtlarındakiyle aynı olmalı.', 'Copy two columns from a spreadsheet and paste them here: student number and name. The numbers are those of the enrollments.')}{' '}
        {t('İsimler bu tarayıcıdan çıkmaz, ama indirdiğin yedek dosyasında yer alır.', 'The names never leave this browser, but they are part of the backups you download.')}</p>
      <textarea rows={8} spellCheck={false} aria-label={t('Öğrenci listesi', 'List of students')} value={text} placeholder={school ? `101\tAyşe Yılmaz\t${input.groups[0]?.name ?? '9-A'}` : `${input.enrollments[0]?.studentId}\tAyşe Yılmaz`} onChange={e => { setText(e.target.value); setProblems([]) }} />
      {problems.length > 0 && <ul className="warning">{problems.slice(0, 8).map(p => <li key={p}>{p}</li>)}{problems.length > 8 && <li>{t(`ve ${problems.length - 8} sorun daha`, `and ${problems.length - 8} more`)}</li>}</ul>}
      {!problems.length && sizes.length > 0 && <ul className="warning">{sizes.slice(0, 8).map(p => <li key={p}>{p}</li>)}</ul>}
      <button disabled={text === saved} onClick={() => {
        const read = readStudents(input, text)
        setProblems(read.problems)
        if (read.problems.length) return
        onSave(read.students)
        setText(writeStudents(input, read.students))
      }}>{t('İsimleri kaydet', 'Save names')}</button>
    </details>
  )
}
