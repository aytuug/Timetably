import { useId, useState, type ReactNode } from 'react'
import { DEFAULT_WEIGHTS, weightOf } from './solver/evaluate'
import type { Day, Grid, PlanInput, RoomType, Section, Slot, Teacher, Weight } from './types'
import { download } from './files'
import { ImportButton, readExcel } from './ImportButton'
import { ADJUSTABLE_RULES, ALL_DAYS, DAYS, ROOM_TYPES, RULES, SHORT_DAYS } from './labels'
import { Sentences } from './Sentences'
import { usePhone } from './media'
import { mergeImported, newId, parseMeetings, time } from './logic'

type Props = { input: PlanInput; onChange: (input: PlanInput) => void }

const TABS = { general: 'Genel', teachers: 'Öğretmenler', rooms: 'Mekânlar', groups: 'Gruplar', sections: 'Dersler', rules: 'Kurallar', sentences: 'Cümleyle yaz' }

/** Stands for the row that was just added, whatever its id. */
const NEWEST = 'newest'
type Tab = keyof typeof TABS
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
  const count = (key: string) => {
    const list = input[key as keyof PlanInput]
    return Array.isArray(list) && list.length ? ` (${list.length})` : ''
  }
  const phone = usePhone()
  const next = guided ? STEPS[STEPS.indexOf(tab) + 1] : undefined
  return (
    <div className="data">
      {phone ? (
        <select className="parts" aria-label="Veri türü" value={tab} onChange={e => setTab(e.target.value as Tab)}>
          {Object.entries(TABS).map(([key, label]) => <option key={key} value={key}>{label}{count(key)}</option>)}
        </select>
      ) : <nav aria-label="Veri türü">
        {Object.entries(TABS).map(([key, label]) => (
          <button key={key} aria-current={key === tab} onClick={() => setTab(key as Tab)}>{label}{count(key)}</button>
        ))}
      </nav>}
      <Files phone={phone}>
        <button onClick={async () => download(`${saved.name} - Veriler`, (await import('./excel/data')).dataWorkbook(saved))}>
          Kayıtlı verileri Excel'e al
        </button>
        <ImportButton label="Excel'den yükle" accept=".xlsx" read={readExcel} disabled={disabled} onRead={read => {
          onChange(mergeImported(read, input))
          setImports(imports + 1)
        }} />
        <button onClick={onBackup} title="Program, sabit dersler ve kurallar dahil her şey. Ana sayfadaki “Yedekten aç” ile geri yüklenir.">
          Yedek indir
        </button>
        {imports > 0 && <p className="hint" role="status">Excel'deki veriler alındı. Gözden geçirip kaydet.</p>}
      </Files>
      <fieldset disabled={disabled}>
        <Editor key={imports} input={input} onChange={onChange} />
      </fieldset>
      {next && STEPS.includes(tab) && (
        <button className="next" onClick={() => {
          setTab(next)
          scrollTo(0, 0)
        }}>Sonraki adım: {TABS[next]}</button>
      )}
    </div>
  )
}

function Files({ phone, children }: { phone: boolean; children: ReactNode }) {
  return phone
    ? <details className="files"><summary>Excel ve yedek</summary><div className="actions">{children}</div></details>
    : <div className="actions">{children}</div>
}

/** A field of a row: a table cell, or on small screens a labelled line. */
const Cell = ({ label, children }: { label: string; children: ReactNode }) =>
  usePhone() ? <div className="field"><span aria-hidden="true">{label}</span>{children}</div> : <td>{children}</td>

/**
 * A table of editable rows with an add button above and a delete button on each row. Small screens show a list instead,
 * of which one row at a time opens for editing.
 */
