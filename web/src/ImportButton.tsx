import { useRef, useState } from 'react'
import { api, ApiError, type PlanInput } from './api'
import { errorText } from './labels'

/** Lets the user pick a workbook. Its mistakes are listed right here, next to the button to try again with. */
export function ImportButton({ label, disabled, onRead }: {
  label: string
  disabled?: boolean
  onRead: (input: PlanInput) => void | Promise<void>
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)

  async function read(file: File) {
    setBusy(true)
    setError(undefined)
    try {
      await onRead(await api.readWorkbook(file))
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const problems = error instanceof ApiError && error.code === 'WORKBOOK' ? error.problems : []
  return (
    <>
      <button disabled={disabled || busy} onClick={() => picker.current!.click()}>{busy ? 'Okunuyor…' : label}</button>
      <input ref={picker} type="file" hidden accept=".xlsx" aria-label={label} onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = '' // so that the same file can be picked again once corrected
        if (file) void read(file)
      }} />
      {error !== undefined && (
        <div className="error problems" role="alert">
          <p>{errorText(error)}</p>
          {problems.length > 0 && (
            <ul>
              {problems.slice(0, 100).map((p, i) => <li key={i}>{p}</li>)}
              {problems.length > 100 && <li>ve {problems.length - 100} sorun daha</li>}
            </ul>
          )}
        </div>
      )}
    </>
  )
}
