import { useMemo, useState } from 'react'
import { EXAMPLES, understand } from './understand'
import type { PlanInput } from './types'

/** Rules typed as sentences. Shows what each was taken to mean before anything changes. */
export function Sentences({ input, onChange }: { input: PlanInput; onChange: (input: PlanInput) => void }) {
  const [text, setText] = useState('')
  const [added, setAdded] = useState(0)
  const results = useMemo(() => understand(text, input), [text, input])
  const good = results.filter(r => 'apply' in r)

  function add() {
    onChange(good.reduce((plan, r) => r.apply(plan), input))
    setAdded(good.length)
    // What was not understood stays, to be put in other words.
    setText(results.filter(r => 'problem' in r).map(r => r.sentence).join('\n'))
  }

  return (
    <>
      <label className="field sentences">
        Kuralları cümleyle yaz, her satıra bir tane
        <textarea rows={5} value={text} placeholder={EXAMPLES.slice(0, 3).join('\n')} onChange={e => {
          setText(e.target.value)
          setAdded(0)
        }} />
      </label>
      {results.length > 0 && (
        <ul className="meanings" aria-live="polite">
          {results.map((r, i) => (
            <li key={i}>
              <q>{r.sentence}</q>
              {'apply' in r ? <span className="ok">{r.meaning}</span> : <span className="warning">{r.problem}</span>}
            </li>
          ))}
        </ul>
      )}
      <button className="primary" disabled={!good.length} onClick={add}>
        {results.length > good.length && good.length ? `Anlaşılan ${good.length} kuralı ekle` : 'Ekle'}
      </button>
      {added > 0 && <p role="status">{added} kural eklendi. Kalıcı olması için Kaydet'e bas.</p>}
      <div className="hint">
        <p>Şunlar gibi cümleleri anlar; anlamadığını tahmin etmez, söyler:</p>
        <ul>{EXAMPLES.map(e => <li key={e}>{e}</li>)}</ul>
        <p>Cümleler bu bilgisayarda çözülür, hiçbir yere gönderilmez.</p>
      </div>
    </>
  )
}
