import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { t } from './language'
import { Alternatives } from './AlternativesButton'
import { openAlternative, stressing, withAlternative, withoutAlternative, type Emphasis } from './alternatives'
import { writeBackup } from './backup'
import { DataTab } from './DataTab'
import { diagnose, type Diagnosis } from './diagnose'
import { download } from './files'
import { checkExams, missingForExams, tidyExams } from './exams/exams'
import { withDuties } from './exams/duties'
import { ExamTab } from './exams/ExamTab'
import { errorText } from './labels'
import { ManageTab } from './manage/ManageTab'
import { tidyOffice } from './manage/office'
import { missing, withoutLeftovers } from './logic'
import { carryOver, carryOverAll, timetableOf, withMove, type Plan } from './plan'
import { Status } from './PlanList'
import { usePhone } from './media'
import { DURATIONS, loadSettings, saveSettings } from './settings'
import { SettingsButton } from './SettingsButton'
import { startSolving, startSolvingExams } from './solver/run'
import { ChangedElsewhereError, loadPlan, savePlan } from './store'
import { TimetableTab } from './TimetableTab'
import type { PlanInput } from './types'

const UNDO_STEPS = 50

export function PlanPage({ id }: { id: string }) {
  const [plan, setPlan] = useState<Plan>()
  /** Unsaved changes to the input; kept here so that they survive switching tabs. */
  const [draft, setDraft] = useState<PlanInput>()
  const [past, setPast] = useState<Plan[]>([])
  const [tab, setTab] = useState<'timetable' | 'data' | 'exams' | 'manage'>('timetable')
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
        if (!loaded) setError(t('Bu plan bu tarayıcıda yok. Silinmiş ya da başka bir tarayıcıda oluşturulmuş olabilir.', 'This plan is not in this browser. It may have been deleted, or made in another browser.'))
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
  const examReport = useMemo(() => plan?.exams?.places.length ? checkExams(plan.input, plan.exams) : undefined, [plan])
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

  /** With an emphasis, the result becomes a new alternative instead of replacing the timetable. */
  function start(before: Plan, repair: boolean, emphasis?: Emphasis) {
    setError(undefined)
    if (tab === 'data') setTab('timetable')
    setSolvingSince(Date.now())
    let found: Plan | undefined
    const show = (better: Plan) => {
      found = better
      setPlan(better)
    }
    const common = {
      input: emphasis ? stressing(before.input, emphasis) : before.input,
      milliseconds: seconds * 1000,
      onDone: () => finish.current?.(),
      onError: (e: unknown) => {
        finish.current?.()
        setError(errorText(e, before.input))
      },
    }
    const stop = tab === 'exams'
      ? startSolvingExams({ ...common, plan: before.exams!, repair, onBetter: ({ places }) => show({ ...before, exams: withDuties(before.input, { ...before.exams!, places }, !repair) }) })
      : startSolving({ ...common, current: repair ? before.lessons : undefined, onBetter: ({ lessons }) => show(emphasis ? withAlternative(before, lessons) : { ...before, lessons }) })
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
        {error ? <p className="error" role="alert">{error}</p> : <p>{t('Yükleniyor…', 'Loading…')}</p>}
        <a href="#/">{t('Tüm planlar', 'All plans')}</a>
      </main>
    )
  }

  const problems = draft ? missing(draft) : []
  const saveDraft = () => {
    // Pins are set on the timetable, possibly after this draft was begun.
    const input = withoutLeftovers({ ...draft!, name: draft!.name.trim(), pins: plan.input.pins })
    commit(plan, { ...plan, input, lessons: carryOver(input, plan.lessons),
      ...(plan.alternatives && { alternatives: carryOverAll(input, plan.alternatives) }), ...(plan.office && { office: tidyOffice(input, plan.office) }), ...(plan.exams && { exams: withDuties(input, tidyExams(input, plan.exams)) }) })
    setDraft(undefined)
  }
  const duration = (
    <select aria-label={t('Çözme süresi', 'Solving time')} value={seconds} onChange={e => setSeconds(saveSettings({ seconds: +e.target.value }).seconds)}>
      {Object.entries(DURATIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  )
  const onExams = tab === 'exams'
  const cannotStart = !!draft || (onExams ? !plan.exams || missingForExams(plan.exams, plan.input).length > 0 : !plan.input.sections.length)
  /** Whether there already is what the buttons are about. */
  const started = onExams ? examReport : timetable

  const managing = tab === 'manage'
  const startAfresh = started && (
    <button disabled={cannotStart} title={draft ? t('Önce verileri kaydet', 'Save the data first') : t('Sabitlenenler dışında her şeyi yeniden dizer.', 'Arranges everything anew except what is pinned.')}
      onClick={() => start(plan, false)}>{t('Baştan oluştur', 'Start afresh')}</button>
  )
  const toExcel = started && (
    <button onClick={async () => onExams
      ? download(t(`${plan.input.name} - Sınavlar`, `${plan.input.name} - Exams`), (await import('./excel/exams')).examWorkbook(plan.input, plan.exams!))
      :       download(plan.input.name, (await import('./excel/timetable')).timetableWorkbook(plan.input, timetable!))}>
      {t('Excel indir', 'Download Excel')}
    </button>
  )

  return (
    <div className="plan">
      <header className="bar">
        <a href="#/" onClick={e => {
          if (draft && !confirm(t('Kaydedilmemiş değişiklikler silinsin mi?', 'Discard unsaved changes?'))) e.preventDefault()
        }}>{phone ? t('‹ Planlar', '‹ Plans') : t('Tüm planlar', 'All plans')}</a>
        <h1>{plan.input.name}</h1>
        <Status timetable={onExams ? examReport : timetable} solving={solving} />
        <nav>
          <button aria-current={tab === 'timetable'} onClick={() => setTab('timetable')}>{t('Program', 'Timetable')}</button>
          <button aria-current={tab === 'data'} onClick={() => setTab('data')}>{t('Veriler', 'Data')}{draft && ' •'}</button>
          <button aria-current={onExams} onClick={() => setTab('exams')}>{t('Sınavlar', 'Exams')}</button>
          <button aria-current={managing} onClick={() => setTab('manage')}>{t('Yönetim', 'Manage')}</button>
        </nav>
        <SettingsButton />
        {!(phone && draft) && !(onExams && !plan.exams) && !(managing && !solving && !past.length) && <div className="actions toolbar">
          {solving ? (
            <>
              <Countdown since={solvingSince} seconds={seconds} />
              <button onClick={() => finish.current?.()}>{t('Durdur', 'Stop')}</button>
            </>
          ) : managing ? <button onClick={undo}>{t('Geri al', 'Undo')}</button> : (
            <>
              {past.length > 0 && !draft && <button onClick={undo}>{t('Geri al', 'Undo')}</button>}
              {!phone && duration}
              {!phone && startAfresh}
              <button className="primary" disabled={cannotStart}
                title={draft ? t('Önce verileri kaydet', 'Save the data first') : started && t('Olabildiğince az şeyi taşıyarak düzeltir.', 'Repairs it by moving as little as possible.')}
                onClick={() => start(plan, !!started)}>
                {started ? t('Az değiştirerek iyileştir', 'Improve with few changes')
                  : onExams ? t('Sınav programı oluştur', 'Create exam timetable') : t('Program oluştur', 'Create timetable')}
              </button>
              {!phone && toExcel}
              {phone && (
                <More>
                  <label className="field">{t('Çözme süresi', 'Solving time')}{duration}</label>
                  {startAfresh}
                  {toExcel}
                </More>
              )}
            </>
          )}
        </div>}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {!draft && !onExams && !managing && diagnosis!.obstacles.length > 0 && <Obstacles diagnosis={diagnosis!} />}

      {onExams ? (
        draft
          ? <p className="empty">{t('Veriler sekmesinde kaydedilmemiş değişiklikler var. Önce onları kaydet.', 'There are unsaved changes on the Data tab. Save them first.')}</p>
          : <ExamTab input={plan.input} plan={plan.exams} report={examReport} locked={solving} onChange={exams => commit(plan, { ...plan, exams })} />
      ) : managing ? (
        draft
          ? <p className="empty">{t('Veriler sekmesinde kaydedilmemiş değişiklikler var. Önce onları kaydet.', 'There are unsaved changes on the Data tab. Save them first.')}</p>
          : <fieldset disabled={solving}><ManageTab plan={plan} onChange={office => commit(plan, { ...plan, office })} /></fieldset>
      ) : tab === 'data' ? (
        <>
          <DataTab saved={plan.input} input={draft ?? plan.input} onChange={setDraft} disabled={solving} guided={!timetable}
            onBackup={() => download(t(`${plan.input.name} - Yedek`, `${plan.input.name} - Backup`), writeBackup([plan]), 'json')} />
          {draft && (
            <div className="savebar">
              {problems.length > 0 && (
                <ul>
                  {problems.slice(0, 4).map(p => <li key={p}>{p}</li>)}
                  {problems.length > 4 && <li>{t(`ve ${problems.length - 4} eksik daha`, `and ${problems.length - 4} more`)}</li>}
                </ul>
              )}
              <button onClick={() => setDraft(undefined)}>{t('Vazgeç', 'Cancel')}</button>
              <button className="primary" disabled={solving || problems.length > 0} onClick={saveDraft}>{t('Kaydet', 'Save')}</button>
            </div>
          )}
        </>
      ) : timetable ? (
        <TimetableTab input={plan.input} timetable={timetable} locked={solving} diagnosis={diagnosis!}
          alternatives={<Alternatives plan={plan} locked={solving || !!draft} seconds={seconds} onCreate={emphasis => start(plan, false, emphasis)}
            onOpen={name => commit(plan, openAlternative(plan, name))} onRemove={name => commit(plan, withoutAlternative(plan, name))} />}
          onMove={(place, pinned) => commit(plan, withMove(plan, place, pinned))} />
      ) : (
        <p className="empty">
          {solving ? t('İlk program hazırlanıyor…', 'Preparing the first timetable…') : plan.input.sections.length
            ? t('Henüz program yok. “Program oluştur” ile başla.', 'No timetable yet. Begin with “Create timetable”.')
            : t('Önce Veriler sekmesinden öğretmen, mekân, grup ve ders ekle.', 'First add teachers, rooms, groups and lessons on the Data tab.')}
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
      <summary>{t('Diğer', 'More')}</summary>
      <div onClick={e => (e.target as Element).closest('button') && menu.current?.removeAttribute('open')}>{children}</div>
    </details>
  )
}

const SHOWN = 6

function Obstacles({ diagnosis: { obstacles } }: { diagnosis: Diagnosis }) {
  return (
    <section className="obstacles" aria-label={t('Neden çözüm yok?', 'Why is there no solution?')}>
      <h2>{t('Bu verilerle kurallara tam uyan bir program yok', 'No timetable can follow all the rules with this data')}</h2>
      <ul>
        {obstacles.slice(0, SHOWN).map(o => <li key={o.problem}>{o.problem} <span>{o.fix}</span></li>)}
        {obstacles.length > SHOWN && <li>{t(`ve ${obstacles.length - SHOWN} neden daha`, `and ${obstacles.length - SHOWN} more reasons`)}</li>}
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
      {t(`${left >= 60 ? `${Math.ceil(left / 60)} dk` : `${left} sn`} kaldı`, `${left >= 60 ? `${Math.ceil(left / 60)} min` : `${left} s`} left`)}
    </label>
  )
}
