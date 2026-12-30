import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { examEvents } from '../calendar'
import { CalendarButton } from '../CalendarButton'
import { Cell, Rows } from '../DataTab'
import { count, lower, t } from '../language'
import { hue, newId, time } from '../logic'
import { usePhone } from '../media'
import { PrintButton } from '../Print'
import type { Period, PlanInput } from '../types'
import { SeatingPart } from './SeatingPart'
import { withDuties } from './duties'
import {
  checkExams, dateText, daysBetween, EXAM_RULES, examObstacles, examProblem, isWeekend, missingForExams, MOST_DAYS, MOST_MINUTES, newExamPlan, NO_INVIGILATION, seatsIn, staffDuring,
  tidyExams, timing, withPlace, withSection, withSharedExams, type Duty, type ExamPlace, type ExamPlan, type ExamReport, type Invigilation, type Sitting,
} from './exams'

type Props = { input: PlanInput; plan: ExamPlan; locked: boolean; onChange: (plan: ExamPlan, afresh?: boolean) => void }

const PARTS = { calendar: t('Takvim', 'Calendar'), list: t('Sınav listesi', 'List of exams'), setup: t('Tarih ve salonlar', 'Dates and rooms'), seating: t('Oturma planı', 'Seating') }

/** Exams for the lessons of the plan. Changes here are saved at once; undoing is what the button at the top is for. */
export function ExamTab({ plan, report, ...rest }: Omit<Props, 'plan'> & { plan?: ExamPlan; report?: ExamReport }) {
  const [part, setPart] = useState<keyof typeof PARTS>(plan?.places.length ? 'calendar' : 'setup')
  const { input, locked } = rest
  /** Whatever changes, every room gets its invigilators, and as few as possible of them change. */
  const onChange = (next: ExamPlan, afresh = false) => rest.onChange(withDuties(input, next, afresh))
  // Whoever starts a run wants to see what comes of it.
  useEffect(() => {
    if (locked) setPart('calendar')
  }, [locked])
  if (!input.sections.length) {
    return <p className="empty">{t('Önce Veriler sekmesinden öğretmen, mekân, grup ve ders ekle.', 'First add teachers, rooms, groups and lessons on the Data tab.')}</p>
  }
  if (!plan) {
    return (
      <div className="empty exam-intro">
        <p>{t('Vize, final ya da ortak sınavlar için tarih ve salonları ayarlar. Öğrenci, ders ve mekân bilgilerini bu plandan alır; haftalık programı değiştirmez.', 'Finds dates and rooms for midterms, finals or shared exams. It uses the students, lessons and rooms of this plan and leaves the weekly timetable alone.')}</p>
        <button className="primary" onClick={() => { setPart('setup'); onChange(newExamPlan(input)) }}>{t('Sınav programına başla', 'Begin an exam timetable')}</button>
      </div>
    )
  }
  const props = { ...rest, onChange, plan }
  const obstacles = examObstacles(input, plan)
  const todo = missingForExams(plan, input)
  return (
    <div className="data exams">
      <nav aria-label={t('Sınav bölümleri', 'Parts of the exam timetable')}>
        {(Object.keys(PARTS) as (keyof typeof PARTS)[]).map(p => (
          <button key={p} aria-current={p === part} onClick={() => setPart(p)}>{PARTS[p]}{p === 'list' && ` (${plan.exams.length})`}</button>
        ))}
      </nav>
      {(obstacles.length > 0 || todo.length > 0) && (
        <section className="obstacles" aria-label={t('Eksikler', 'Problems')}>
          <h2>{todo.length ? t('Başlamadan önce', 'Before you can begin') : t('Bu ayarlarla kurallara tam uyan bir sınav programı yok', 'No exam timetable can follow all the rules with these settings')}</h2>
          <ul>
            {todo.map(p => <li key={p}>{p}</li>)}
            {obstacles.slice(0, 6).map(o => <li key={o.problem}>{o.problem} <span>{o.fix}</span></li>)}
          </ul>
        </section>
      )}
      {part === 'calendar' ? (report ? <Calendar {...props} report={report} /> : (
        <p className="empty">{locked ? t('İlk program hazırlanıyor…', 'Preparing the first timetable…') : t('Henüz sınav programı yok. “Sınav programı oluştur” ile başla.', 'No exam timetable yet. Begin with “Create exam timetable”.')}</p>
      )) : (
        <fieldset disabled={locked}>{part === 'list' ? <List {...props} /> : part === 'seating' ? <SeatingPart {...props} /> : <Setup {...props} />}</fieldset>
      )}
      {part === 'setup' && !plan.places.length && (
        <button className="next" onClick={() => { setPart('list'); scrollTo(0, 0) }}>{t('Sonraki adım', 'Next step')}: {PARTS.list}</button>
      )}
      {part === 'list' && !plan.places.length && (
        <button className="next" onClick={() => { setPart('calendar'); scrollTo(0, 0) }}>{t('Sonraki adım', 'Next step')}: {PARTS.calendar}</button>
      )}
    </div>
  )
}

