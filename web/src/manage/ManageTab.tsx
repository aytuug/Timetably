import { useState, type CSSProperties } from 'react'
import { DAYS, SHORT_DAYS } from '../days'
import { dateText } from '../exams/exams'
import { count, t } from '../language'
import { newId, time } from '../logic'
import type { Plan } from '../plan'
import { PrintNow } from '../Print'
import type { Day } from '../types'
import { dayOf, gapsOn, helpersFor, MOST_COVERS_A_DAY, newOffice, withAbsences, withCover, withCovers, type Absence, type Gap, type Helper, type Office, type Place, type Rota } from './office'
import { hoursByDay, openShifts, withShifts } from './rota'
import { summarize, type Usage } from './summary'

const PARTS = { covers: t('Boş dersler', 'Absences'), rota: t('Nöbet', 'Supervision'), summary: t('Özet', 'Summary') }
type Props = { plan: Plan; office: Office; onChange: (office: Office) => void }

/** What comes after the timetable is made. Changes are saved at once. */
export function ManageTab({ plan, onChange }: Omit<Props, 'office'>) {
  const [part, setPart] = useState<keyof typeof PARTS>('covers')
  const [office] = useState(newOffice)
  if (!plan.lessons.length) {
    return <p className="empty">{t('Boş dersler, nöbet ve özet hazır bir ders programına dayanır. Önce Program sekmesinde programı oluştur.', 'Absences, supervision and the summary need a finished timetable. Create one on the Timetable tab first.')}</p>
  }
  const props = { plan, office: plan.office ?? office, onChange }
  return (
    <div className="data manage">
      <nav aria-label={t('Yönetim bölümleri', 'Parts of administration')}>
        {(Object.keys(PARTS) as (keyof typeof PARTS)[]).map(p => <button key={p} aria-current={p === part} onClick={() => setPart(p)}>{PARTS[p]}</button>)}
      </nav>
      {part === 'covers' ? <Covers {...props} /> : part === 'rota' ? <Supervision {...props} /> : <Summary plan={plan} />}
    </div>
  )
}

const PRESENCE: Record<Helper['presence'], string> = { duty: t('nöbetçi', 'on supervision'), here: t('okulda', 'at school'), away: t('o gün dersi yok', 'no lessons that day') }

/** Today, or the next day with lessons. */
function firstDate(days: Day[]): string {
  const date = new Date()
  for (let i = 0; i < 7; i++, date.setDate(date.getDate() + 1)) {
    const iso = date.toLocaleDateString('sv')
    if (days.includes(dayOf(iso))) return iso
  }
  return new Date().toLocaleDateString('sv')
}

