import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { count, t } from './language'
import { createPortal, flushSync } from 'react-dom'
import { DAYS } from './labels'
import { stretchesOf, time } from './logic'
import type { Lesson, PlanInput } from './types'

type Owner = [id: string, name: string]

/** Prints one page or several for each owner. Browsers also offer to save the pages as a PDF file. */
export function PrintButton({ valid, owner, owners, all, page }: {
  valid: boolean
  /** The one on the screen. */
  owner?: string
  /** Those with anything to print. */
  owners: Owner[]
  /** What the owners are called together. */
  all: string
  page: (id: string, name: string) => ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pages, setPages] = useState<Owner[]>([])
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
          {!valid && <p className="warning">{t('Bu program henüz bütün zorunlu kurallara uymuyor.', 'This timetable does not follow all mandatory rules yet.')}</p>}
          {shown && <button className="primary" onClick={() => print([shown])}>{t(`Yalnızca ${shown[1]}`, `Only ${shown[1]}`)}</button>}
          <button onClick={() => print(owners)}>{t(`${all} (${owners.length} sayfa)`, `${all} (${count(owners.length, 'page')})`)}</button>
          <p className="hint">{t('PDF için açılan pencerede yazıcı yerine “PDF olarak kaydet”i seç.', 'For a PDF, choose “Save as PDF” instead of a printer in the window that opens.')}</p>
          <button className="quiet" onClick={() => dialog.current!.close()}>{t('Vazgeç', 'Cancel')}</button>
        </div>
      </dialog>
      {pages.length > 0 && createPortal(
        <div className="printout">
          {pages.map(([id, name]) => <Fragment key={id}>{page(id, name)}</Fragment>)}
        </div>,
        document.body,
      )}
    </>
  )
}

/** Offers several stacks of pages, which are only made when they are printed. */
export function Printer({ label, title, hint, choices }: { label: string; title: string; hint: string; choices: [label: string, pages: () => ReactNode][] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pages, setPages] = useState<ReactNode>()
  return (
    <>
      <button onClick={() => dialog.current!.showModal()}>{label}</button>
      <dialog ref={dialog} className="settings" aria-label={title} onClick={e => {
        if (e.target === dialog.current) dialog.current.close()
      }}>
        <div>
          <h2>{title}</h2>
          <p className="hint">{hint}</p>
          {choices.map(([name, make], i) => (
            <button key={name} className={i ? '' : 'primary'} onClick={() => {
              dialog.current!.close()
              addEventListener('afterprint', () => setPages(undefined), { once: true })
              flushSync(() => setPages(make()))
              window.print()
            }}>{name}</button>
          ))}
          <button className="quiet" onClick={() => dialog.current!.close()}>{t('Vazgeç', 'Cancel')}</button>
        </div>
      </dialog>
      {pages && createPortal(<div className="printout">{pages}</div>, document.body)}
    </>
  )
}

/** Prints one page at once, without asking anything. */
export function PrintNow({ label, page }: { label: string; page: ReactNode }) {
  const [printing, setPrinting] = useState(false)
  return (
    <>
      <button onClick={() => {
        addEventListener('afterprint', () => setPrinting(false), { once: true })
        flushSync(() => setPrinting(true))
        window.print()
      }}>{label}</button>
      {printing && createPortal(<div className="printout">{page}</div>, document.body)}
    </>
  )
}

export function Week({ input, name, lessons, linesOf }: {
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