/** Takes over what was typed when the field is left, so that not every letter is a step to undo. */
function Field({ value, optional, onSave, ...rest }: { value: string; /** May be left empty. */ optional?: boolean; onSave: (value: string) => void } & Omit<React.ComponentProps<'input'>, 'value' | 'defaultValue'>) {
  return (
    <input key={value} {...rest} defaultValue={value}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={e => {
        const typed = e.target.value.trim()
        if ((typed || (optional && !e.target.validity.badInput)) && typed !== value && e.target.validity.valid) onSave(typed)
        else e.target.value = value
      }} />
  )
}

function Setup({ input, plan, onChange }: Props) {
  const set = (patch: Partial<ExamPlan>) => onChange(tidyExams(input, { ...plan, ...patch }))
  const setRange = (from: string, to: string) => {
    const end = to < from ? from : to
    const days = daysBetween(from, end)
    const before = new Set(daysBetween(plan.from, plan.to))
    // Days that were there before stay as they were chosen; new ones are exam days unless on a weekend.
    set({ from, to: days.at(-1)!, dates: days.filter(d => (before.has(d) ? plan.dates.includes(d) : !isWeekend(d))) })
  }
  const setSession = (i: number, patch: Partial<Period>) => set({ sessions: plan.sessions.map((s, j) => (i === j ? { ...s, ...patch } : s)) })
  const invigilation = plan.invigilation ?? NO_INVIGILATION
  const setInvigilation = (patch: Partial<Invigilation>) => set({ invigilation: { ...invigilation, ...patch } })
  const open = input.rooms.filter(r => !plan.closedRoomIds.includes(r.id))
  return (
    <>
      <h2>{t('Sınav günleri', 'Exam days')}</h2>
      <div className="limits">
        <label className="field">{t('İlk gün', 'First day')}
          <Field type="date" min="2000-01-01" max="2099-12-31" required value={plan.from} onSave={from => setRange(from, plan.to)} />
        </label>
        <label className="field">{t('Son gün', 'Last day')}
          <Field type="date" min={plan.from} max="2099-12-31" required value={plan.to} onSave={to => setRange(plan.from, to)} />
        </label>
      </div>
      <p className="hint">{t(`Sınav yapılmayacak günlerin işaretini kaldır. En çok ${MOST_DAYS} günlük bir dönem seçilebilir.`, `Untick the days without exams. The period can be at most ${MOST_DAYS} days long.`)}</p>
      <div className="checks dates">
        {daysBetween(plan.from, plan.to).map(d => (
          <label key={d} className="check">
            <input type="checkbox" checked={plan.dates.includes(d)}
              onChange={e => set({ dates: e.target.checked ? [...plan.dates, d].sort() : plan.dates.filter(x => x !== d) })} />
            {dateText(d, 'short')}
          </label>
        ))}
      </div>
      <h2>{t('Oturumlar', 'Sessions')}</h2>
      <p className="hint">{t('Sınavlar oturumun başında başlar ve oturum boyunca sürer. Süresi farklı olanlara Sınav listesi bölümünde ayrı süre yazılabilir.', 'Exams begin with their session and last as long as it does. Those that take more or less time can have their own duration in the list of exams.')}</p>
      <ul className="sessions">
        {plan.sessions.map((s, i) => (
          <li key={i}>
            <span>{i + 1}.</span>
            <Field type="time" required aria-label={t(`${i + 1}. oturum başlangıcı`, `Start of session ${i + 1}`)} value={time(s.start)} onSave={start => setSession(i, { start })} />
            <Field type="time" required aria-label={t(`${i + 1}. oturum bitişi`, `End of session ${i + 1}`)} value={time(s.end)} onSave={end => setSession(i, { end })} />
            {i === plan.sessions.length - 1 && <button className="quiet" onClick={() => set({ sessions: plan.sessions.slice(0, -1) })}>{t('Sil', 'Delete')}</button>}
          </li>
        ))}
      </ul>
      {plan.sessions.length < 10 && (
        <button onClick={() => {
          const hour = Math.min(22, +(plan.sessions.at(-1)?.end ?? '08:00').slice(0, 2) + 1)
          const at = (h: number) => `${String(h).padStart(2, '0')}:00`
          set({ sessions: [...plan.sessions, { start: at(hour), end: at(hour + 1) }] })
        }}>{t('Oturum ekle', 'Add session')}</button>
      )}
      <h2>{t('Kurallar', 'Rules')}</h2>
      <div className="limits">
        <label className="field">{t('Bir öğrenciye günde en çok kaç sınav', 'Most exams a day for a student')}
          <Field type="number" min={1} max={10} step={1} required value={String(plan.perDay)} onSave={v => set({ perDay: +v })} />
        </label>
        <label className="field">{t('Salonların yüzde kaçı dolsun', 'Percentage of seats to use')}
          <Field type="number" min={10} max={100} step={1} required value={String(plan.seating)} onSave={v => set({ seating: +v })} />
        </label>
      </div>
      <p className="hint">{t('Yüzde 50, öğrencilerin birer sıra boşlukla oturması demektir. Öğrencilerin aynı anda iki sınavı hiç olmaz; aynı gün ve arka arkaya sınavlardan olabildiğince kaçınılır.', '50 percent leaves an empty seat next to every student. Students never have two exams at once; exams on the same day or right after one another are avoided where possible.')}</p>
      <h2>{t('Sınav salonları', 'Exam rooms')}</h2>
      <p className="hint">{t(`${open.length} salonda toplam ${open.reduce((sum, r) => sum + seatsIn(plan, r.capacity), 0)} öğrenci oturabilir.`, `${count(open.length, 'room')} with ${count(open.reduce((sum, r) => sum + seatsIn(plan, r.capacity), 0), 'seat')} in total.`)}</p>
      <div className="checks">
        {input.rooms.map(r => (
          <label key={r.id} className="check">
            <input type="checkbox" checked={!plan.closedRoomIds.includes(r.id)} onChange={e =>
              set({ closedRoomIds: e.target.checked ? plan.closedRoomIds.filter(id => id !== r.id) : [...plan.closedRoomIds, r.id] })} />
            {r.name} ({seatsIn(plan, r.capacity)})
          </label>
        ))}
      </div>
      <h2>{t('Gözetmenler', 'Invigilators')}</h2>
      <p className="hint">{t('Görevler öğretmenlere olabildiğince eşit dağıtılır. Bir gözetmeni değiştirmek için takvimde sınava tıkla.', 'Duties are shared among the teachers as evenly as possible. To change an invigilator, click the exam in the calendar.')}</p>
      <div className="limits">
        <label className="field">{t('Her salonda', 'In every room')}
          <select value={invigilation.perRoom} onChange={e => setInvigilation({ perRoom: +e.target.value })}>
            <option value={0}>{t('Gözetmen atama', 'Assign nobody')}</option>
            {[1, 2, 3].map(n => <option key={n} value={n}>{t(`${n} gözetmen`, count(n, 'invigilator'))}</option>)}
          </select>
        </label>
        {invigilation.perRoom > 0 && (
          <label className="field">{t('Dersin kendi öğretmeni', 'Teachers of the lesson itself')}
            <select value={invigilation.own} onChange={e => setInvigilation({ own: e.target.value as Invigilation['own'] })}>
              <option value="any">{t('Fark etmez', 'No matter')}</option>
              <option value="prefer">{t('Kendi sınavında görev alsın', 'Watch over their own exam')}</option>
              <option value="avoid">{t('Mümkünse kendi sınavında olmasın', 'Not at their own exam, if possible')}</option>
            </select>
          </label>
        )}
      </div>
      {invigilation.perRoom > 0 && (
        <>
          <label className="check">
            <input type="checkbox" checked={invigilation.hours} onChange={e => setInvigilation({ hours: e.target.checked })} />
            {t('Öğretmenin gelemediği saatlere görev yazma', 'No duties in hours when a teacher is unavailable')}
          </label>
          <p className="hint">{t('Görev almayacak öğretmenlerin işaretini kaldır.', 'Untick teachers who should have no duties.')}</p>
          <div className="checks">
            {input.teachers.map(x => (
              <label key={x.id} className="check">
                <input type="checkbox" checked={!invigilation.closedTeacherIds.includes(x.id)} onChange={e => setInvigilation({
                  closedTeacherIds: e.target.checked ? invigilation.closedTeacherIds.filter(id => id !== x.id) : [...invigilation.closedTeacherIds, x.id],
                })} />
                {x.name}
              </label>
            ))}
          </div>
        </>
      )}
    </>
  )
}

