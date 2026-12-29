import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type Pin, type Plan, type PlanInput, type Timetable } from './api'
import { DataTab } from './DataTab'
import { errorText } from './labels'
import { missing, withoutLeftovers } from './logic'
import { Status } from './PlanList'
import { TimetableTab } from './TimetableTab'

export function PlanPage({ id }: { id: string }) {
  const [plan, setPlan] = useState<Plan>()
  const [timetable, setTimetable] = useState<Timetable>()
  /** Unsaved changes to the input; kept here so that they survive switching tabs. */
  const [draft, setDraft] = useState<PlanInput>()
  const [tab, setTab] = useState<'timetable' | 'data'>()
  const [seconds, setSeconds] = useState(30)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const shown = useRef('')

  const load = useCallback(async () => {
    const loaded = await api.get(id)
    if (loaded.summary.score === null) setTimetable(undefined)
    else if (shown.current !== loaded.summary.updatedAt) setTimetable(await api.timetable(id))
    shown.current = loaded.summary.updatedAt
    setPlan(loaded)
    return loaded
  }, [id])

  useEffect(() => {
    load().then(
      loaded => setTab(loaded.input.sections.length ? 'timetable' : 'data'),
      e => setError(errorText(e)),
    )
  }, [load])

  const solving = plan?.summary.status === 'SOLVING'
  useEffect(() => {
    if (!solving) return
    let timer: number
    let active = true
    const poll = async () => {
      try {
        await load()
        if (active) setError(undefined)
      } catch (e) {
        if (active) setError(errorText(e))
      }
      if (active) timer = setTimeout(poll, 1000)
    }
    timer = setTimeout(poll, 1000)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [solving, load])

  useEffect(() => {
    if (plan) document.title = `${plan.summary.name} · Ders Programı`
  }, [plan])

  useEffect(() => {
    if (!draft) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [draft])

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
      await load()
    } catch (e) {
      setError(errorText(e, plan?.input))
      if (e instanceof ApiError && (e.code === 'CHANGED' || e.code === 'SOLVING')) await load().catch(() => {})
    } finally {
      setBusy(false)
    }
  }

  if (!plan || !tab) {
    return (
      <main className="list">
        {error ? <p className="error" role="alert">{error}</p> : <p>Yükleniyor…</p>}
        <a href="#/">Tüm planlar</a>
      </main>
    )
  }

  const problems = draft ? missing(draft) : []
  const save = () =>
    run(async () => {
      // Pins are set on the timetable, possibly after this draft was begun.
      setPlan(await api.save(id, withoutLeftovers({ ...draft!, pins: plan.input.pins })))
      setDraft(undefined)
    })

  return (
    <div className="plan">
      <header className="bar">
        <a href="#/" onClick={e => {
          if (draft && !confirm('Kaydedilmemiş değişiklikler silinsin mi?')) e.preventDefault()
        }}>Tüm planlar</a>
        <h1>{plan.summary.name}</h1>
        <Status summary={plan.summary} />
        <nav>
          <button aria-current={tab === 'timetable'} onClick={() => setTab('timetable')}>Program</button>
          <button aria-current={tab === 'data'} onClick={() => setTab('data')}>Veriler{draft && ' •'}</button>
        </nav>
        <div className="actions">
          {solving ? (
            <button onClick={() => run(() => api.stop(id))} disabled={busy}>Durdur</button>
          ) : (
            <>
              <select aria-label="Çözme süresi" value={seconds} onChange={e => setSeconds(+e.target.value)}>
                <option value={10}>10 saniye</option>
                <option value={30}>30 saniye</option>
                <option value={120}>2 dakika</option>
                <option value={600}>10 dakika</option>
              </select>
              <button className="primary" disabled={busy || !!draft} title={draft && 'Önce verileri kaydet'}
                onClick={() => run(async () => {
                  await api.solve(id, seconds)
                  setTab('timetable')
                })}>
                {timetable ? 'İyileştir' : 'Program oluştur'}
              </button>
            </>
          )}
          {timetable && <a className="button" href={api.excelUrl(id)} download>Excel indir</a>}
        </div>
      </header>
      {plan.summary.status === 'FAILED' && !error && (
        <p className="error" role="alert">Son çözüm yarıda kaldı. Tekrar başlatabilirsin.</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      {tab === 'data' ? (
        <>
          <DataTab planId={id} input={draft ?? plan.input} onChange={setDraft} disabled={solving || busy} />
          {draft && (
            <div className="savebar">
              {problems.length > 0 && (
                <ul>
                  {problems.slice(0, 4).map(p => <li key={p}>{p}</li>)}
                  {problems.length > 4 && <li>ve {problems.length - 4} eksik daha</li>}
                </ul>
              )}
              <button onClick={() => setDraft(undefined)}>Vazgeç</button>
              <button className="primary" disabled={busy || solving || problems.length > 0} onClick={save}>Kaydet</button>
            </div>
          )}
        </>
      ) : timetable ? (
        <TimetableTab input={plan.input} timetable={timetable} locked={solving || busy}
          onMove={(place: Pin, pinned: boolean) =>
            run(async () => setTimetable(await api.move(id, place, pinned)))} />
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
