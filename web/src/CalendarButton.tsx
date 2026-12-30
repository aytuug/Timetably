import { useRef, useState } from 'react'
import { calendarFile, calendarZip, MOST_TERM_DAYS, termProblem, type CalendarEvent, type Term } from './calendar'
import { download } from './files'
import { count, t } from './language'

const KEY = 'timetably-term'
const NO_TERM: Term = { from: '', to: '', breakFrom: '', breakTo: '' }

/** The dates entered last time, as they are the same for everybody. */
function lastTerm(): Term {
  try {
    const found = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
    const date = (value: unknown) => (typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && !isNaN(Date.parse(value)) ? value : '')
    return { from: date(found.from), to: date(found.to), breakFrom: date(found.breakFrom), breakTo: date(found.breakTo) }
  } catch {
    return NO_TERM
  }
}

const PROBLEMS = {
  missing: '',
  order: t('Son gün ilk günden önce olamaz.', 'The last day cannot be before the first.'),
  long: t(`Dönem en çok ${MOST_TERM_DAYS} gün olabilir.`, `A term can have at most ${MOST_TERM_DAYS} days.`),
  break: t('Ara tatilin iki tarihini de sırasıyla gir ya da ikisini de boş bırak.', 'Enter both dates of the break in order, or leave both empty.'),
}

/** Downloads lessons or exams for the calendar on a phone or computer. */
export function CalendarButton({ valid, plan, weekly, owner, owners, all, events }: {
  valid: boolean
  /** Name of the plan. */
  plan: string
  /** Lessons repeat every week, so it takes the dates of the term to put them in a calendar. */
  weekly: boolean
  owner?: string
  /** Those with anything in their calendar. */
  owners: [id: string, name: string][]
  /** What the owners are called together. */
  all: string
  events: (id: string, term: Term) => CalendarEvent[]
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [term, setTerm] = useState(lastTerm)
  const shown = owners.find(([id]) => id === owner)
  const problem = weekly ? termProblem(term) : undefined

  function save(chosen: typeof owners, together: boolean) {
    if (weekly) {
      try {
        localStorage.setItem(KEY, JSON.stringify(term))
      } catch {
        // Then they have to be entered again next time.
      }
    }
    const files = chosen.map(([id, name]) => ({ name, content: calendarFile(`${name} · ${plan}`, events(id, term)) }))
    if (together) download(`${plan} - ${all}`, calendarZip(files), 'zip')
    else download(`${files[0].name} - ${plan}`, files[0].content, 'ics')
    dialog.current!.close()
  }

  const day = (key: keyof Term, label: string) => (
    <label className="field">{label}<input type="date" value={term[key]} onChange={e => setTerm({ ...term, [key]: e.target.value })} /></label>
  )

  return (
    <>
      <button onClick={() => dialog.current!.showModal()}>{t('Takvime ekle', 'Add to calendar')}</button>
      <dialog ref={dialog} className="settings" aria-label={t('Takvime ekle', 'Add to calendar')} onClick={e => {
        if (e.target === dialog.current) dialog.current.close()
      }}>
        <div>
          <h2>{t('Takvime ekle', 'Add to calendar')}</h2>
          {!valid && <p className="warning">{t('Bu program henüz bütün zorunlu kurallara uymuyor.', 'This timetable does not follow all mandatory rules yet.')}</p>}
          {weekly && (
            <>
              <div className="dates">
                {day('from', t('Derslerin ilk günü', 'First day of lessons'))}
                {day('to', t('Derslerin son günü', 'Last day of lessons'))}
                {day('breakFrom', t('Ara tatil başlangıcı (varsa)', 'Break from (if any)'))}
                {day('breakTo', t('Ara tatil sonu', 'Break until'))}
              </div>
              {problem && PROBLEMS[problem] && <p className="warning">{PROBLEMS[problem]}</p>}
            </>
          )}
          {shown && <button className="primary" disabled={!!problem} onClick={() => save([shown], false)}>{t(`Yalnızca ${shown[1]}`, `Only ${shown[1]}`)}</button>}
          <button disabled={!!problem || !owners.length} onClick={() => save(owners, true)}>{t(`${all} (${owners.length} takvim, zip)`, `${all} (${count(owners.length, 'calendar')}, zip)`)}</button>
          <p className="hint">{t(
            'iPhone ve Mac’te inen dosyayı aç. Google Takvim’de bilgisayardan calendar.google.com → Ayarlar → İçe aktar yolunu izle; telefonunda da görünür. Program değişirse takvim kendiliğinden güncellenmez, dosyayı yeniden ekle.',
            'On an iPhone or Mac, open the downloaded file. For Google Calendar, use a computer: calendar.google.com → Settings → Import; it then shows on your phone too. The calendar does not follow later changes to the timetable; add the file again.',
          )}</p>
          <button className="quiet" onClick={() => dialog.current!.close()}>{t('Vazgeç', 'Cancel')}</button>
        </div>
      </dialog>
    </>
  )
}