function List({ input, plan, onChange }: Props) {
  const { sittings } = useMemo(() => examProblem(input, plan), [input, plan])
  const [choosing, setChoosing] = useState<string>()
  const names = new Map(input.sections.map(s => [s.id, s.name]))
  const groups = new Map(input.groups.map(g => [g.id, g]))
  const examined = new Set(plan.exams.flatMap(e => e.sectionIds))
  const left = input.sections.filter(s => !examined.has(s.id))
  const shared = withSharedExams(plan)
  const columns = [t('Sınav', 'Exam'), t('Süre (dk)', 'Minutes'), t('Dersler', 'Lessons'), t('Öğrenci', 'Students')]
  const setMinutes = (id: string, minutes: number) => onChange({
    ...plan, exams: plan.exams.map(({ minutes: old, ...e }) => (e.id === id ? { ...e, ...(minutes && { minutes }) } : { ...e, ...(old && { minutes: old }) })),
  })
  return (
    <>
      <p className="hint">{t('Sınavı olmayan dersleri listeden sil. Aynı sınava giren dersleri tek sınavda birleştir.', 'Delete lessons without an exam from the list. Combine lessons that take the same exam into one.')} {input.enrollments.length
        ? t('Öğrenci sayısı, derslere kayıtlı öğrencilerden hesaplanır.', 'The number of students follows from the enrollments.')
        : t('Öğrenci sayısı, Veriler sekmesinde o derse giren grupların toplamıdır.', 'The number of students is the sum of the groups that attend the lesson, as entered on the Data tab.')} {t('Süresi boş olan sınav oturum boyunca sürer; oturumdan uzun olan sonraki oturuma taşar.', 'Without minutes, an exam lasts as long as its session; a longer one goes on into the next session.')}</p>
      <div className="actions">
        {shared.exams.length < plan.exams.length && (
          <button onClick={() => onChange(shared)}>{t('Şubelere ortak sınav yap', 'Share exams between parallel classes')} ({plan.exams.length} → {shared.exams.length})</button>
        )}
        {left.length > 0 && (
          <button onClick={() => onChange({ ...plan, exams: [...plan.exams, ...left.map(s => ({ id: newId(), name: s.name, sectionIds: [s.id] }))] })}>
            {t(`Sınavı olmayan ${left.length} dersi ekle`, `Add ${count(left.length, 'lesson')} without an exam`)}
          </button>
        )}
      </div>
      <Rows rows={sittings} columns={columns} brief={s => t(`${s.sectionIds.length} ders · ${s.students} öğrenci`, `${count(s.sectionIds.length, 'lesson')} · ${count(s.students, 'student')}`)}
        onRemove={row => onChange({ ...plan, exams: plan.exams.filter(e => e.id !== row.id), places: plan.places.filter(p => p.examId !== row.id) })}>
        {exam => (
          <>
            <Cell label={columns[0]}>
              <Field className="wide" aria-label={columns[0]} maxLength={200} value={exam.name}
                onSave={name => onChange({ ...plan, exams: plan.exams.map(e => (e.id === exam.id ? { ...e, name } : e)) })} />
            </Cell>
            <Cell label={columns[1]}>
              <Field type="number" optional min={5} max={MOST_MINUTES} step={5} aria-label={t(`${exam.name}: süre (dakika)`, `${exam.name}: minutes`)} placeholder={t('oturum', 'session')}
                value={String(exam.minutes ?? '')} onSave={v => setMinutes(exam.id, +v)} />
            </Cell>
            <Cell label={columns[2]}>
              <details open={choosing === exam.id} onToggle={e => {
                if (e.currentTarget.open) setChoosing(exam.id)
                else if (choosing === exam.id) setChoosing(undefined)
              }}>
                <summary>{exam.sectionIds.map(id => names.get(id)).join(', ')}</summary>
                {choosing === exam.id && <Lessons {...{ input, plan, onChange, exam }} />}
              </details>
            </Cell>
            <Cell label={columns[3]}>
              <span>{exam.students}</span>
              {!input.enrollments.length && exam.groupIds.length > 1 && <span className="sum"> = {exam.groupIds.map(id => `${groups.get(id)!.name} (${groups.get(id)!.size})`).join(' + ')}</span>}
              {!exam.students && <span className="warning"> {t('Bu derse giren grup yok.', 'No group attends this lesson.')}</span>}
            </Cell>
          </>
        )}
      </Rows>
    </>
  )
}

