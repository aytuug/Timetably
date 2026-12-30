import { useRef, useState } from 'react'
import { allAlternatives, compare, EMPHASES, MOST_ALTERNATIVES, openName, type Emphasis, type Summary } from './alternatives'
import { t } from './language'
import type { Plan } from './plan'

const ROWS: Record<keyof Summary['counts'], string> = {
  broken: t('Zorunlu kural ihlali', 'Mandatory rules broken'),
  studentGaps: t('Öğrenci başına boş saat', 'Free hours per student'),
  teacherGaps: t('Öğretmenlerin boş saati (toplam)', 'Free hours of teachers (total)'),
  teacherDays: t('Öğretmen başına okula gelinen gün', 'Days at school per teacher'),
  sameDay: t('Aynı güne iki kez gelen ders', 'Lessons twice on one day'),
  otherRoom: t('Tercih ettiği mekânda olmayan ders', 'Lessons outside their preferred room'),
}

type Props = {
  plan: Plan
  locked: boolean
  seconds: number
  onOpen: (name: string) => void
  onRemove: (name: string) => void
  onCreate: (emphasis: Emphasis) => void
}

/** Switches between several timetables for the same data, compares them and makes new ones. */
export function Alternatives({ plan, locked, seconds, onOpen, onRemove, onCreate }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [comparing, setComparing] = useState(false)
  const all = allAlternatives(plan)
  const open = openName(plan)
  return (
    <>
      <dialog ref={dialog} className="settings wide" aria-label={t('Alternatifler', 'Alternatives')} onClose={() => setComparing(false)} onClick={e => {
        if (e.target === dialog.current) dialog.current.close()
      }}>
        {comparing && (
          <Comparison {...{ plan, locked, seconds, onRemove }} onClose={() => dialog.current!.close()}
            onOpen={name => { dialog.current!.close(); onOpen(name) }} onCreate={emphasis => { dialog.current!.close(); onCreate(emphasis) }} />
        )}
      </dialog>
      <button className="alternatives" onClick={() => { setComparing(true); dialog.current!.showModal() }}>{t('Alternatifler', 'Alternatives')}</button>
      {all.length > 1 && (
        <div role="group" className="letters" aria-label={t('Açık alternatif', 'Open alternative')}>
          {all.map(({ name }) => (
            <button key={name} disabled={locked} aria-pressed={name === open} aria-label={t(`Alternatif ${name}`, `Alternative ${name}`)} onClick={() => onOpen(name)}>{name}</button>
          ))}
        </div>
      )}
    </>
  )
}

function Comparison({ plan, locked, seconds, onOpen, onRemove, onCreate, onClose }: Props & { onClose: () => void }) {
  const [emphasis, setEmphasis] = useState<Emphasis>('none')
  const summaries = compare(plan)
  const open = openName(plan)
  const text = (n: number) => n.toLocaleString(t('tr', 'en-GB'), { maximumFractionDigits: 1 })
  const full = summaries.length >= MOST_ALTERNATIVES
  return (
    <div>
      <h2>{t('Alternatifler', 'Alternatives')}</h2>
      {summaries.length > 1 ? (
        <>
          <div className="scroll">
            <table className="comparison">
              <thead>
                <tr><td />{summaries.map(s => <th key={s.name} scope="col">{s.name}{s.name === open && <span>{t('açık', 'open')}</span>}</th>)}</tr>
              </thead>
              <tbody>
                {(Object.keys(ROWS) as (keyof typeof ROWS)[]).map(row => {
                  const shown = summaries.map(s => text(s.counts[row]))
                  const least = text(Math.min(...summaries.map(s => s.counts[row])))
                  const same = shown.every(x => x === least)
                  return (
                    <tr key={row}>
                      <th scope="row">{ROWS[row]}</th>
                      {shown.map((x, i) => <td key={summaries[i].name} className={!same && x === least ? 'best' : ''}>{x}</td>)}
                    </tr>
                  )
                })}
                <tr>
                  <th scope="row">{t('Açık olandan farklı saatteki ders', 'Lessons at another time than in the open one')}</th>
                  {summaries.map(s => <td key={s.name}>{s.name === open ? '–' : s.different}</td>)}
                </tr>
                <tr>
                  <td />
                  {summaries.map(s => (
                    <td key={s.name}>
                      {s.name !== open && (
                        <>
                          <button disabled={locked} aria-label={t(`${s.name} alternatifini aç`, `Open ${s.name}`)} onClick={() => onOpen(s.name)}>{t('Aç', 'Open')}</button>
                          <button disabled={locked} className="quiet" aria-label={t(`${s.name} alternatifini sil`, `Delete ${s.name}`)} onClick={() => onRemove(s.name)}>{t('Sil', 'Delete')}</button>
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="hint">{t('Küçük sayı daha iyidir; satırın en iyisi renklidir. Excel, yazdırma ve takvim açık olan alternatifi kullanır.', 'Smaller numbers are better; the best in each row is coloured. Excel, printing and the calendar use the open alternative.')}</p>
        </>
      ) : (
        <p>{t('Aynı verilerle başka programlar oluşturup karşılaştırabilirsin. Şu anki program A olarak saklanır.', 'Make other timetables from the same data and compare them. The current one is kept as A.')}</p>
      )}
      <label className="field">{t('Yenisinde öncelik', 'Priority of the new one')}
        <select value={emphasis} onChange={e => setEmphasis(e.target.value as Emphasis)}>
          {Object.entries(EMPHASES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <button className="primary" disabled={locked || full} onClick={() => onCreate(emphasis)}>{t(`Yeni alternatif oluştur (${seconds} sn)`, `Make a new alternative (${seconds} s)`)}</button>
      <p className="hint">{full
        ? t(`En çok ${MOST_ALTERNATIVES} alternatif saklanır. Yenisi için birini sil.`, `At most ${MOST_ALTERNATIVES} alternatives are kept. Delete one to make another.`)
        : t('Sabitlediğin dersler yeni alternatifte de yerinde kalır.', 'Lessons you pinned stay in place in the new one too.')}</p>
      <button className="quiet" onClick={onClose}>{t('Kapat', 'Close')}</button>
    </div>
  )
}
