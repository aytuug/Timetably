import { useId, useState, type ReactNode } from 'react'
import { DEFAULT_WEIGHTS, weightOf } from './solver/evaluate'
import type { Day, Grid, PlanInput, RoomType, Section, Slot, Teacher, Weight } from './types'
import { download } from './files'
import { ImportButton, readExcel } from './ImportButton'
import { ADJUSTABLE_RULES, ALL_DAYS, DAYS, ROOM_TYPES, RULES, SHORT_DAYS } from './labels'
import { Sentences } from './Sentences'
import { usePhone } from './media'
import { count, language, lower, t } from './language'
import { mergeImported, newId, parseMeetings, time } from './logic'

type Props = { input: PlanInput; onChange: (input: PlanInput) => void }

const TABS = { general: t('Genel', 'General'), teachers: t('Öğretmenler', 'Teachers'), rooms: t('Mekânlar', 'Rooms'), groups: t('Gruplar', 'Groups'), sections: t('Dersler', 'Lessons'), rules: t('Kurallar', 'Rules'), sentences: t('Cümleyle yaz', 'In sentences') }

/** Stands for the row that was just added, whatever its id. */
const NEWEST = 'newest'
type Tab = keyof typeof TABS
/** Sentences are understood in Turkish only. */
const SHOWN_TABS = Object.entries(TABS).filter(([key]) => key !== 'sentences' || language === 'tr')
const STEPS: Tab[] = ['general', 'teachers', 'rooms', 'groups', 'sections']

export function DataTab({ saved, input, onChange, disabled, guided, onBackup }: Props & {
  saved: PlanInput
  disabled: boolean
  /** Leads through the parts in order, for people who fill this in for the first time. */
  guided: boolean
  onBackup: () => void
}) {
  const [tab, setTab] = useState<Tab>('general')
  const [imports, setImports] = useState(0)
  const Editor = { general: General, teachers: Teachers, rooms: Rooms, groups: Groups, sections: Sections, rules: Rules, sentences: Sentences }[tab]
  const size = (key: string) => {
    const list = input[key as keyof PlanInput]
    return Array.isArray(list) && list.length ? ` (${list.length})` : ''
  }
  const phone = usePhone()
  const next = guided ? STEPS[STEPS.indexOf(tab) + 1] : undefined
  return (
    <div className="data">
      {phone ? (
        <select className="parts" aria-label={t('Veri türü', 'Kind of data')} value={tab} onChange={e => setTab(e.target.value as Tab)}>
          {SHOWN_TABS.map(([key, label]) => <option key={key} value={key}>{label}{size(key)}</option>)}
        </select>
      ) : <nav aria-label={t('Veri türü', 'Kind of data')}>
        {SHOWN_TABS.map(([key, label]) => (
          <button key={key} aria-current={key === tab} onClick={() => setTab(key as Tab)}>{label}{size(key)}</button>
        ))}
      </nav>}
      <Files phone={phone}>
        <button onClick={async () => download(t(`${saved.name} - Veriler`, `${saved.name} - Data`), (await import('./excel/data')).dataWorkbook(saved))}>
          {t("Kayıtlı verileri Excel'e al", 'Export saved data to Excel')}
        </button>
        <ImportButton label={t("Excel'den yükle", 'Load from Excel')} accept=".xlsx" read={readExcel} disabled={disabled} onRead={read => {
          onChange(mergeImported(read, input))
          setImports(imports + 1)
        }} />
        <button onClick={onBackup} title={t('Program, sabit dersler ve kurallar dahil her şey. Ana sayfadaki “Yedekten aç” ile geri yüklenir.', 'Everything, with the timetable, pinned lessons and rules. “Open a backup” on the start page brings it back.')}>
          {t('Yedek indir', 'Download backup')}
        </button>
        {imports > 0 && <p className="hint" role="status">{t("Excel'deki veriler alındı. Gözden geçirip kaydet.", 'The data from Excel is in. Look it over and save.')}</p>}
      </Files>
      <fieldset disabled={disabled}>
        <Editor key={imports} input={input} onChange={onChange} />
      </fieldset>
      {next && STEPS.includes(tab) && (
        <button className="next" onClick={() => {
          setTab(next)
          scrollTo(0, 0)
        }}>{t(`Sonraki adım: ${TABS[next]}`, `Next step: ${TABS[next]}`)}</button>
      )}
    </div>
  )
}