/** Chooses who takes the exam. A lesson that joins leaves the exam it was in. */
function Lessons({ input, plan, onChange, exam }: Pick<Props, 'input' | 'plan' | 'onChange'> & { exam: Sitting }) {
  const [filter, setFilter] = useState('')
  const wanted = lower(filter)
  const shown = input.sections.filter(s => exam.sectionIds.includes(s.id) || lower(s.name).includes(wanted))
  return (
    <div className="lessons">
      {input.sections.length > 10 && <input type="search" placeholder={t('Ders ara', 'Find a lesson')} aria-label={t('Ders ara', 'Find a lesson')} value={filter} onChange={e => setFilter(e.target.value)} />}
      {shown.map(s => (
        <label key={s.id} className="check">
          <input type="checkbox" checked={exam.sectionIds.includes(s.id)} disabled={exam.sectionIds.length === 1 && exam.sectionIds[0] === s.id}
            onChange={e => onChange(withSection(plan, exam.id, s.id, e.target.checked))} />
          {s.name}
        </label>
      ))}
    </div>
  )
}

function Calendar({ input, plan, report, locked, onChange }: Props & { report: ExamReport }) {
  const phone = usePhone()
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState<string>()
  const [draggedId, setDraggedId] = useState<string>()
  const { sittings, groups } = useMemo(() => examProblem(input, plan), [input, plan])
  const byId = new Map(sittings.map(s => [s.id, s]))
  const rooms = new Map(input.rooms.map(r => [r.id, r]))
  const clock = timing(plan)
  const troubled = new Set(report.violations.flatMap(v => v.examIds))

  const duties = plan.invigilation?.perRoom ? plan.duties ?? [] : []
  const teacherNames = new Map(input.teachers.map(x => [x.id, x.name]))

  // Whose exams to show: "g" for a group, "t" for a teacher, "r" for a room, "i" for an invigilator, then the id.
  const teachersOf = (s: Sitting) => new Set(input.sections.filter(x => s.sectionIds.includes(x.id)).map(x => x.teacherId))
  const belongs = (who: string, p: ExamPlace) => {
    const [kind, id] = [who[0], who.slice(1)]
    if (who === 'all') return true
    if (kind === 'r') return p.roomIds.includes(id)
    if (kind === 'i') return duties.some(d => d.teacherId === id && d.examId === p.examId)
    return kind === 'g' ? byId.get(p.examId)!.groupIds.includes(id) : teachersOf(byId.get(p.examId)!).has(id)
  }
  const owners: [label: string, all: string, list: [string, string][]][] = [
    [t('Gruplar', 'Groups'), t('Bütün gruplar', 'All groups'), groups.map(g => [`g${g.id}`, g.name])],
    [t('Öğretmenler', 'Teachers'), t('Bütün öğretmenler', 'All teachers'), input.teachers.map(x => [`t${x.id}`, x.name])],
    [t('Salonlar', 'Rooms'), t('Bütün salonlar', 'All rooms'), input.rooms.map(r => [`r${r.id}`, r.name])],
  ]
  if (duties.length) owners.push([t('Gözetmenler', 'Invigilators'), t('Bütün gözetmenler', 'All invigilators'), input.teachers.map(x => [`i${x.id}`, x.name])])
  const everything: [string, string] = ['all', t('Bütün sınavlar', 'All exams')]
  const who = [everything, ...owners.flatMap(o => o[2])].some(([id]) => id === filter) ? filter : 'all'
  const [, all, family] = owners.find(o => o[2].some(([id]) => id === who)) ?? owners[0]
  const printable = family.filter(([id]) => plan.places.some(p => belongs(id, p)))
  const visible = plan.places.filter(p => belongs(who, p))
  /** The rooms that matter to whoever it is; the names of invigilators are not for students. */
  const roomNames = (p: ExamPlace, whose = who, staff = false) => {
    const [kind, id] = [whose[0], whose.slice(1)]
    const theirs = kind === 'i' ? duties.filter(d => d.teacherId === id && d.examId === p.examId).map(d => d.roomId) : kind === 'r' ? [id] : p.roomIds
    return theirs.map(roomId => {
      const watching = staff && (whose === 'all' || kind === 'r') ? duties.filter(d => d.examId === p.examId && d.roomId === roomId).map(d => teacherNames.get(d.teacherId)) : []
      return `${rooms.get(roomId)!.name}${watching.length ? ` (${watching.join(', ')})` : ''}`
    }).join(', ') || t('Salon yok', 'No room')
  }

  const students = groups.reduce((sum, g) => sum + g.size, 0)
  const perStudent = (n: number) => {
    const average = n / Math.max(1, students)
    const text = (x: number) => x.toLocaleString(t('tr', 'en-GB'), { maximumFractionDigits: 1 })
    return n && average < 0.05 ? `< ${text(0.1)}` : text(average)
  }
  const selected = plan.places.find(p => p.examId === selectedId)
  const missing = sittings.filter(s => !plan.places.some(p => p.examId === s.id))
  const troubleAt = useMemo(() => {
    const id = draggedId ?? selectedId
    return id && byId.has(id) ? troubles(input, plan, id) : undefined
  }, [input, plan, draggedId, selectedId])
  const move = (examId: string, date: string, session: number) => onChange(withPlace(input, plan, { examId, date, session, pinned: true }))

  return (
    <div className="timetable">
      <section aria-label={t('Sınav takvimi', 'Exam calendar')}>
        <div className="chooser">
          <select aria-label={t('Kimin sınavları', 'Whose exams')} value={who} onChange={e => setFilter(e.target.value)}>
            <option value="all">{everything[1]}</option>
            {owners.map(([label, , list]) => (
              <optgroup key={label} label={label}>{list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>
            ))}
          </select>
          <PrintButton valid={report.valid} owner={who} owners={who === 'all' ? [everything, ...printable] : printable}
            all={who === 'all' ? t('Hepsi ve her grup ayrı', 'All, and each group separately') : all}
            page={(id, name) => <Agenda key={id} {...{ input, plan, name }} roomNames={p => roomNames(p, id, true)} places={plan.places.filter(p => belongs(id, p))} sittings={byId} />} />
          <CalendarButton weekly={false} valid={report.valid} plan={input.name} owner={who} owners={who === 'all' ? [everything, ...printable] : printable}
            all={who === 'all' ? t('Hepsi ve her grup ayrı', 'All, and each group separately') : all}
            events={id => examEvents(plan, plan.places.filter(p => belongs(id, p)), id[0] === 'i' ? 'duty' : 'exam', p => ({
              title: `${id[0] === 'i' ? t('Gözetmenlik', 'Invigilation') : t('Sınav', 'Exam')}: ${byId.get(p.examId)!.name}`, place: roomNames(p, id), notes: '',
            }))} />
        </div>
        <div className="scroll">
          <table className={`calendar ${draggedId ? 'dragging' : ''}`}>
            <thead><tr><th />{plan.sessions.map((s, i) => <th key={i}>{time(s.start)}–{time(s.end)}</th>)}</tr></thead>
            <tbody>
              {plan.dates.filter(d => !phone || visible.some(p => p.date === d)).map(date => (
                <tr key={date}>
                  <th scope="row">{dateText(date, phone ? 'long' : 'short')}</th>
                  {plan.sessions.map((s, session) => {
                    const here = visible.filter(p => p.date === date && p.session === session)
                    const mark = draggedId && troubleAt ? (troubleAt.has(`${date} ${session}`) ? 'bad' : 'good') : ''
                    return (
                      <td key={session} data-slot={`${date} ${session}`} className={`${mark} ${here.length ? '' : 'free'}`}
                        onDragOver={e => draggedId && e.preventDefault()}
                        onDrop={e => {
                          e.preventDefault()
                          const old = plan.places.find(p => p.examId === draggedId)
                          if (draggedId && (old?.date !== date || old.session !== session)) move(draggedId, date, session)
                          setDraggedId(undefined)
                        }}>
                        {phone && here.length > 0 && <span className="when">{time(s.start)}–{time(s.end)}</span>}
                        {here.map(p => (
                          <button key={p.examId} data-exam={p.examId} draggable={!locked && !phone}
                            className={`lesson ${troubled.has(p.examId) ? 'bad' : ''} ${p.examId === selectedId ? 'selected' : ''}`}
                            style={{ '--hue': hue(p.examId) } as CSSProperties}
                            onClick={() => setSelectedId(p.examId)}
                            onDragStart={e => {
                              e.dataTransfer.setData('text/plain', p.examId)
                              e.dataTransfer.effectAllowed = 'move'
                              // Chrome cancels the drag if the page changes under it right away.
                              setTimeout(() => setDraggedId(p.examId))
                            }}
                            onDragEnd={() => setDraggedId(undefined)}>
                            <strong>{byId.get(p.examId)!.name}</strong>
                            {byId.get(p.examId)!.minutes && <span>{clock.text(p).start}–{clock.text(p).end}</span>}
                            <span title={roomNames(p)}>{roomNames(p)}</span>
                            {p.pinned && <i role="img" aria-label={t('Sabit', 'Pinned')} title={t('Sabit: yeniden çözünce yerinde kalır', 'Pinned: stays in place when solving again')}>📌</i>}
                          </button>
                        ))}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <aside>
        {selected && (
          <Details {...{ input, plan, locked, onChange, move }} place={selected} exam={byId.get(selected.examId)!} troubleAt={troubleAt!}
            onClose={() => setSelectedId(undefined)} />
        )}
        <section className="quality" aria-label={t('Sınav programının durumu', 'State of the exam timetable')}>
          <h2 className={report.valid ? 'ok' : 'warning'}>
            {report.valid ? t('Bütün zorunlu kurallara uyuyor', 'Follows all mandatory rules')
              : report.missing ? t(`${report.missing} sınavın yeri henüz belli değil`, `${count(report.missing, 'exam')} without a place yet`)
              : t('Zorunlu kural ihlali var', 'Mandatory rules are broken')}
          </h2>
          {missing.length > 0 && <p className="hint">{missing.slice(0, 8).map(s => s.name).join(', ')}{missing.length > 8 && '…'}. {t('“Az değiştirerek iyileştir” bunlara yer bulur.', '“Improve with few changes” finds them a place.')}</p>}
          <ul className="violations">
            {report.violations.slice(0, 20).map((v, i) => (
              <li key={i}><button onClick={() => { setFilter('all'); setSelectedId(v.examIds[0]) }}><strong>{EXAM_RULES[v.rule]}</strong>{v.detail}</button></li>
            ))}
            {report.violations.length > 20 && <li>{t(`ve ${report.violations.length - 20} ihlal daha`, `and ${report.violations.length - 20} more`)}</li>}
          </ul>
          <table>
            <tbody>
              <tr><th scope="row">{t('Birden çok sınavlı gün', 'Days with several exams')}</th><td>{perStudent(report.sameDay)}</td></tr>
              <tr><th scope="row">{t('Arka arkaya iki sınav', 'Exams right after one another')}</th><td>{perStudent(report.backToBack)}</td></tr>
            </tbody>
          </table>
          <p className="hint">{t('Öğrenci başına ortalama; küçük olan daha iyidir.', 'Average per student; fewer is better.')}</p>
          {!selected && <p className="hint">{phone ? t('Taşımak için sınava dokun.', 'Tap an exam to move it.') : t('Taşımak için bir sınavı sürükle ya da üzerine tıkla.', 'Drag an exam to move it, or click it.')} {t('Taşınan sınav sabitlenir.', 'A moved exam is pinned.')}</p>}
        </section>
        {duties.length > 0 && <Shares {...{ input, plan, locked, onChange }} duties={duties} onShow={id => setFilter(`i${id}`)} />}
      </aside>
    </div>
  )
}

/** How many duties everybody has. */
function Shares({ input, plan, duties, locked, onChange, onShow }: Props & { duties: Duty[]; onShow: (teacherId: string) => void }) {
  const shares = input.teachers.filter(x => !plan.invigilation!.closedTeacherIds.includes(x.id) || duties.some(d => d.teacherId === x.id))
    .map(x => ({ ...x, duties: duties.filter(d => d.teacherId === x.id).length })).sort((a, b) => b.duties - a.duties)
  return (
    <section className="quality" aria-label={t('Gözetmenlik görevleri', 'Invigilator duties')}>
      <h2>{t('Gözetmenlik görevleri', 'Invigilator duties')}</h2>
      <div className="shares">
        <table>
          <tbody>{shares.map(x => <tr key={x.id}><th scope="row"><button className="link" onClick={() => onShow(x.id)}>{x.name}</button></th><td>{x.duties}</td></tr>)}</tbody>
        </table>
      </div>
      <button disabled={locked} title={t('Elle seçtiklerin dışında bütün görevleri yeniden ve eşit dağıtır.', 'Hands out all duties anew and evenly, except those you chose by hand.')}
        onClick={() => onChange(plan, true)}>{t('Görevleri baştan dağıt', 'Hand out duties afresh')}</button>
    </section>
  )
}

/** Sessions in which the exam would break a rule, if it got the best rooms that are free then. */
function troubles(input: PlanInput, plan: ExamPlan, examId: string): Set<string> {
  const found = new Set<string>()
  const { sittings } = examProblem(input, plan)
  const own = new Set(sittings.find(s => s.id === examId)!.groupIds)
  // Exams of other students matter only for the rooms, so the check can leave most of the plan out.
  const related = new Set(sittings.filter(s => s.groupIds.some(g => own.has(g))).map(s => s.id))
  for (const date of plan.dates) {
    const near = plan.places.filter(p => p.date === date || p.examId === examId)
    plan.sessions.forEach((_, session) => {
      const tried = withPlace(input, { ...plan, invigilation: undefined, places: near }, { examId, date, session, pinned: true })
      const places = tried.places.filter(p => related.has(p.examId))
      if (checkExams(input, { ...tried, places }).violations.some(v => v.examIds.includes(examId))) found.add(`${date} ${session}`)
    })
  }
  return found
}

function Details({ input, plan, place, exam, locked, troubleAt, onChange, move, onClose }: Props & {
  place: ExamPlace
  exam: Sitting
  troubleAt: Set<string>
  move: (examId: string, date: string, session: number) => void
  onClose: () => void
}) {
  const clock = timing(plan)
  const taken = new Set(plan.places.filter(p => p !== place && clock.overlap(p, place)).flatMap(p => p.roomIds))
  const seats = place.roomIds.reduce((sum, id) => sum + seatsIn(plan, input.rooms.find(r => r.id === id)!.capacity), 0)
  const rooms = input.rooms.filter(r => !plan.closedRoomIds.includes(r.id) || place.roomIds.includes(r.id))
  const perRoom = plan.invigilation?.perRoom ?? 0
  const duties = plan.duties ?? []
  const now = new Set(plan.places.filter(p => clock.overlap(p, place)).map(p => p.examId))
  const onDuty = new Set(duties.filter(d => now.has(d.examId)).map(d => d.teacherId))
  const staff = new Set(staffDuring(input, plan, place.date, clock.span(place).start, clock.span(place).end))
  const names: ReactNode = exam.sectionIds.map(id => input.sections.find(s => s.id === id)!.name).join(', ')
  return (
    <section className="details" aria-label={t('Seçili sınav', 'Selected exam')}>
      <div className="title">
        <h2>{exam.name}</h2>
        <button className="quiet" onClick={onClose}>{t('Kapat', 'Close')}</button>
      </div>
      <p>{names}{exam.minutes && <><br />{clock.text(place).start}–{clock.text(place).end} ({t(`${exam.minutes} dakika`, count(exam.minutes, 'minute'))})</>}</p>
      <label>
        {t('Zaman', 'Time')}
        <select disabled={locked} value={`${place.date} ${place.session}`} onChange={e => {
          const [date, session] = e.target.value.split(' ')
          move(exam.id, date, +session)
        }}>
          {plan.dates.map(date => (
            <optgroup key={date} label={dateText(date)}>
              {plan.sessions.map((s, i) => (
                <option key={i} value={`${date} ${i}`}>
                  {dateText(date, 'short')} {time(s.start)}{troubleAt.has(`${date} ${i}`) ? t(' (uygun değil)', ' (not possible)') : ''}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <fieldset disabled={locked}>
        <legend>{t('Salonlar', 'Rooms')}: <span className={seats < exam.students ? 'warning' : ''}>{t(`${exam.students} öğrenci, ${seats} yer`, `${count(exam.students, 'student')}, ${count(seats, 'seat')}`)}</span></legend>
        <div className="room-list">
          {rooms.map(r => (
            <label key={r.id} className="check">
              <input type="checkbox" checked={place.roomIds.includes(r.id)} disabled={taken.has(r.id) && !place.roomIds.includes(r.id)}
                onChange={e => onChange(withPlace(input, plan, {
                  ...place, pinned: true, roomIds: e.target.checked ? [...place.roomIds, r.id] : place.roomIds.filter(id => id !== r.id),
                }))} />
              {r.name} ({seatsIn(plan, r.capacity)}){taken.has(r.id) && t(' dolu', ' taken')}
            </label>
          ))}
        </div>
      </fieldset>
      {perRoom > 0 && place.roomIds.length > 0 && (
        <div className="invigilators">
          <h3>{t('Gözetmenler', 'Invigilators')}</h3>
          {place.roomIds.flatMap(roomId => {
            const room = input.rooms.find(r => r.id === roomId)!.name
            const here = duties.filter(d => d.examId === exam.id && d.roomId === roomId)
            return Array.from({ length: perRoom }, (_, i) => (
              <label key={`${roomId} ${i}`}>
                {room}
                <select disabled={locked} value={here[i]?.teacherId ?? ''} onChange={e => onChange({
                  ...plan, duties: [...duties.filter(d => d !== here[i]), { examId: exam.id, roomId, teacherId: e.target.value, pinned: true }],
                })}>
                  <option value="" disabled>{t('Kimse yok', 'Nobody')}</option>
                  {input.teachers.map(x => (
                    <option key={x.id} value={x.id} disabled={onDuty.has(x.id) && here[i]?.teacherId !== x.id}>
                      {x.name}{onDuty.has(x.id) && here[i]?.teacherId !== x.id ? t(' (görevli)', ' (on duty)') : staff.has(x.id) ? '' : t(' (gelemiyor)', ' (unavailable)')}
                    </option>
                  ))}
                </select>
              </label>
            ))
          })}
        </div>
      )}
      <label className="check">
        <input type="checkbox" disabled={locked} checked={place.pinned} onChange={e => onChange(withPlace(input, plan, { ...place, pinned: e.target.checked }))} />
        {t('Sabit: yeniden çözünce yerinde kalsın', 'Pinned: keep in place when solving again')}
      </label>
    </section>
  )
}

/** A printed list, day by day. */
function Agenda({ input, plan, name, places, sittings, roomNames }: {
  input: PlanInput
  plan: ExamPlan
  name: string
  places: ExamPlace[]
  sittings: Map<string, Sitting>
  roomNames: (p: ExamPlace) => string
}) {
  const sorted = [...places].sort((a, b) => a.date.localeCompare(b.date) || a.session - b.session)
  return (
    <section className="sheet agenda">
      <header><h1>{name}</h1><p>{input.name} · {t('Sınav programı', 'Exam timetable')}</p></header>
      <table>
        <thead><tr><th>{t('Tarih', 'Date')}</th><th>{t('Saat', 'Time')}</th><th>{t('Sınav', 'Exam')}</th><th>{t('Salonlar', 'Rooms')}</th><th>{t('Öğrenci', 'Students')}</th></tr></thead>
        <tbody>
          {sorted.map(p => {
            const { start, end } = timing(plan).text(p)
            return (
              <tr key={p.examId}>
                <td>{dateText(p.date)}</td><td>{start}–{end}</td><td><strong>{sittings.get(p.examId)!.name}</strong></td>
                <td>{roomNames(p)}</td><td>{sittings.get(p.examId)!.students}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