function Covers({ plan, office, onChange }: Props) {
  const { input } = plan
  const [date, setDate] = useState(() => firstDate(input.grid.days))
  const running = { ...plan, office }
  const day = dayOf(date)
  const names = new Map(input.teachers.map(x => [x.id, x.name]))
  const sections = new Map(input.sections.map(s => [s.id, s]))
  const absences = office.absences.filter(a => a.date === date)
  const gaps = gapsOn(running, date)
  const open = gaps.filter(g => !g.coverId).length
  const today = plan.lessons.filter(l => l.day === day)
  const hoursOf = (teacherId: string) => [...new Set(today.filter(l => sections.get(l.sectionId)!.teacherId === teacherId)
    .flatMap(l => Array.from({ length: l.duration }, (_, i) => l.period + i)))].filter(p => p < input.grid.periods.length).sort((a, b) => a - b)
  const setAbsences = (next: Absence[]) => onChange(withAbsences(running, date, next))
  const others = input.teachers.filter(x => !absences.some(a => a.teacherId === x.id))
  const totals = input.teachers.map(x => ({ id: x.id, name: x.name, total: office.covers.filter(c => c.teacherId === x.id).length })).filter(x => x.total).sort((a, b) => b.total - a.total)
  const hour = (p: number) => time(input.grid.periods[p].start)
  const groupsOf = (g: Gap) => input.groups.filter(x => g.lesson.groupIds.includes(x.id)).map(x => x.name).join(', ')
  const roomOf = (g: Gap) => input.rooms.find(r => r.id === g.lesson.roomId)!.name

  return (
    <>
      <p className="hint">{t('O gün gelemeyen öğretmeni seç; boş kalan dersler ve o saatte müsait olanlar listelenir.', 'Choose who is away that day; you get the lessons without a teacher and who is free then.')}</p>
      <div className="limits">
        <label className="field">{t('Gün', 'Day')}
          <input type="date" value={date} min="2000-01-01" max="2099-12-31" onChange={e => e.target.validity.valid && e.target.value && setDate(e.target.value)} />
        </label>
        {input.grid.days.includes(day) && (
          <label className="field">{t('Gelemeyen öğretmen', 'Teacher who is away')}
            <select value="" onChange={e => setAbsences([...absences, { date, teacherId: e.target.value, periods: null }])}>
              <option value="" disabled>{t('Seç…', 'Choose…')}</option>
              {others.map(x => <option key={x.id} value={x.id}>{x.name}{hoursOf(x.id).length ? '' : t(' (o gün dersi yok)', ' (no lessons that day)')}</option>)}
            </select>
          </label>
        )}
      </div>
      {!input.grid.days.includes(day) && <p>{t(`${dateText(date)}: bu gün ders yok.`, `${dateText(date)}: there are no lessons on this day.`)}</p>}
      {absences.map(a => {
        const hours = hoursOf(a.teacherId)
        const away = (p: number) => !a.periods || a.periods.includes(p)
        return (
          <section key={a.teacherId} className="absence" aria-label={names.get(a.teacherId)}>
            <strong>{names.get(a.teacherId)}</strong>
            {hours.length > 0
              ? <div className="choices" role="group" aria-label={t('Gelemediği dersler', 'Hours away')}>
                  {hours.map(p => (
                    <label key={p}>
                      <input type="checkbox" checked={away(p)} onChange={() => {
                        const periods = input.grid.periods.map((_, i) => i).filter(i => (i === p ? !away(i) : away(i)))
                        setAbsences(absences.map(x => (x === a ? { ...a, periods: periods.length === input.grid.periods.length ? null : periods } : x)))
                      }} />
                      {hour(p)}
                    </label>
                  ))}
                </div>
              : <span className="hint">{t('o gün dersi yok', 'no lessons that day')}</span>}
            <button className="quiet" aria-label={t(`${names.get(a.teacherId)}: listeden çıkar`, `Remove ${names.get(a.teacherId)}`)} onClick={() => setAbsences(absences.filter(x => x !== a))}>{t('Çıkar', 'Remove')}</button>
          </section>
        )
      })}
      {gaps.length > 0 && (
        <>
          <h2>{t(`${dateText(date)}: ${gaps.length} saat ders boş`, `${dateText(date)}: ${count(gaps.length, 'hour')} without a teacher`)}</h2>
          <div className="actions">
            <button className="primary" disabled={!open} onClick={() => onChange(withCovers(running, date))}>{t('Boş dersleri dağıt', 'Find substitutes')}{open > 0 && ` (${open})`}</button>
            <PrintNow label={t('Yazdır / PDF', 'Print / PDF')} page={
              <section className="sheet agenda">
                <header><h1>{t('Boş geçen dersler', 'Substitutions')} · {dateText(date)}</h1><p>{input.name}</p></header>
                <table>
                  <thead><tr>{[t('Saat', 'Time'), t('Ders', 'Lesson'), t('Grup', 'Group'), t('Mekân', 'Room'), t('Gelemeyen', 'Away'), t('Yerine giren', 'Substitute')].map(x => <th key={x}>{x}</th>)}</tr></thead>
                  <tbody>{gaps.map(g => (
                    <tr key={`${g.lesson.id} ${g.period}`}>
                      <td>{hour(g.period)}–{time(input.grid.periods[g.period].end)}</td><td>{sections.get(g.lesson.sectionId)!.name}</td><td>{groupsOf(g)}</td><td>{roomOf(g)}</td>
                      <td>{names.get(g.absentId)}</td><td><strong>{g.coverId ? names.get(g.coverId) : '–'}</strong></td>
                    </tr>
                  ))}</tbody>
                </table>
              </section>
            } />
          </div>
          <ul className="gaps">
            {gaps.map(g => {
              const taken = new Set(gaps.filter(x => x !== g && x.period === g.period).map(x => x.coverId))
              const helpers = helpersFor(running, date, g.period)
              const gone = g.coverId && !helpers.some(h => h.id === g.coverId)
              return (
                <li key={`${g.lesson.id} ${g.period}`}>
                  <span className="when">{hour(g.period)}</span>
                  <span><strong>{sections.get(g.lesson.sectionId)!.name}</strong><small>{[roomOf(g), names.get(g.absentId)].join(' · ')}</small></span>
                  <select aria-label={t(`${hour(g.period)} ${sections.get(g.lesson.sectionId)!.name}: yerine giren`, `${hour(g.period)} ${sections.get(g.lesson.sectionId)!.name}: substitute`)}
                    className={g.coverId ? '' : 'open'} value={g.coverId ?? ''} onChange={e => onChange(withCover(office, date, g, e.target.value || undefined))}>
                    <option value="">{helpers.length ? t('Kimse atanmadı', 'Nobody yet') : t('Müsait kimse yok', 'Nobody is free')}</option>
                    {gone && <option value={g.coverId}>{names.get(g.coverId!)} {t('(artık müsait değil)', '(no longer free)')}</option>}
                    {helpers.map(h => (
                      <option key={h.id} value={h.id} disabled={taken.has(h.id)}>
                        {h.name} ({[taken.has(h.id) ? t('başka derste', 'covers another lesson') : PRESENCE[h.presence], h.total > 0 && t(`${h.total} saat girdi`, count(h.total, 'hour') + ' so far')].filter(Boolean).join(', ')})
                      </option>
                    ))}
                  </select>
                </li>
              )
            })}
          </ul>
          <p className="hint">{t(`Önce o günün nöbetçileri, sonra okulda olanlar seçilir; aralarında şimdiye kadar en az ders dolduran öne geçer. Başkası varken kimseye günde ${MOST_COVERS_A_DAY} saatten fazla yazılmaz. O gün okula gelmeyenler kendiliğinden seçilmez.`, `Teachers on supervision that day come first, then those at school; among them, whoever has covered the least. Nobody gets more than ${MOST_COVERS_A_DAY} hours a day while others are free. People who are not at school that day are never chosen automatically.`)}</p>
        </>
      )}
      {absences.length > 0 && !gaps.length && <p>{t('Boş kalan ders yok.', 'No lesson is without a teacher.')}</p>}
      {totals.length > 0 && (
        <details>
          <summary>{t('Şimdiye kadar kim kaç saat doldurdu?', 'Who has covered how many hours so far?')}</summary>
          <table className="usage"><tbody>{totals.map(x => <tr key={x.id}><th scope="row">{x.name}</th><td>{x.total}</td></tr>)}</tbody></table>
        </details>
      )}
    </>
  )
}

