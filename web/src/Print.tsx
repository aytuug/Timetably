import { useRef, useState, type CSSProperties } from 'react'
import { count, t } from './language'
import { createPortal, flushSync } from 'react-dom'
import { DAYS } from './labels'
import { stretchesOf, time } from './logic'
import type { Lesson, PlanInput, Timetable } from './types'

type Owner = [id: string, name: string]

/** Prints one week per page. Browsers also offer to save the pages as a PDF file. */
export function PrintButton({ input, timetable, owner, owners, all, lessonsOf, linesOf }: {
  input: PlanInput
  timetable: Timetable
  owner?: string
  owners: Owner[]
  /** What the owners are called together. */
  all: string
  lessonsOf: (ownerId: string) => Lesson[]
  linesOf: (lesson: Lesson) => string[]
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pages, setPages] = useState<Owner[]>([])
  const busy = owners.filter(([id]) => lessonsOf(id).length)
  const shown = owners.find(([id]) => id === owner)

  function print(chosen: Owner[]) {
    dialog.current!.close()
    addEventListener('afterprint', () => setPages([]), { once: true })
    // The pages have to be there before the browser takes its picture of them.
    flushSync(() => setPages(chosen))
    window.print()
  }

  return (
    <>
      <button onClick={() => dialog.current!.showModal()}>{t('Yazdır / PDF', 'Print / PDF')}</button>
      <dialog ref={dialog} className="settings" aria-label={t('Yazdır ya da PDF olarak kaydet', 'Print or save as PDF')} onClick={e => {
        if (e.target === dialog.current) dialog.current.close()
      }}>
        <div>
          <h2>{t('Yazdır ya da PDF olarak kaydet', 'Print or save as PDF')}</h2>
          {(!timetable.valid || timetable.missing > 0) && <p className="warning">{t('Bu program henüz bütün zorunlu kurallara uymuyor.', 'This timetable does not follow all mandatory rules yet.')}</p>}
          {shown && <button className="primary" onClick={() => print([shown])}>{t(`Yalnızca ${shown[1]}`, `Only ${shown[1]}`)}</button>}
          <button onClick={() => print(busy)}>{t(`${all} (${busy.length} sayfa)`, `${all} (${count(busy.length, 'page')})`)}</button>
          <p className="hint">{t('PDF için açılan pencerede yazıcı yerine “PDF olarak kaydet”i seç.', 'For a PDF, choose “Save as PDF” instead of a printer in the window that opens.')}</p>
          <button className="quiet" onClick={() => dialog.current!.close()}>{t('Vazgeç', 'Cancel')}</button>
        </div>
      </dialog>
      {pages.length > 0 && createPortal(
        <div className="printout">
          {pages.map(([id, name]) => <Week key={id} {...{ input, name, linesOf }} lessons={lessonsOf(id)} />)}
        </div>,
        document.body,
      )}
    </>
  )
}

function Week({ input, name, lessons, linesOf }: {
  input: PlanInput
  name: string
  lessons: Lesson[]
  linesOf: (lesson: Lesson) => string[]
}) {
  const { days, periods, breakAfter } = input.grid
  const byDay = days.map(day => stretchesOf(lessons, day, periods.length))
  return (
    <section className="sheet" style={{ '--periods': periods.length } as CSSProperties}>
      <header><h1>{name}</h1><p>{input.name}</p></header>
      <table>
        <thead><tr><th />{days.map(day => <th key={day}>{DAYS[day]}</th>)}</tr></thead>
        <tbody>
          {periods.map((period, p) => (
            <tr key={p} className={breakAfter.includes(p - 1) ? 'after-break' : ''}>
              <th scope="row">{time(period.start)}<br />{time(period.end)}</th>
              {byDay.map((stretches, d) => {
                const stretch = stretches.find(s => s.from === p)
                return stretch && (
                  <td key={d} rowSpan={stretch.to - stretch.from}>
                    {stretch.lessons.map(l => {
                      const [title, ...lines] = linesOf(l)
                      return <div key={l.id}><strong>{title}</strong>{lines.map((line, i) => <span key={i}>{line}</span>)}</div>
                    })}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