function Rows<T extends { id: string; name: string }>({ rows, columns, brief, children, onAdd, onRemove, add }: {
  rows: T[]
  columns: string[]
  /** What to say about a closed row. */
  brief: (row: T) => string
  children: (row: T) => ReactNode
  onAdd: () => void
  onRemove: (row: T) => void
  add: string
}) {
  const [filter, setFilter] = useState('')
  const wanted = filter.toLocaleLowerCase('tr')
  const phone = usePhone()
  const [openId, setOpenId] = useState<string>()
  const shown = rows.filter(r => r.name.toLocaleLowerCase('tr').includes(wanted))
  const isOpen = (row: T) => row.id === openId || (openId === NEWEST && row === rows[0])
  return (
    <>
      <div className="actions">
        <button className="primary" onClick={() => { setFilter(''); setOpenId(NEWEST); onAdd() }}>{add}</button>
        {rows.length > 10 && (
          <input type="search" placeholder="Ada göre ara" aria-label="Ada göre ara" value={filter} onChange={e => setFilter(e.target.value)} />
        )}
      </div>
      {phone && (
        <ul className="cards">
          {shown.map(row => (
            <li key={row.id}>
              <button className="card" aria-expanded={isOpen(row)} onClick={() => setOpenId(isOpen(row) ? undefined : row.id)}>
                <strong>{row.name || 'Adsız'}</strong>
                <span>{brief(row)}</span>
              </button>
              {isOpen(row) && (
                <div className="fields">
                  {children(row)}
                  <button className="quiet warning" onClick={() => onRemove(row)}>Sil</button>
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
                  <td><button className="quiet" aria-label={`${row.name || 'Adsız satır'}: sil`} onClick={() => onRemove(row)}>Sil</button></td>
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
    <Cell label="Ad">
      <input className="wide" aria-label="Ad" value={row.name} maxLength={200} autoFocus={!row.name}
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
function Optional({ value, label, min = 1, max, placeholder = 'Sınır yok', onChange }: {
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
                <button className="day-name" title="Bütün günü işaretle" aria-label={`${DAYS[day]}: bütün gün`} aria-pressed={all}
                  onClick={() => onChange(all ? without(day) : [...without(day), ...grid.periods.map((_, period) => ({ day, period }))])}>
                  {phone ? SHORT_DAYS[day] : DAYS[day]}
                </button>
              </th>
              {grid.periods.map((p, period) => {
                const marked = has(day, period)
                return (
                  <td key={period}>
                    <button aria-pressed={marked} aria-label={`${DAYS[day]} ${time(p.start)}: ${marked ? words[1] : 'uygun'}`}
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
      <button popoverTarget={id}>{slots.length ? `${slots.length} saat ${words[1]}` : words[0]}</button>
      <div id={id} popover="auto" className="slots" onToggle={e => setOpen(e.newState === 'open')}>
        {open && (
          <>
            <h2>{title}</h2>
            <p className="hint">Uygun olmayan saatleri işaretle. Günün adına basınca bütün gün işaretlenir.</p>
            {week()}
            <button className="primary" popoverTarget={id} popoverTargetAction="hide">Tamam</button>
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
        Planın adı
        <input className="wide" value={input.name} maxLength={200} onChange={e => onChange({ ...input, name: e.target.value })} />
      </label>
      <h2>Ders günleri</h2>
      <div className="checks">
        {ALL_DAYS.map(day => (
          <label key={day} className="check">
            <input type="checkbox" checked={grid.days.includes(day)}
              onChange={e => setGrid({ days: ALL_DAYS.filter(d => (d === day ? e.target.checked : grid.days.includes(d))) })} />
            {DAYS[day]}
          </label>
        ))}
      </div>
      <h2>Ders saatleri</h2>
      <p className="hint">Öğle arası gibi uzun aralar işaretlenirse iki saatlik dersler arayla bölünmez.</p>
      <table className="rows times">
        <thead><tr><th /><th>Başlangıç</th><th>Bitiş</th><th>Sonrasında uzun ara</th><th /></tr></thead>
        <tbody>
          {grid.periods.map((period, i) => (
            <tr key={i}>
              <td>{i + 1}.</td>
              <td><input type="time" aria-label="Başlangıç" value={time(period.start)} onChange={e => setPeriod(i, { start: e.target.value })} /></td>
              <td><input type="time" aria-label="Bitiş" value={time(period.end)} onChange={e => setPeriod(i, { end: e.target.value })} /></td>
              <td>
                {i < grid.periods.length - 1 && (
                  <label className="check">
                    <input type="checkbox" checked={grid.breakAfter.includes(i)}
                      onChange={e => setGrid({ breakAfter: e.target.checked ? [...grid.breakAfter, i] : grid.breakAfter.filter(b => b !== i) })} />
                    <span>Sonrasında uzun ara</span>
                  </label>
                )}
              </td>
              <td>
                {i === grid.periods.length - 1 && (
                  <button className="quiet" onClick={() => setGrid({ periods: grid.periods.slice(0, -1) })}>Sil</button>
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
        }}>Ders saati ekle</button>
      )}
      <h2>Günlük sınırlar</h2>
      <p className="hint">İstersen boş bırak. Bir öğretmenin sınırı farklıysa Öğretmenler bölümünde ayrıca yazabilirsin.</p>
      <div className="limits">
        <label className="field">
          Öğretmen günde en çok kaç saat
          <Optional label="Öğretmen günde en çok kaç saat" max={24} value={input.limits?.teacherHours}
            onChange={teacherHours => onChange({ ...input, limits: { ...input.limits, teacherHours } })} />
        </label>
        <label className="field">
          Öğrenci günde en çok kaç saat
          <Optional label="Öğrenci günde en çok kaç saat" max={24} value={input.limits?.groupHours}
            onChange={groupHours => onChange({ ...input, limits: { ...input.limits, groupHours } })} />
        </label>
      </div>
    </>
  )
}

const briefly = (t: Teacher) => [
  t.unavailable.length ? `${t.unavailable.length} saat gelemiyor` : 'Her saat müsait',
  t.maxHours && `günde en çok ${t.maxHours} saat`,
  t.freeDays && `${t.freeDays} boş gün`,
].filter(Boolean).join(' · ')

function Teachers({ input, onChange }: Props) {
  const { grid, teachers } = input
  const set = (id: string, patch: Partial<Teacher>) => onChange({ ...input, teachers: change(teachers, id, patch) })
  return (
    <Rows rows={teachers} columns={['Ad', 'Gelemediği saatler', 'Günde en çok saat', 'Haftada boş gün']} add="Öğretmen ekle" brief={briefly}
      onAdd={() => onChange({ ...input, teachers: [{ id: newId(), name: '', unavailable: [] }, ...teachers] })}
      onRemove={row => onChange({ ...input, teachers: teachers.filter(t => t !== row) })}>
      {teacher => (
        <>
          <Name row={teacher} onChange={name => set(teacher.id, { name })} />
          <Cell label="Gelemediği saatler">
            <Availability title={`${teacher.name || 'Öğretmen'}: gelemediği saatler`} grid={grid} slots={teacher.unavailable} words={['Her saat müsait', 'gelemiyor']}
              onChange={unavailable => set(teacher.id, { unavailable })} />
          </Cell>
          <Cell label="Günde en çok saat">
            <Optional label="Günde en çok saat" max={24} value={teacher.maxHours}
              placeholder={input.limits?.teacherHours ? `Genel: ${input.limits.teacherHours}` : undefined}
              onChange={maxHours => set(teacher.id, { maxHours })} />
          </Cell>
          <Cell label="Haftada boş gün">
            <Optional label="Haftada boş gün" min={0} max={7} placeholder="Yok" value={teacher.freeDays} onChange={freeDays => set(teacher.id, { freeDays })} />
          </Cell>
        </>
      )}
    </Rows>
  )
}

function RoomTypeSelect({ value, onChange }: { value: RoomType; onChange: (type: RoomType) => void }) {
  return (
    <select aria-label="Mekân türü" value={value} onChange={e => onChange(e.target.value as RoomType)}>
      {Object.entries(ROOM_TYPES).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
    </select>
  )
}

function Rooms({ input, onChange }: Props) {
  const { rooms } = input
  const set = (id: string, patch: object) => onChange({ ...input, rooms: change(rooms, id, patch) })
  return (
    <Rows rows={rooms} columns={['Ad', 'Tür', 'Kapasite']} add="Mekân ekle"
      brief={r => `${ROOM_TYPES[r.type]} · ${r.capacity} kişilik`}
      onAdd={() => onChange({ ...input, rooms: [{ id: newId(), name: '', capacity: 30, type: 'CLASSROOM' }, ...rooms] })}
      onRemove={row => onChange({ ...input, rooms: rooms.filter(r => r !== row) })}>
      {room => (
        <>
          <Name row={room} onChange={name => set(room.id, { name })} />
          <Cell label="Tür"><RoomTypeSelect value={room.type} onChange={type => set(room.id, { type })} /></Cell>
          <Count label="Kapasite" value={room.capacity} onChange={capacity => set(room.id, { capacity })} />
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
        Bu planda gruplar {new Set(input.enrollments.map(e => e.studentId)).size} öğrencinin ders kayıtlarından
        kendiliğinden oluşturuluyor.
      </p>
    )
  }
  const set = (id: string, patch: object) => onChange({ ...input, groups: change(groups, id, patch) })
  return (
    <>
      <p className="hint">
        Grup, bütün derslere birlikte giren öğrencilerdir: okulda bir sınıf, üniversitede aynı dersleri alanlar. Sınıf bazı
        derslerde bölünüyorsa her yarıyı ayrı grup olarak ekle.
      </p>
      <Rows rows={groups} columns={['Ad', 'Öğrenci sayısı']} add="Grup ekle" brief={g => `${g.size} öğrenci`}
        onAdd={() => onChange({ ...input, groups: [{ id: newId(), name: '', size: 30 }, ...groups] })}
        onRemove={row => onChange({
          ...input,
          groups: groups.filter(g => g !== row),
          sections: input.sections.map(s => ({ ...s, groupIds: s.groupIds.filter(id => id !== row.id) })),
        })}>
        {group => (
          <>
            <Name row={group} onChange={name => set(group.id, { name })} />
            <Count label="Öğrenci sayısı" value={group.size} onChange={size => set(group.id, { size })} />
          </>
        )}
      </Rows>
    </>
  )
}

function Meetings({ section, onChange }: { section: Section; onChange: (meetings: number[]) => void }) {
  const [text, setText] = useState(section.meetings.join('+'))
  return (
    <input size={8} aria-label="Haftalık saatler" placeholder="2+2+1" value={text} aria-invalid={!section.meetings.length}
      onChange={e => {
        setText(e.target.value)
        onChange(parseMeetings(e.target.value))
      }} />
  )
}

function Sections({ input, onChange }: Props) {
  const { sections, teachers, rooms, groups } = input
  const set = (id: string, patch: Partial<Section>) => onChange({ ...input, sections: change(sections, id, patch) })
  const columns = ['Ad', 'Öğretmen', 'Haftalık saatler', 'Mekân türü', 'Tercih edilen mekân']
  if (!input.enrollments.length) columns.push('Gruplar')
  columns.push('Olamayacağı saatler')
  return (
    <>
      <p className="hint">Haftalık saatler: 2+2+1 yazarsan ders haftada iki kez ikişer, bir kez bir saat yapılır.</p>
      <Rows rows={sections} columns={columns} add="Ders ekle"
        brief={s => `${teachers.find(t => t.id === s.teacherId)?.name ?? 'Öğretmen seçilmedi'} · ${s.meetings.join('+') || '?'} saat`}
        onAdd={() => onChange({
          ...input,
          sections: [{ id: newId(), name: '', teacherId: '', meetings: [2], roomType: 'CLASSROOM', preferredRoomId: null, groupIds: [] }, ...sections],
        })}
        onRemove={row => onChange({ ...input, sections: sections.filter(s => s !== row) })}>
        {section => (
          <>
            <Name row={section} onChange={name => set(section.id, { name })} />
            <Cell label="Öğretmen">
              <select aria-label="Öğretmen" value={teachers.some(t => t.id === section.teacherId) ? section.teacherId : ''}
                aria-invalid={!teachers.some(t => t.id === section.teacherId)} onChange={e => set(section.id, { teacherId: e.target.value })}>
                <option value="" disabled>Seç</option>
                {teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Cell>
            <Cell label="Haftalık saatler"><Meetings section={section} onChange={meetings => set(section.id, { meetings })} /></Cell>
            <Cell label="Mekân türü"><RoomTypeSelect value={section.roomType} onChange={roomType => set(section.id, { roomType })} /></Cell>
            <Cell label="Tercih edilen mekân">
              <select aria-label="Tercih edilen mekân" value={section.preferredRoomId ?? ''}
                onChange={e => set(section.id, { preferredRoomId: e.target.value || null })}>
                <option value="">Fark etmez</option>
                {rooms.filter(r => r.type === section.roomType || r.id === section.preferredRoomId)
                  .map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Cell>
            {!input.enrollments.length && (
              <Cell label="Gruplar">
                <details>
                  <summary>{groups.filter(g => section.groupIds.includes(g.id)).map(g => g.name).join(', ') || 'Seç'}</summary>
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
            <Cell label="Olamayacağı saatler">
              <Availability title={`${section.name || 'Ders'}: olamayacağı saatler`} grid={input.grid} slots={section.unavailable ?? []} words={['Her saat olabilir', 'olamaz']}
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
        Zorunlu kural bozulursa program geçersiz sayılır. Tercihlerde sayı büyüdükçe o durumdan daha çok kaçınılır; 0 önemsenmediği
        anlamına gelir. Öğrenci boşluğunda ceza, boş kalan öğrenci başınadır.
      </p>
      <table className="rows stacked">
        <thead><tr><th>Durum</th><th>Önemi</th><th>Ceza puanı</th></tr></thead>
        <tbody>
          {ADJUSTABLE_RULES.map(rule => {
            const weight = weightOf(input, rule)
            const usual = DEFAULT_WEIGHTS[rule].soft || 50
            return (
              <tr key={rule}>
                <th scope="row">{RULES[rule]}</th>
                <td>
                  <select aria-label={`${RULES[rule]}: önemi`} value={weight.hard ? 'hard' : 'soft'}
                    onChange={e => set(rule, e.target.value === 'hard' ? { hard: 1, soft: 0 } : { hard: 0, soft: usual })}>
                    <option value="hard">Yasak (zorunlu)</option>
                    <option value="soft">Kaçınılsın (tercih)</option>
                  </select>
                </td>
                <td>
                  {!weight.hard && (
                    <input type="number" min={0} max={1000} aria-label={`${RULES[rule]}: ceza puanı`} value={weight.soft}
                      onChange={e => set(rule, { hard: 0, soft: Math.min(1000, Math.max(0, Math.trunc(+e.target.value))) })} />
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h2>Her zaman geçerli olanlar</h2>
      <p>Çakışma, kapasite, mekân türü, öğretmenin gelemediği ve dersin olamayacağı saatler değiştirilemez; bunlar olmadan program uygulanamaz.</p>
    </>
  )
}
