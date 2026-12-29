import { useEffect, useState } from 'react'
import { api, type Plan, type Summary } from './api'
import { ImportButton } from './ImportButton'
import { errorText, statusText } from './labels'
import { EMPTY_PLAN } from './logic'

export function PlanList() {
  const [plans, setPlans] = useState<Summary[]>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const load = () => api.list().then(setPlans, e => setError(errorText(e)))
  useEffect(() => {
    document.title = 'Ders Programı'
    void load()
  }, [])

  async function open(create: () => Promise<Plan>) {
    setBusy(true)
    try {
      location.hash = `#/plan/${(await create()).summary.id}`
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  async function remove(plan: Summary) {
    if (!confirm(`“${plan.name}” kalıcı olarak silinsin mi?`)) return
    try {
      await api.remove(plan.id)
      await load()
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <main className="list">
      <header>
        <h1>Ders programları</h1>
        <p>Okulun ya da bölümün haftalık programını oluştur, elle düzelt, Excel olarak indir.</p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" disabled={busy} onClick={() => open(() => api.create(EMPTY_PLAN))}>Yeni plan</button>
        <ImportButton label="Excel'den al" disabled={busy} onRead={async input => {
          location.hash = `#/plan/${(await api.create(input)).summary.id}`
        }} />
        <a className="button" href={api.templateUrl} download>Excel şablonunu indir</a>
        <button disabled={busy} onClick={() => open(() => api.createSample('HIGH_SCHOOL'))}>Örnek lise ekle</button>
        <button disabled={busy} onClick={() => open(() => api.createSample('UNIVERSITY'))}>Örnek üniversite ekle</button>
      </div>
      {plans?.length === 0 && (
        <p className="empty">Henüz plan yok. Nasıl çalıştığını görmek için örneklerden biriyle başlayabilirsin.</p>
      )}
      <ul>
        {plans?.map(plan => (
          <li key={plan.id}>
            <a href={`#/plan/${plan.id}`}>{plan.name}</a>
            <Status summary={plan} />
            <time dateTime={plan.updatedAt}>
              {new Date(plan.updatedAt).toLocaleString('tr', { dateStyle: 'medium', timeStyle: 'short' })}
            </time>
            <button className="quiet" aria-label={`${plan.name} planını sil`} onClick={() => remove(plan)}>Sil</button>
          </li>
        ))}
      </ul>
    </main>
  )
}

export function Status({ summary }: { summary: Summary }) {
  const bad = summary.status === 'FAILED' || (summary.status === 'SOLVED' && summary.score!.hard < 0)
  return <span className={`status ${bad ? 'bad' : summary.status.toLowerCase()}`}>{statusText(summary)}</span>
}
