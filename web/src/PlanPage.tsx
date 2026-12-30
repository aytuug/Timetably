import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { writeBackup } from './backup'
import { DataTab } from './DataTab'
import { diagnose, type Diagnosis } from './diagnose'
import { download } from './files'
import { errorText } from './labels'
import { missing, withoutLeftovers } from './logic'
import { carryOver, timetableOf, withMove, type Plan } from './plan'
import { Status } from './PlanList'
import { usePhone } from './media'
import { DURATIONS, loadSettings, saveSettings } from './settings'
import { SettingsButton } from './SettingsButton'
import { startSolving } from './solver/run'
import { ChangedElsewhereError, loadPlan, savePlan } from './store'
import { TimetableTab } from './TimetableTab'
import type { PlanInput } from './types'

const UNDO_STEPS = 50

export function PlanPage({ id }: { id: string }) {
  const [plan, setPlan] = useState<Plan>()
  /** Unsaved changes to the input; kept here so that they survive switching tabs. */
  const [draft, setDraft] = useState<PlanInput>()
  const [past, setPast] = useState<Plan[]>([])
  const [tab, setTab] = useState<'timetable' | 'data'>('timetable')
  const [seconds, setSeconds] = useState(() => loadSettings().seconds)
  const [error, setError] = useState<string>()
  const [solvingSince, setSolvingSince] = useState<number>()
  const phone = usePhone()
  /** Ends the current run and saves what it found. */
  const finish = useRef<() => void>(undefined)
  /** Saves follow one another, each based on the outcome of the one before. */
  const saved = useRef<Promise<Plan | undefined>>(undefined)

  useEffect(() => {
    saved.current = loadPlan(id).then(
      loaded => {
        if (!loaded) setError('Bu plan bu tarayıcıda yok. Silinmiş ya da başka bir tarayıcıda oluşturulmuş olabilir.')
        else {
          setPlan(loaded)
          if (!loaded.input.sections.length) setTab('data')
        }
        return loaded
      },
      e => {
        setError(errorText(e))
        return undefined
      },
    )
    return () => finish.current?.()
  }, [id])

  const timetable = useMemo(() => plan && timetableOf(plan), [plan])
  const input = plan?.input
  const diagnosis = useMemo(() => input && diagnose(input), [input])
  const solving = solvingSince !== undefined

  useEffect(() => {
    if (plan) document.title = `${plan.input.name} · Timetably`
  }, [plan])

  useEffect(() => {
    if (!draft && !solving) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [draft, solving])

  function save(next: Plan) {
    saved.current = saved.current!.then(async last => {
      try {
        return await savePlan({ ...next, updatedAt: last!.updatedAt })
      } catch (e) {
        setError(errorText(e))
        if (!(e instanceof ChangedElsewhereError)) return last
        const current = await loadPlan(id)
        setPlan(current)
        setPast([])
        return current
      }
    })
  }

  /** Shows and saves a change, and remembers what was there before. */
  function commit(before: Plan, next: Plan) {
    setError(undefined)
    setPast(steps => [...steps, before].slice(-UNDO_STEPS))
    setPlan(next)
    save(next)
  }

  function undo() {
    const previous = past.at(-1)!
    setError(undefined)
    setPast(past.slice(0, -1))
    setPlan(previous)
    save(previous)
  }

  function start(before: Plan, repair: boolean) {
    setError(undefined)
    setTab('timetable')
    setSolvingSince(Date.now())
    let found: Plan | undefined
    const stop = startSolving({
      input: before.input,
      current: repair ? before.lessons : undefined,
      milliseconds: seconds * 1000,
      onBetter: lessons => {
        found = { ...before, lessons }
        setPlan(found)
      },
      onDone: () => finish.current?.(),
      onError: e => {
        finish.current?.()
        setError(errorText(e, before.input))
      },
    })
    finish.current = () => {
      finish.current = undefined
      stop()
      setSolvingSince(undefined)
      if (found) commit(before, found)
    }
  }

  if (!plan) {
    return (
      <main className="list">
        {error ? <p className="error" role="alert">{error}</p> : <p>Yükleniyor…</p>}
        <a href="#/">Tüm planlar</a>
      </main>
    )
  }

  const problems = draft ? missing(draft) : []
  const saveDraft = () => {
    // Pins are set on the timetable, possibly after this draft was begun.
    const input = withoutLeftovers({ ...draft!, name: draft!.name.trim(), pins: plan.input.pins })
    commit(plan, { ...plan, input, lessons: carryOver(input, plan.lessons) })
    setDraft(undefined)
  }
  const duration = (
    <select aria-label="Çözme süresi" value={seconds} onChange={e => setSeconds(saveSettings({ seconds: +e.target.value }).seconds)}>
      {Object.entries(DURATIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  )
  const cannotStart = !!draft || !plan.input.sections.length

  const startAfresh = timetable && (
    <button disabled={cannotStart} title={draft ? 'Önce verileri kaydet' : 'Sabit dersler dışında her şeyi yeniden dizer.'}
      onClick={() => start(plan, false)}>Baştan oluştur</button>
  )
  const toExcel = timetable && (
    <button onClick={async () =>
      download(plan.input.name, (await import('./excel/timetable')).timetableWorkbook(plan.input, timetable))}>
      Excel indir
    </button>
  )

  return (
    <div className="plan">
      <header className="bar">
        <a href="#/" onClick={e => {
          if (draft && !confirm('Kaydedilmemiş değişiklikler silinsin mi?')) e.preventDefault()
        }}>{phone ? '‹ Planlar' : 'Tüm planlar'}</a>
        <h1>{plan.input.name}</h1>
        <Status timetable={timetable} solving={solving} />
        <nav>
          <button aria-current={tab === 'timetable'} onClick={() => setTab('timetable')}>Program</button>
          <button aria-current={tab === 'data'} onClick={() => setTab('data')}>Veriler{draft && ' •'}</button>
        </nav>
        <SettingsButton />
        {!(phone && draft) && <div className="actions toolbar">
          {solving ? (
            <>
              <Countdown since={solvingSince} seconds={seconds} />
              <button onClick={() => finish.current?.()}>Durdur</button>
            </>
          ) : (
            <>
              {past.length > 0 && !draft && <button onClick={undo}>Geri al</button>}
              {!phone && duration}
              {!phone && startAfresh}
              <button className="primary" disabled={cannotStart}
                title={draft ? 'Önce verileri kaydet' : timetable && 'Olabildiğince az dersi taşıyarak düzeltir.'}
                onClick={() => start(plan, !!timetable)}>
                {timetable ? 'Az değiştirerek iyileştir' : 'Program oluştur'}
              </button>
              {!phone && toExcel}
              {phone && (
                <More>
                  <label className="field">Çözme süresi{duration}</label>
                  {startAfresh}
                  {toExcel}
                </More>
              )}
            </>
          )}
        </div>}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {!draft && diagnosis!.obstacles.length > 0 && <Obstacles diagnosis={diagnosis!} />}

      {tab === 'data' ? (
        <>
          <DataTab saved={plan.input} input={draft ?? plan.input} onChange={setDraft} disabled={solving} guided={!timetable}
            onBackup={() => download(`${plan.input.name} - Yedek`, writeBackup([plan]), 'json')} />
          {draft && (
            <div className="savebar">
              {problems.length > 0 && (
                <ul>
                  {problems.slice(0, 4).map(p => <li key={p}>{p}</li>)}
                  {problems.length > 4 && <li>ve {problems.length - 4} eksik daha</li>}
                </ul>
              )}
              <button onClick={() => setDraft(undefined)}>Vazgeç</button>
              <button className="primary" disabled={solving || problems.length > 0} onClick={saveDraft}>Kaydet</button>
            </div>
          )}
        </>
      ) : timetable ? (
        <TimetableTab input={plan.input} timetable={timetable} locked={solving} diagnosis={diagnosis!}
          onMove={(place, pinned) => commit(plan, withMove(plan, place, pinned))} />
      ) : (
        <p className="empty">
          {solving ? 'İlk program hazırlanıyor…' : plan.input.sections.length
            ? 'Henüz program yok. “Program oluştur” ile başla.'
            : 'Önce Veriler sekmesinden öğretmen, mekân, grup ve ders ekle.'}
        </p>
      )}
    </div>
  )
}

/** A menu for what does not fit on a small screen. */
function More({ children }: { children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: Event) => {
      if (!menu.current?.contains(e.target as Node) || (e as KeyboardEvent).key === 'Escape') menu.current?.removeAttribute('open')
    }
    addEventListener('pointerdown', close)
    addEventListener('keydown', close)
    return () => {
      removeEventListener('pointerdown', close)
      removeEventListener('keydown', close)
    }
  }, [])
  return (
    <details ref={menu} className="more">
      <summary>Diğer</summary>
      <div onClick={e => (e.target as Element).closest('button') && menu.current?.removeAttribute('open')}>{children}</div>
    </details>
  )
}

const SHOWN = 6

function Obstacles({ diagnosis: { obstacles } }: { diagnosis: Diagnosis }) {
  return (
    <section className="obstacles" aria-label="Neden çözüm yok?">
      <h2>Bu verilerle kurallara tam uyan bir program yok</h2>
      <ul>
        {obstacles.slice(0, SHOWN).map(o => <li key={o.problem}>{o.problem} <span>{o.fix}</span></li>)}
        {obstacles.length > SHOWN && <li>ve {obstacles.length - SHOWN} neden daha</li>}
      </ul>
    </section>
  )
}

function Countdown({ since, seconds }: { since: number; seconds: number }) {
  const [now, setNow] = useState(since)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  const left = Math.max(0, Math.ceil(seconds - (now - since) / 1000))
  return (
    <label className="countdown">
      <progress max={seconds * 1000} value={now - since} />
      {left >= 60 ? `${Math.ceil(left / 60)} dk` : `${left} sn`} kaldı
    </label>
  )
}
