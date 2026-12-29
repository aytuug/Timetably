import { useEffect, useMemo, useState } from 'react'
import { Footer, Highlights } from './About'
import { download } from './download'
import { ImportButton } from './ImportButton'
import { errorText } from './labels'
import { EMPTY_PLAN } from './logic'
import { timetableOf, type Plan } from './plan'
import { createPlan, deletePlan, listPlans } from './store'
import type { PlanInput, Timetable } from './types'

export function PlanList() {
  const [plans, setPlans] = useState<Plan[]>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const load = () => listPlans().then(setPlans, e => setError(errorText(e)))
  useEffect(() => {
    document.title = 'Timetably · Ücretsiz ders programı oluşturucu'
    void load()
  }, [])

  async function open(input: PlanInput | Promise<PlanInput>) {
    setBusy(true)
    try {
      location.hash = `#/plan/${(await createPlan(await input)).id}`
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  async function remove(plan: Plan) {
    if (!confirm(`“${plan.input.name}” kalıcı olarak silinsin mi?`)) return
    await deletePlan(plan.id).catch(e => setError(errorText(e)))
    await load()
  }

  return (
    <main className="list">
      <header>
        <h1>Timetably</h1>
        <p className="tagline">Üniversiteler ve okullar için ücretsiz ders programı oluşturucu</p>
        <p>
          Bölümünün ya da okulunun verilerini gir, programı oluştur, elle düzelt, Excel olarak indir.
        </p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <section>
        <h2>Başla</h2>
        <div className="actions">
          <button className="primary" disabled={busy} onClick={() => open(EMPTY_PLAN)}>Yeni plan</button>
          <ImportButton label="Excel'den al" disabled={busy} onRead={open} />
          <button onClick={async () => download('Ders Programı Şablonu', (await import('./excel/data')).templateWorkbook())}>
            Excel şablonunu indir
          </button>
        </div>
        <p className="hint">
          Önce denemek istersen:{' '}
          <button className="link" disabled={busy}
            onClick={() => open(import('./samples/high-school.json').then(m => m.default as PlanInput))}>örnek lise</button>
          {' ya da '}
          <button className="link" disabled={busy}
            onClick={() => open(import('./samples/university.json').then(m => m.default as PlanInput))}>örnek üniversite</button>
        </p>
      </section>
      {plans && plans.length > 0 && (
        <section>
          <h2>Planların</h2>
          <ul>{plans.map(plan => <Row key={plan.id} plan={plan} onRemove={() => remove(plan)} />)}</ul>
        </section>
      )}
      <Highlights />
      <p className="hint">
        Verilerin bu bilgisayardan çıkmaz; planlar yalnızca bu tarayıcıda saklanır. Tarayıcı geçmişini ve site verilerini
        silersen planlar da silinir, bu yüzden önemli planları Excel olarak da sakla.
      </p>
      <Footer />
    </main>
  )
}

function Row({ plan, onRemove }: { plan: Plan; onRemove: () => void }) {
  const timetable = useMemo(() => timetableOf(plan), [plan])
  return (
    <li>
      <a href={`#/plan/${plan.id}`}>{plan.input.name}</a>
      <Status timetable={timetable} />
      <time dateTime={new Date(plan.updatedAt).toISOString()}>
        {new Date(plan.updatedAt).toLocaleString('tr', { dateStyle: 'medium', timeStyle: 'short' })}
      </time>
      <button className="quiet" aria-label={`${plan.input.name} planını sil`} onClick={onRemove}>Sil</button>
    </li>
  )
}

export function Status({ timetable, solving }: { timetable?: Timetable; solving?: boolean }) {
  const [kind, text] =
    solving ? ['solving', 'Çözülüyor']
    : !timetable ? ['draft', 'Taslak']
    : timetable.missing ? ['bad', 'Yerleşmemiş ders var']
    : timetable.valid ? ['solved', 'Hazır']
    : ['bad', 'Kural ihlali var']
  return <span className={`status ${kind}`}>{text}</span>
}
