import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { count, t } from './language'
import type { Diagnosis } from './diagnose'
import type { Day, Lesson, Pin, PlanInput, Timetable } from './types'
import { DAYS, RULES, SHORT_DAYS } from './labels'
import { lessonEvents } from './calendar'
import { CalendarButton } from './CalendarButton'
import { PrintButton, Week } from './Print'
import { usePhone } from './media'
import { brokenRules, hue, roomFor, sideBySide, span, suitableRooms, time } from './logic'

type View = 'group' | 'teacher' | 'room'
const VIEWS: Record<View, string> = { group: t('Grup', 'Group'), teacher: t('Öğretmen', 'Teacher'), room: t('Mekân', 'Room') }

const ALL_OF: Record<View, string> = { group: t('Bütün gruplar', 'All groups'), teacher: t('Bütün öğretmenler', 'All teachers'), room: t('Bütün mekânlar', 'All rooms') }

type Props = {
  input: PlanInput
  timetable: Timetable
  locked: boolean
  diagnosis: Diagnosis
  /** Buttons for switching to other timetables. */
  alternatives: ReactNode
  onMove: (place: Pin, pinned: boolean) => void
}

export function TimetableTab({ input, timetable, locked, diagnosis, alternatives, onMove: onMoved }: Props) {
  const phone = usePhone()
  /** Small screens show one day at a time, unless asked for the whole week. */
  const [chosenDay, setChosenDay] = useState<Day | 'week'>()
  const [view, setView] = useState<View>('group')
  const [chosen, setChosen] = useState<Partial<Record<View, string>>>({})
  const [selectedId, setSelectedId] = useState<string>()
  const [draggedId, setDraggedId] = useState<string>()

  const names = useMemo(() => {
    const byId = (list: { id: string; name: string }[]) => new Map(list.map(x => [x.id, x.name]))
    return { group: byId(timetable.groups), teacher: byId(input.teachers), room: byId(input.rooms) }
  }, [input, timetable])
  const sections = useMemo(() => new Map(input.sections.map(s => [s.id, s])), [input])
  const problemsByLesson = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const v of timetable.violations) {
      for (const id of v.lessonIds) map.set(id, (map.get(id) ?? new Set()).add(v.rule))
    }
    return map
  }, [timetable])

  const sectionOf = (lesson: Lesson) => sections.get(lesson.sectionId)!
  const ownersOf = (lesson: Lesson, of: View): string[] =>
    of === 'group' ? lesson.groupIds : of === 'teacher' ? [sectionOf(lesson).teacherId] : [lesson.roomId]

  const namesOf = (lesson: Lesson, of: View) => ownersOf(lesson, of).map(id => names[of].get(id)).join(', ')

  const options = [...names[view]]
  const owner = chosen[view] && names[view].has(chosen[view]) ? chosen[view] : options[0]?.[0]
  const lessonsOf = (id: string) => timetable.lessons.filter(l => ownersOf(l, view).includes(id))
  const visible = lessonsOf(owner ?? '')
  const busy = options.filter(([id]) => lessonsOf(id).length)
  const selected = timetable.lessons.find(l => l.id === selectedId)
  const dragged = timetable.lessons.find(l => l.id === draggedId)
  const { grid } = input
  const day = chosenDay === 'week' || (chosenDay && grid.days.includes(chosenDay)) ? chosenDay : grid.days[0]
  const days = phone && day !== 'week' ? [day] : grid.days

  const follow = (to: Day) => day !== 'week' && setChosenDay(to)
  const onMove: Props['onMove'] = (place, pinned) => {
    follow(place.day)
    onMoved(place, pinned)
  }

  function show(lesson: Lesson) {
    follow(lesson.day)
    setSelectedId(lesson.id)
    if (!ownersOf(lesson, view).includes(owner ?? '')) {
      setChosen({ ...chosen, [view]: ownersOf(lesson, view)[0] })
    }
  }

  const moveTo = (lesson: Lesson, day: Day, period: number) => {
    if (day === lesson.day && period === lesson.period) return
    onMove({ lessonId: lesson.id, day, period, roomId: roomFor(input, timetable, lesson, day, period) }, true)
  }

  return (
    <div className="timetable">
      <section aria-label={t('Haftalık program', 'Weekly timetable')}>
        <div className="chooser">
          <div role="group" aria-label={t('Görünüm', 'View')}>
            {(Object.keys(VIEWS) as View[]).map(v => (
              <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>{VIEWS[v]}</button>
            ))}
          </div>
          <select aria-label={VIEWS[view]} value={owner} onChange={e => setChosen({ ...chosen, [view]: e.target.value })}>
            {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <PrintButton valid={timetable.valid && !timetable.missing} owner={owner} all={ALL_OF[view]} owners={busy}
            page={(id, name) => <Week {...{ input, name }} lessons={lessonsOf(id)} linesOf={l => [sectionOf(l).name,
              ...(['teacher', 'group', 'room'] as View[]).filter(v => v !== view).map(v => namesOf(l, v))]} />} />
          <CalendarButton weekly valid={timetable.valid && !timetable.missing} plan={input.name} owner={owner} all={ALL_OF[view]} owners={busy}
            events={(id, term) => lessonEvents(input.grid, lessonsOf(id), term, l => ({
              title: sectionOf(l).name, place: namesOf(l, 'room'), notes: `${namesOf(l, 'teacher')}\n${namesOf(l, 'group')}`,
            }))} />
          {alternatives}
        </div>
        {phone && (
          <div className="days" role="group" aria-label={t('Gün', 'Day')}>
            {grid.days.map(d => (
              <button key={d} aria-pressed={d === day} aria-label={DAYS[d]} onClick={() => setChosenDay(d)}>{SHORT_DAYS[d]}</button>
            ))}
            <button aria-pressed={day === 'week'} onClick={() => setChosenDay('week')}>{t('Hafta', 'Week')}</button>
          </div>
        )}
        <div className="scroll">
          <div className={`week ${dragged ? 'dragging' : ''}`} style={{
            gridTemplateColumns: `4.5rem repeat(${days.length}, minmax(8rem, 1fr))`,
            gridTemplateRows: `auto repeat(${grid.periods.length}, 4rem)`,
          }}>
            {days.map((day, d) => (
              <div key={day} className="day" style={{ gridArea: `1 / ${d + 2}` }}>{DAYS[day]}</div>
            ))}
            {grid.periods.map((period, p) => (
              <div key={p} className={`hour ${grid.breakAfter.includes(p - 1) ? 'after-break' : ''}`} style={{ gridArea: `${p + 2} / 1` }}>
                {time(period.start)}<span>{time(period.end)}</span>
              </div>
            ))}
            {days.map((day, d) => grid.periods.map((_, p) => {
              const broken = dragged && brokenRules(input, timetable, dragged, day, p, roomFor(input, timetable, dragged, day, p))
              return (
                <div key={day + p} data-slot={`${day}-${p}`} style={{ gridArea: `${p + 2} / ${d + 2}` }}
                  className={`cell ${grid.breakAfter.includes(p - 1) ? 'after-break' : ''} ${broken ? (broken.length ? 'bad' : 'good') : ''}`}
                  onDragOver={e => dragged && e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault()
                    if (dragged) moveTo(dragged, day, p)
                    setDraggedId(undefined)
                  }} />
              )
            }))}
            {days.flatMap((day, d) => sideBySide(visible.filter(l => l.day === day)).map(({ lesson, lane, lanes }) => {
              const problems = problemsByLesson.get(lesson.id)
              const details = (['teacher', 'group', 'room'] as View[]).filter(v => v !== view)
              const end = Math.min(lesson.period + lesson.duration, grid.periods.length)
              return (
                <button key={lesson.id} data-lesson={lesson.id} draggable={!locked && !phone}
                  className={`lesson ${problems ? 'bad' : ''} ${lesson.id === selectedId ? 'selected' : ''}`}
                  title={problems && [...problems].map(r => RULES[r] ?? r).join('\n')}
                  style={{
                    gridArea: `${lesson.period + 2} / ${d + 2} / ${end + 2}`,
                    width: `calc(${100 / lanes}% - 4px)`,
                    marginLeft: `calc(${(100 * lane) / lanes}% + 2px)`,
                    '--hue': hue(lesson.sectionId),
                  } as CSSProperties}
                  onClick={() => setSelectedId(lesson.id)}
                  onDragStart={e => {
                    e.dataTransfer.setData('text/plain', lesson.id)
                    e.dataTransfer.effectAllowed = 'move'
                    // Chrome cancels the drag if the page changes under it right away.
                    setTimeout(() => setDraggedId(lesson.id))
                  }}
                  onDragEnd={() => setDraggedId(undefined)}>
                  <strong>{sectionOf(lesson).name}</strong>
                  {details.map(v => (
                    <span key={v}>{namesOf(lesson, v)}</span>
                  ))}
                  {lesson.pinned && <i role="img" aria-label={t('Sabit', 'Pinned')} title={t('Sabit: yeniden çözünce yerinde kalır', 'Pinned: stays in place when solving again')}>📌</i>}
                </button>
              )
            }))}
          </div>
        </div>
      </section>

      <aside>
        {selected && (
          <section className="details" aria-label={t('Seçili ders', 'Selected lesson')}>
            <div className="title">
              <h2>{sectionOf(selected).name}</h2>
              <button className="quiet" onClick={() => setSelectedId(undefined)}>{t('Kapat', 'Close')}</button>
            </div>
            <p>
              {names.teacher.get(sectionOf(selected).teacherId)}<br />
              {selected.groupIds.map(id => names.group.get(id)).join(', ')} {t(`(${selected.studentCount} öğrenci)`, `(${count(selected.studentCount, 'student')})`)}
            </p>
            <Place key={selected.id} {...{ input, timetable, locked, onMove }} lesson={selected} />
            {[...(problemsByLesson.get(selected.id) ?? [])].map(rule => (
              <p key={rule} className="warning">{RULES[rule] ?? rule}</p>
            ))}
          </section>
        )}
        <section className="quality" aria-label={t('Programın durumu', 'State of the timetable')}>
          <h2 className={timetable.valid ? 'ok' : 'warning'}>
            {timetable.valid ? t('Bütün zorunlu kurallara uyuyor', 'Follows all mandatory rules')
              : timetable.missing ? t(`${timetable.missing} dersin yeri henüz belli değil`, `${count(timetable.missing, 'lesson')} without a place yet`) : t('Zorunlu kural ihlali var', 'Mandatory rules are broken')}
          </h2>
          <ul className="violations">
            {timetable.violations.slice(0, 20).map((v, i) => (
              <li key={i}>
                <button onClick={() => show(timetable.lessons.find(l => l.id === v.lessonIds[0])!)}>
                  <strong>{RULES[v.rule] ?? v.rule}</strong>
                  {v.detail ?? [...new Set(v.lessonIds.map(id => sectionOf(timetable.lessons.find(l => l.id === id)!).name))].join(t(' ve ', ' and '))}
                </button>
              </li>
            ))}
            {timetable.violations.length > 20 && <li>{t(`ve ${timetable.violations.length - 20} ihlal daha`, `and ${timetable.violations.length - 20} more`)}</li>}
          </ul>
          {!timetable.valid && !locked && !diagnosis.obstacles.length && (
            <div className="hint">
              <p>
                {t('Verilerde kesin bir engel görünmüyor. “Az değiştirerek iyileştir” ile düzeltmeyi dene; olmazsa süreyi uzat ya da baştan oluştur.', 'Nothing in the data rules out a solution. Try “Improve with few changes”; if that does not help, allow more time or start afresh.')}
              </p>
              {diagnosis.tightest.length > 0 && (
                <>
                  <p>{t('Yine olmuyorsa en sıkışık yerleri rahatlat:', 'If it still fails, ease the tightest spots:')}</p>
                  <ul>{diagnosis.tightest.map(l => <li key={l.name}>{t(`${l.name}: ${l.available} saatin ${l.needed} saati dolu`, `${l.name}: ${l.needed} of ${count(l.available, 'hour')} taken`)}</li>)}</ul>
                </>
              )}
            </div>
          )}
          {timetable.costs.some(c => c.soft > 0 || c.rule === 'Student gaps') && (
            <>
              <h3>{t('İyileştirilebilecekler', 'What could be better')}</h3>
              <table>
                <tbody>
                  {timetable.costs.filter(c => c.soft > 0 || c.rule === 'Student gaps').map(c => (
                    <tr key={c.rule} className={c.hard ? 'warning' : ''}>
                      <th scope="row">{RULES[c.rule] ?? c.rule}</th>
                      <td>{c.hard ? t('zorunlu', 'mandatory') : `−${c.soft}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint">{t('Sayılar ceza puanıdır; küçük olan daha iyidir.', 'The numbers are penalty points; fewer is better.')}</p>
            </>
          )}
          {!selected && <p className="hint">{phone ? t('Taşımak için derse dokun.', 'Tap a lesson to move it.') : t('Taşımak için bir dersi sürükle ya da üzerine tıkla.', 'Drag a lesson to move it, or click it.')}{' '}{t('Taşınan ders sabitlenir.', 'A moved lesson is pinned.')}</p>}
        </section>
      </aside>
    </div>
  )
}

/** The same as dragging, for keyboards, touch screens and choosing the room. */
function Place({ lesson, input, timetable, locked, onMove }: Omit<Props, 'diagnosis' | 'alternatives'> & { lesson: Lesson }) {
  const { grid } = input
  const section = input.sections.find(s => s.id === lesson.sectionId)!
  const rooms = suitableRooms(input.rooms, section, lesson.studentCount)
  const current = input.rooms.find(r => r.id === lesson.roomId)!
  const roomOptions = rooms.includes(current) ? rooms : [current, ...rooms]
  const place = { lessonId: lesson.id, day: lesson.day, period: lesson.period, roomId: lesson.roomId }
  return (
    <>
      <label>
        {t('Zaman', 'Time')}
        <select disabled={locked} value={`${lesson.day}-${lesson.period}`} onChange={e => {
          const [day, period] = e.target.value.split('-') as [Day, string]
          onMove({ ...place, day, period: +period, roomId: roomFor(input, timetable, lesson, day, +period) }, true)
        }}>
          {grid.days.map(day => (
            <optgroup key={day} label={DAYS[day]}>
              {grid.periods.map((_, p) => {
                const broken = brokenRules(input, timetable, lesson, day, p, roomFor(input, timetable, lesson, day, p))
                const here = day === lesson.day && p === lesson.period
                return (
                  <option key={p} value={`${day}-${p}`} disabled={!here && broken.includes('Block fits day')}>
                    {DAYS[day]} {span(grid, p, lesson.duration)}{broken.length ? t(' (çakışıyor)', ' (clashes)') : ''}
                  </option>
                )
              })}
            </optgroup>
          ))}
        </select>
      </label>
      <label>
        {t('Mekân', 'Room')}
        <select disabled={locked} value={lesson.roomId} onChange={e => onMove({ ...place, roomId: e.target.value }, true)}>
          {roomOptions.map(r => (
            <option key={r.id} value={r.id}>
              {r.name}{brokenRules(input, timetable, lesson, lesson.day, lesson.period, r.id).includes('Room conflict') ? t(' (dolu)', ' (taken)') : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" disabled={locked} checked={lesson.pinned} onChange={e => onMove(place, e.target.checked)} />
        {t('Sabit: yeniden çözünce yerinde kalsın', 'Pinned: keep in place when solving again')}
      </label>
    </>
  )
}