function Supervision({ plan, office, onChange }: Props) {
  const { input } = plan
  const { rota } = office
  const { days } = input.grid
  const hours = hoursByDay(plan)
  const names = new Map(input.teachers.map(x => [x.id, x.name]))
  const set = (patch: Partial<Rota>) => onChange({ ...office, rota: { ...rota, ...patch } })
  const setPlace = (id: string, patch: Partial<Place>) => set({ places: rota.places.map(p => (p.id === id ? { ...p, ...patch } : p)) })
  const at = (day: Day, placeId: string) => rota.shifts.filter(s => s.day === day && s.placeId === placeId)
  const open = openShifts(input, rota)
  const turns = new Map(input.teachers.map(x => [x.id, rota.shifts.filter(s => s.teacherId === x.id).length]))
  return (
    <>
      <p className="hint">{t('Nöbet yerlerini yaz. Nöbetler eşit dağıtılır; herkes okula geldiği, dersinin en az olduğu güne yazılır. Çizelge her hafta aynıdır.', 'Enter the places to supervise. Turns are shared equally, and everybody gets a day on which they are at school and have the fewest lessons. The rota is the same every week.')}</p>
      <ul className="places">
        {rota.places.map(p => (
          <li key={p.id}>
            <input aria-label={t('Nöbet yeri', 'Place')} key={p.name} defaultValue={p.name} maxLength={80} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
              onBlur={e => (e.target.value.trim() ? e.target.value.trim() !== p.name && setPlace(p.id, { name: e.target.value.trim() }) : (e.target.value = p.name))} />
            <select aria-label={t(`${p.name}: kaç kişi`, `${p.name}: how many people`)} value={p.people} onChange={e => {
              const people = +e.target.value
              const extra = new Set(days.flatMap(day => at(day, p.id).slice(people)))
              set({ places: rota.places.map(x => (x.id === p.id ? { ...x, people } : x)), shifts: rota.shifts.filter(s => !extra.has(s)) })
            }}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{t(`${n} kişi`, n === 1 ? '1 person' : `${n} people`)}</option>)}</select>
            <button className="quiet" aria-label={t(`${p.name}: sil`, `Delete ${p.name}`)} onClick={() => set({ places: rota.places.filter(x => x !== p), shifts: rota.shifts.filter(s => s.placeId !== p.id) })}>{t('Sil', 'Delete')}</button>
          </li>
        ))}
      </ul>
      {rota.places.length < 20 && <button onClick={() => set({ places: [...rota.places, { id: newId(), name: t(`Nöbet yeri ${rota.places.length + 1}`, `Place ${rota.places.length + 1}`), people: 1 }] })}>{t('Nöbet yeri ekle', 'Add a place')}</button>}
      <label className="field">{t('Bir öğretmene haftada en çok', 'Most turns a week for a teacher')}
        <select value={rota.most} onChange={e => set({ most: +e.target.value })}>{[1, 2, 3].map(n => <option key={n} value={n}>{t(`${n} nöbet`, count(n, 'turn'))}</option>)}</select>
      </label>
      <details>
        <summary>{t('Nöbet tutmayacak öğretmenler', 'Teachers without supervision')} ({rota.closedTeacherIds.length})</summary>
        <div className="checks">
          {input.teachers.map(x => (
            <label key={x.id} className="check">
              <input type="checkbox" checked={rota.closedTeacherIds.includes(x.id)} onChange={e => set(e.target.checked
                ? { closedTeacherIds: [...rota.closedTeacherIds, x.id], shifts: rota.shifts.filter(s => s.teacherId !== x.id) }
                : { closedTeacherIds: rota.closedTeacherIds.filter(id => id !== x.id) })} />
              {x.name}
            </label>
          ))}
        </div>
      </details>
      <div className="actions">
        <button className="primary" disabled={!rota.places.length} onClick={() => onChange({ ...office, rota: withShifts(plan, rota) })}>{rota.shifts.length ? t('Baştan dağıt', 'Hand out afresh') : t('Nöbetleri dağıt', 'Hand out turns')}</button>
        {rota.shifts.length > 0 && <PrintNow label={t('Yazdır / PDF', 'Print / PDF')} page={
          <section className="sheet agenda">
            <header><h1>{t('Nöbet çizelgesi', 'Supervision rota')}</h1><p>{input.name}</p></header>
            <table>
              <thead><tr><th />{days.map(d => <th key={d}>{DAYS[d]}</th>)}</tr></thead>
              <tbody>{rota.places.map(p => <tr key={p.id}><th scope="row">{p.name}</th>{days.map(d => <td key={d}>{at(d, p.id).map(s => <span key={s.teacherId}>{names.get(s.teacherId)}</span>)}</td>)}</tr>)}</tbody>
            </table>
          </section>
        } />}
      </div>
      {rota.shifts.length > 0 && rota.places.length > 0 && (
        <>
          {open > 0 && <p className="warning">{t(`${open} nöbet boş kaldı. Haftalık sınırı yükselt ya da daha çok öğretmene nöbet ver.`, `${count(open, 'turn')} without anybody. Raise the weekly limit or let more teachers take part.`)}</p>}
          <div className="scroll">
            <table className="rota">
              <thead><tr><th />{days.map(d => <th key={d}>{DAYS[d]}</th>)}</tr></thead>
              <tbody>
                {rota.places.map(p => (
                  <tr key={p.id}>
                    <th scope="row">{p.name}</th>
                    {days.map(day => (
                      <td key={day}>
                        {Array.from({ length: p.people }, (_, i) => {
                          const shift = at(day, p.id)[i]
                          const taken = new Set(rota.shifts.filter(s => s.day === day && s !== shift).map(s => s.teacherId))
                          return (
                            <select key={i} aria-label={`${p.name}, ${DAYS[day]}${p.people > 1 ? ` ${i + 1}` : ''}`} className={shift ? '' : 'open'} value={shift?.teacherId ?? ''}
                              onChange={e => set({ shifts: [...rota.shifts.filter(s => s !== shift), ...(e.target.value ? [{ day, placeId: p.id, teacherId: e.target.value, pinned: true }] : [])] })}>
                              <option value="">{t('Boş', 'Nobody')}</option>
                              {input.teachers.map(x => {
                                const lessons = hours.get(x.id)!.get(day) ?? 0
                                return <option key={x.id} value={x.id} disabled={taken.has(x.id)}>{x.name} ({lessons ? t(`${lessons} saat ders`, count(lessons, 'lesson hour')) : t('o gün dersi yok', 'no lessons')}{turns.get(x.id)! > 0 && t(`, ${turns.get(x.id)} nöbet`, `, ${count(turns.get(x.id)!, 'turn')}`)})</option>
                              })}
                            </select>
                          )
                        })}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">{t('Elle seçtiklerin “Baştan dağıt” deyince de yerinde kalır. Nöbetçiler, boş geçen derslerde ilk seçilenlerdir.', 'Your own choices also stay when you hand out afresh. Teachers on supervision are the first choice as substitutes.')}</p>
        </>
      )}
    </>
  )
}

function Summary({ plan }: { plan: Plan }) {
  const { grid } = plan.input
  const { rooms, teachers, inUse } = summarize(plan)
  const most = Math.max(1, ...inUse.flat())
  const percent = (u: Usage) => Math.round((100 * u.hours) / u.most)
  return (
    <>
      <h2>{t('Aynı anda dolu mekân sayısı', 'Rooms in use at the same time')}</h2>
      <p className="hint">{t(`Toplam ${rooms.length} mekân var. Koyu saatler sıkışık, açık saatler rahattır.`, `There are ${count(rooms.length, 'room')} in all. Dark hours are crowded, light ones are not.`)}</p>
      <div className="scroll">
        <table className="heat">
          <thead><tr><th />{grid.days.map(d => <th key={d}>{SHORT_DAYS[d]}</th>)}</tr></thead>
          <tbody>
            {inUse.map((row, p) => (
              <tr key={p}>
                <th scope="row">{time(grid.periods[p].start)}</th>
                {row.map((n, d) => <td key={d} title={`${DAYS[grid.days[d]]} ${time(grid.periods[p].start)}: ${n} / ${rooms.length}`} style={{ '--share': `${Math.round((n / most) * 45)}%` } as CSSProperties}>{n}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>{t('Mekânlar ne kadar dolu?', 'How full are the rooms?')}</h2>
      <Bars rows={rooms} columns={[t('Mekân', 'Room'), t('Doluluk', 'In use'), t('Saat', 'Hours')]} cells={u => [`${u.hours} / ${u.most}`]} share={percent} label={u => t(`%${percent(u)}`, `${percent(u)}%`)} />
      <h2>{t('Öğretmenlerin haftası', 'The week of the teachers')}</h2>
      <Bars rows={teachers} columns={[t('Öğretmen', 'Teacher'), t('Ders saati', 'Lesson hours'), t('Gün', 'Days'), t('Boş saat', 'Free hours')]} cells={u => [u.days, u.gaps]}
        share={u => (100 * u.hours) / Math.max(1, teachers[0].hours)} label={u => String(u.hours)} />
      <p className="hint">{t('Boş saat: aynı gün iki ders arasında kalan saatlerin haftalık toplamı.', 'Free hours: hours between two lessons on the same day, added up over the week.')}</p>
    </>
  )
}

function Bars({ rows, columns, cells, share, label }: {
  rows: Usage[]
  columns: string[]
  cells: (u: Usage) => (string | number)[]
  /** Length of the bar, in percent. */
  share: (u: Usage) => number
  label: (u: Usage) => string
}) {
  return (
    <div className="scroll">
      <table className="usage">
        <thead><tr>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map(u => (
            <tr key={u.id}>
              <th scope="row">{u.name}</th>
              <td className="bar-cell"><span className="track"><span style={{ width: `${share(u)}%` }} /></span>{label(u)}</td>
              {cells(u).map((c, i) => <td key={i}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