function Files({ phone, children }: { phone: boolean; children: ReactNode }) {
  return phone
    ? <details className="files"><summary>{t('Excel ve yedek', 'Excel and backup')}</summary><div className="actions">{children}</div></details>
    : <div className="actions">{children}</div>
}

/** A field of a row: a table cell, or on small screens a labelled line. */
export const Cell = ({ label, children }: { label: string; children: ReactNode }) =>
  usePhone() ? <div className="field"><span aria-hidden="true">{label}</span>{children}</div> : <td>{children}</td>

/**
 * A table of editable rows with an add button above and a delete button on each row. Small screens show a list instead,
 * of which one row at a time opens for editing.
 */
export function Rows<T extends { id: string; name: string }>({ rows, columns, brief, children, onAdd, onRemove, add }: {
  rows: T[]
  columns: string[]
  /** What to say about a closed row. */
  brief: (row: T) => string
  children: (row: T) => ReactNode
  onAdd?: () => void
  onRemove: (row: T) => void
  add?: string
}) {
  const [filter, setFilter] = useState('')
  const wanted = lower(filter)
  const phone = usePhone()
  const [openId, setOpenId] = useState<string>()
  const shown = rows.filter(r => lower(r.name).includes(wanted))
  const isOpen = (row: T) => row.id === openId || (openId === NEWEST && row === rows[0])
  return (
    <>
      <div className="actions">
        {onAdd && <button className="primary" onClick={() => { setFilter(''); setOpenId(NEWEST); onAdd() }}>{add}</button>}
        {rows.length > 10 && (
          <input type="search" placeholder={t('Ada göre ara', 'Search by name')} aria-label={t('Ada göre ara', 'Search by name')} value={filter} onChange={e => setFilter(e.target.value)} />
        )}
      </div>
      {phone && (
        <ul className="cards">
          {shown.map(row => (
            <li key={row.id}>
              <button className="card" aria-expanded={isOpen(row)} onClick={() => setOpenId(isOpen(row) ? undefined : row.id)}>
                <strong>{row.name || t('Adsız', 'No name')}</strong>
                <span>{brief(row)}</span>
              </button>
              {isOpen(row) && (
                <div className="fields">
                  {children(row)}
                  <button className="quiet warning" onClick={() => onRemove(row)}>{t('Sil', 'Delete')}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!phone && rows.length > 0 && (
        <div className="scroll">
          <table className="rows">
            <thead><tr>{columns.map(c => <th key={c}>{c}</th>)}<th /></tr></thead>
            <tbody>
              {shown.map(row => (
                <tr key={row.id}>
                  {children(row)}
                  <td><button className="quiet" aria-label={t(`${row.name || 'Adsız satır'}: sil`, `Delete ${row.name || 'row without a name'}`)} onClick={() => onRemove(row)}>{t('Sil', 'Delete')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

const change = <T extends { id: string }>(list: T[], id: string, patch: Partial<T>) =>
  list.map(x => (x.id === id ? { ...x, ...patch } : x))

function Name({ row, onChange }: { row: { name: string }; onChange: (name: string) => void }) {
  return (
    <Cell label={t('Ad', 'Name')}>
      <input className="wide" aria-label={t('Ad', 'Name')} value={row.name} maxLength={200} autoFocus={!row.name}
        aria-invalid={!row.name.trim()} onChange={e => onChange(e.target.value)} />
    </Cell>
  )
}

function Count({ value, label, onChange }: { value: number; label: string; onChange: (value: number) => void }) {
  return (
    <Cell label={label}>
      <input type="number" min={1} inputMode="numeric" aria-label={label} value={value || ''} aria-invalid={!(value >= 1)}
        onChange={e => onChange(Math.trunc(+e.target.value))} />
    </Cell>
  )
}

/** A number that may be left out. */
function Optional({ value, label, min = 1, max, placeholder = t('Sınır yok', 'No limit'), onChange }: {
  value?: number | null
  label: string
  min?: number
  max: number
  placeholder?: string
  onChange: (value: number | null) => void
}) {
  return (
    <input type="number" min={min} max={max} inputMode="numeric" aria-label={label} placeholder={placeholder} value={value ?? ''}
      onChange={e => onChange(e.target.value === '' ? null : Math.min(max, Math.max(min, Math.trunc(+e.target.value))))} />
  )
}

/** A week in which the forbidden periods can be marked; a day's name marks the whole day. */
function Availability({ title, grid, slots, words, onChange }: {
  title: string
  grid: Grid
  slots: Slot[]
  words: [free: string, forbidden: string]
  onChange: (slots: Slot[]) => void
}) {
  const phone = usePhone()
  const id = useId()
  const [open, setOpen] = useState(false)
  const has = (day: Day, period: number) => slots.some(s => s.day === day && s.period === period)
  const without = (day: Day) => slots.filter(s => s.day !== day)
  const week = () => (
    <table className="availability">
      <thead><tr><th />{grid.periods.map((p, i) => <th key={i}>{time(p.start)}</th>)}</tr></thead>
      <tbody>
        {grid.days.map(day => {
          const all = grid.periods.every((_, period) => has(day, period))
          return (
            <tr key={day}>
              <th scope="row">
                <button className="day-name" title={t('Bütün günü işaretle', 'Mark the whole day')} aria-label={t(`${DAYS[day]}: bütün gün`, `${DAYS[day]}: whole day`)} aria-pressed={all}
                  onClick={() => onChange(all ? without(day) : [...without(day), ...grid.periods.map((_, period) => ({ day, period }))])}>
                  {phone ? SHORT_DAYS[day] : DAYS[day]}
                </button>
              </th>
              {grid.periods.map((p, period) => {
                const marked = has(day, period)
                return (
                  <td key={period}>
                    <button aria-pressed={marked} aria-label={`${DAYS[day]} ${time(p.start)}: ${marked ? words[1] : t('uygun', 'possible')}`}
                      onClick={() => onChange(marked
                        ? slots.filter(s => s.day !== day || s.period !== period)
                        : [...slots, { day, period }])}>{marked ? '✕' : ''}</button>
                  </td>
                )
              })}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
  if (phone) return week()
  return (
    <>
      <button popoverTarget={id}>{slots.length ? t(`${slots.length} saat ${words[1]}`, `${count(slots.length, 'hour')} ${words[1]}`) : words[0]}</button>
      <div id={id} popover="auto" className="slots" onToggle={e => setOpen(e.newState === 'open')}>
        {open && (
          <>
            <h2>{title}</h2>
            <p className="hint">{t('Uygun olmayan saatleri işaretle. Günün adına basınca bütün gün işaretlenir.', 'Mark the hours that are not possible. The name of a day marks the whole day.')}</p>
            {week()}
            <button className="primary" popoverTarget={id} popoverTargetAction="hide">{t('Tamam', 'Done')}</button>
          </>
        )}
      </div>
    </>
  )
}

function General({ input, onChange }: Props) {
  const { grid } = input
  const setGrid = (patch: Partial<Grid>) => onChange({ ...input, grid: { ...grid, ...patch } })
  const setPeriod = (i: number, patch: object) =>
    setGrid({ periods: grid.periods.map((p, j) => (i === j ? { ...p, ...patch } : p)) })
  return (
    <>
      <label className="field">
        {t('Planın adı', 'Name of the plan')}
        <input className="wide" value={input.name} maxLength={200} onChange={e => onChange({ ...input, name: e.target.value })} />
      </label>
      <h2>{t('Ders günleri', 'School days')}</h2>
      <div className="checks">
        {ALL_DAYS.map(day => (
          <label key={day} className="check">
            <input type="checkbox" checked={grid.days.includes(day)}
              onChange={e => setGrid({ days: ALL_DAYS.filter(d => (d === day ? e.target.checked : grid.days.includes(d))) })} />
            {DAYS[day]}
          </label>
        ))}
      </div>
      <h2>{t('Ders saatleri', 'Periods')}</h2>
      <p className="hint">{t('Öğle arası gibi uzun aralar işaretlenirse iki saatlik dersler arayla bölünmez.', 'Mark long breaks such as lunch, so that no double lesson is split by one.')}</p>
      <table className="rows times">
        <thead><tr><th /><th>{t('Başlangıç', 'Start')}</th><th>{t('Bitiş', 'End')}</th><th>{t('Sonrasında uzun ara', 'Long break after')}</th><th /></tr></thead>
        <tbody>
          {grid.periods.map((period, i) => (
            <tr key={i}>
              <td>{i + 1}.</td>
              <td><input type="time" aria-label={t('Başlangıç', 'Start')} value={time(period.start)} onChange={e => setPeriod(i, { start: e.target.value })} /></td>
              <td><input type="time" aria-label={t('Bitiş', 'End')} value={time(period.end)} onChange={e => setPeriod(i, { end: e.target.value })} /></td>
              <td>
                {i < grid.periods.length - 1 && (
                  <label className="check">
                    <input type="checkbox" checked={grid.breakAfter.includes(i)}
                      onChange={e => setGrid({ breakAfter: e.target.checked ? [...grid.breakAfter, i] : grid.breakAfter.filter(b => b !== i) })} />
                    <span>{t('Sonrasında uzun ara', 'Long break after')}</span>
                  </label>
                )}
              </td>
              <td>
                {i === grid.periods.length - 1 && (
                  <button className="quiet" onClick={() => setGrid({ periods: grid.periods.slice(0, -1) })}>{t('Sil', 'Delete')}</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {grid.periods.length < 24 && (
        <button onClick={() => {
          const hour = Math.min(+(grid.periods.at(-1)?.end ?? '08:50').slice(0, 2) + 1, 23).toString().padStart(2, '0')
          setGrid({ periods: [...grid.periods, { start: `${hour}:00`, end: `${hour}:50` }] })
        }}>{t('Ders saati ekle', 'Add period')}</button>
      )}
      <h2>{t('Günlük sınırlar', 'Daily limits')}</h2>
      <p className="hint">{t('İstersen boş bırak. Bir öğretmenin sınırı farklıysa Öğretmenler bölümünde ayrıca yazabilirsin.', 'You can leave these empty. A teacher with a different limit can have their own under Teachers.')}</p>
      <div className="limits">
        <label className="field">
          {t('Öğretmen günde en çok kaç saat', 'Most hours a day for a teacher')}
          <Optional label={t('Öğretmen günde en çok kaç saat', 'Most hours a day for a teacher')} max={24} value={input.limits?.teacherHours}
            onChange={teacherHours => onChange({ ...input, limits: { ...input.limits, teacherHours } })} />
        </label>
        <label className="field">
          {t('Öğrenci günde en çok kaç saat', 'Most hours a day for students')}
          <Optional label={t('Öğrenci günde en çok kaç saat', 'Most hours a day for students')} max={24} value={input.limits?.groupHours}
            onChange={groupHours => onChange({ ...input, limits: { ...input.limits, groupHours } })} />
        </label>
      </div>
    </>
  )
}

const briefly = (teacher: Teacher) => [
  teacher.unavailable.length ? t(`${teacher.unavailable.length} saat gelemiyor`, `${count(teacher.unavailable.length, 'hour')} unavailable`) : t('Her saat müsait', 'Always available'),
  teacher.maxHours && t(`günde en çok ${teacher.maxHours} saat`, `at most ${count(teacher.maxHours, 'hour')} a day`),
  teacher.freeDays && t(`${teacher.freeDays} boş gün`, `${count(teacher.freeDays, 'free day')}`),
].filter(Boolean).join(' · ')

function Teachers({ input, onChange }: Props) {
  const { grid, teachers } = input
  const set = (id: string, patch: Partial<Teacher>) => onChange({ ...input, teachers: change(teachers, id, patch) })
  return (
    <Rows rows={teachers} columns={[t('Ad', 'Name'), t('Gelemediği saatler', 'Unavailable hours'), t('Günde en çok saat', 'Most hours a day'), t('Haftada boş gün', 'Free days a week')]} add={t('Öğretmen ekle', 'Add teacher')} brief={briefly}
      onAdd={() => onChange({ ...input, teachers: [{ id: newId(), name: '', unavailable: [] }, ...teachers] })}
      onRemove={row => onChange({ ...input, teachers: teachers.filter(t => t !== row) })}>
      {teacher => (
        <>
          <Name row={teacher} onChange={name => set(teacher.id, { name })} />
          <Cell label={t('Gelemediği saatler', 'Unavailable hours')}>
            <Availability title={t(`${teacher.name || 'Öğretmen'}: gelemediği saatler`, `${teacher.name || 'Teacher'}: unavailable hours`)} grid={grid} slots={teacher.unavailable} words={[t('Her saat müsait', 'Always available'), t('gelemiyor', 'unavailable')]}
              onChange={unavailable => set(teacher.id, { unavailable })} />
          </Cell>
          <Cell label={t('Günde en çok saat', 'Most hours a day')}>
            <Optional label={t('Günde en çok saat', 'Most hours a day')} max={24} value={teacher.maxHours}
              placeholder={input.limits?.teacherHours ? t(`Genel: ${input.limits.teacherHours}`, `General: ${input.limits.teacherHours}`) : undefined}
              onChange={maxHours => set(teacher.id, { maxHours })} />
          </Cell>
          <Cell label={t('Haftada boş gün', 'Free days a week')}>
            <Optional label={t('Haftada boş gün', 'Free days a week')} min={0} max={7} placeholder={t('Yok', 'None')} value={teacher.freeDays} onChange={freeDays => set(teacher.id, { freeDays })} />
          </Cell>
        </>
      )}
    </Rows>
  )
}

function RoomTypeSelect({ value, onChange }: { value: RoomType; onChange: (type: RoomType) => void }) {
  return (
    <select aria-label={t('Mekân türü', 'Room type')} value={value} onChange={e => onChange(e.target.value as RoomType)}>
      {Object.entries(ROOM_TYPES).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
    </select>
  )
}

function Rooms({ input, onChange }: Props) {
  const { rooms } = input
  const set = (id: string, patch: object) => onChange({ ...input, rooms: change(rooms, id, patch) })
  return (
    <Rows rows={rooms} columns={[t('Ad', 'Name'), t('Tür', 'Type'), t('Kapasite', 'Capacity')]} add={t('Mekân ekle', 'Add room')}
      brief={r => t(`${ROOM_TYPES[r.type]} · ${r.capacity} kişilik`, `${ROOM_TYPES[r.type]} · seats ${r.capacity}`)}
      onAdd={() => onChange({ ...input, rooms: [{ id: newId(), name: '', capacity: 30, type: 'CLASSROOM' }, ...rooms] })}
      onRemove={row => onChange({ ...input, rooms: rooms.filter(r => r !== row) })}>
      {room => (
        <>
          <Name row={room} onChange={name => set(room.id, { name })} />
          <Cell label={t('Tür', 'Type')}><RoomTypeSelect value={room.type} onChange={type => set(room.id, { type })} /></Cell>
          <Count label={t('Kapasite', 'Capacity')} value={room.capacity} onChange={capacity => set(room.id, { capacity })} />
        </>
      )}
    </Rows>
  )
}

function Groups({ input, onChange }: Props) {
  const { groups } = input
  if (input.enrollments.length) {
    return (
      <p>
        {t(`Bu planda gruplar ${new Set(input.enrollments.map(e => e.studentId)).size} öğrencinin ders kayıtlarından kendiliğinden oluşturuluyor.`, `In this plan the groups follow from the enrollments of ${new Set(input.enrollments.map(e => e.studentId)).size} students.`)}
      </p>
    )
  }
  const set = (id: string, patch: object) => onChange({ ...input, groups: change(groups, id, patch) })
  return (
    <>
      <p className="hint">
        {t('Grup, bütün derslere birlikte giren öğrencilerdir: okulda bir sınıf, üniversitede aynı dersleri alanlar. Sınıf bazı derslerde bölünüyorsa her yarıyı ayrı grup olarak ekle.', 'A group is students who attend all lessons together: a class at school, or those taking the same courses at university. If a class is split for some lessons, add each half as a group of its own.')}
      </p>
      <Rows rows={groups} columns={[t('Ad', 'Name'), t('Öğrenci sayısı', 'Students')]} add={t('Grup ekle', 'Add group')} brief={g => t(`${g.size} öğrenci`, `${count(g.size, 'student')}`)}
        onAdd={() => onChange({ ...input, groups: [{ id: newId(), name: '', size: 30 }, ...groups] })}
        onRemove={row => onChange({
          ...input,
          groups: groups.filter(g => g !== row),
          sections: input.sections.map(s => ({ ...s, groupIds: s.groupIds.filter(id => id !== row.id) })),
        })}>
        {group => (
          <>
            <Name row={group} onChange={name => set(group.id, { name })} />
            <Count label={t('Öğrenci sayısı', 'Students')} value={group.size} onChange={size => set(group.id, { size })} />
          </>
        )}
      </Rows>
    </>
  )
}

function Meetings({ section, onChange }: { section: Section; onChange: (meetings: number[]) => void }) {
  const [text, setText] = useState(section.meetings.join('+'))
  return (
    <input size={8} aria-label={t('Haftalık saatler', 'Weekly hours')} placeholder="2+2+1" value={text} aria-invalid={!section.meetings.length}
      onChange={e => {
        setText(e.target.value)
        onChange(parseMeetings(e.target.value))
      }} />
  )
}

function Sections({ input, onChange }: Props) {
  const { sections, teachers, rooms, groups } = input
  const set = (id: string, patch: Partial<Section>) => onChange({ ...input, sections: change(sections, id, patch) })
  const columns = [t('Ad', 'Name'), t('Öğretmen', 'Teacher'), t('Haftalık saatler', 'Weekly hours'), t('Mekân türü', 'Room type'), t('Tercih edilen mekân', 'Preferred room')]
  if (!input.enrollments.length) columns.push(t('Gruplar', 'Groups'))
  columns.push(t('Olamayacağı saatler', 'Hours not possible'))
  return (
    <>
      <p className="hint">{t('Haftalık saatler: 2+2+1 yazarsan ders haftada iki kez ikişer, bir kez bir saat yapılır.', 'Weekly hours: 2+2+1 means that the lesson takes place twice for two hours and once for one hour a week.')}</p>
      <Rows rows={sections} columns={columns} add={t('Ders ekle', 'Add lesson')}
        brief={s => `${teachers.find(t => t.id === s.teacherId)?.name ?? t('Öğretmen seçilmedi', 'No teacher chosen')} · ${s.meetings.join('+') || '?'} ${t('saat', 'hours')}`}
        onAdd={() => onChange({
          ...input,
          sections: [{ id: newId(), name: '', teacherId: '', meetings: [2], roomType: 'CLASSROOM', preferredRoomId: null, groupIds: [] }, ...sections],
        })}
        onRemove={row => onChange({ ...input, sections: sections.filter(s => s !== row) })}>
        {section => (
          <>
            <Name row={section} onChange={name => set(section.id, { name })} />
            <Cell label={t('Öğretmen', 'Teacher')}>
              <select aria-label={t('Öğretmen', 'Teacher')} value={teachers.some(t => t.id === section.teacherId) ? section.teacherId : ''}
                aria-invalid={!teachers.some(t => t.id === section.teacherId)} onChange={e => set(section.id, { teacherId: e.target.value })}>
                <option value="" disabled>{t('Seç', 'Choose')}</option>
                {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Cell>
            <Cell label={t('Haftalık saatler', 'Weekly hours')}><Meetings section={section} onChange={meetings => set(section.id, { meetings })} /></Cell>
            <Cell label={t('Mekân türü', 'Room type')}><RoomTypeSelect value={section.roomType} onChange={roomType => set(section.id, { roomType })} /></Cell>
            <Cell label={t('Tercih edilen mekân', 'Preferred room')}>
              <select aria-label={t('Tercih edilen mekân', 'Preferred room')} value={section.preferredRoomId ?? ''}
                onChange={e => set(section.id, { preferredRoomId: e.target.value || null })}>
                <option value="">{t('Fark etmez', 'Any')}</option>
                {rooms.filter(r => r.type === section.roomType || r.id === section.preferredRoomId)
                  .map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Cell>
            {!input.enrollments.length && (
              <Cell label={t('Gruplar', 'Groups')}>
                <details>
                  <summary>{groups.filter(g => section.groupIds.includes(g.id)).map(g => g.name).join(', ') || t('Seç', 'Choose')}</summary>
                  {groups.map(g => (
                    <label key={g.id} className="check">
                      <input type="checkbox" checked={section.groupIds.includes(g.id)} onChange={e => set(section.id, {
                        groupIds: e.target.checked ? [...section.groupIds, g.id] : section.groupIds.filter(id => id !== g.id),
                      })} />
                      {g.name}
                    </label>
                  ))}
                </details>
              </Cell>
            )}
            <Cell label={t('Olamayacağı saatler', 'Hours not possible')}>
              <Availability title={t(`${section.name || 'Ders'}: olamayacağı saatler`, `${section.name || 'Lesson'}: hours not possible`)} grid={input.grid} slots={section.unavailable ?? []} words={[t('Her saat olabilir', 'Any hour'), t('olamaz', 'not possible')]}
                onChange={unavailable => set(section.id, { unavailable })} />
            </Cell>
          </>
        )}
      </Rows>
    </>
  )
}

function Rules({ input, onChange }: Props) {
  const set = (rule: string, weight: Weight) => onChange({ ...input, weights: { ...input.weights, [rule]: weight } })
  return (
    <>
      <p className="hint">
        {t('Zorunlu kural bozulursa program geçersiz sayılır. Tercihlerde sayı büyüdükçe o durumdan daha çok kaçınılır; 0 önemsenmediği anlamına gelir. Öğrenci boşluğunda ceza, boş kalan öğrenci başınadır.', 'Breaking a mandatory rule makes a timetable invalid. For preferences, the higher the number, the more it is avoided; 0 means it does not matter. For student gaps the penalty is per idle student.')}
      </p>
      <table className="rows stacked">
        <thead><tr><th>{t('Durum', 'Situation')}</th><th>{t('Önemi', 'Importance')}</th><th>{t('Ceza puanı', 'Penalty')}</th></tr></thead>
        <tbody>
          {ADJUSTABLE_RULES.map(rule => {
            const weight = weightOf(input, rule)
            const usual = DEFAULT_WEIGHTS[rule].soft || 50
            return (
              <tr key={rule}>
                <th scope="row">{RULES[rule]}</th>
                <td>
                  <select aria-label={t(`${RULES[rule]}: önemi`, `${RULES[rule]}: importance`)} value={weight.hard ? 'hard' : 'soft'}
                    onChange={e => set(rule, e.target.value === 'hard' ? { hard: 1, soft: 0 } : { hard: 0, soft: usual })}>
                    <option value="hard">{t('Yasak (zorunlu)', 'Forbidden (mandatory)')}</option>
                    <option value="soft">{t('Kaçınılsın (tercih)', 'Avoid (preference)')}</option>
                  </select>
                </td>
                <td>
                  {!weight.hard && (
                    <input type="number" min={0} max={1000} aria-label={t(`${RULES[rule]}: ceza puanı`, `${RULES[rule]}: penalty`)} value={weight.soft}
                      onChange={e => set(rule, { hard: 0, soft: Math.min(1000, Math.max(0, Math.trunc(+e.target.value))) })} />
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h2>{t('Her zaman geçerli olanlar', 'What always holds')}</h2>
      <p>{t('Çakışma, kapasite, mekân türü, öğretmenin gelemediği ve dersin olamayacağı saatler değiştirilemez; bunlar olmadan program uygulanamaz.', 'Clashes, capacity, room types, and the hours of teachers and lessons cannot be changed; no timetable works without them.')}</p>
    </>
  )
}
