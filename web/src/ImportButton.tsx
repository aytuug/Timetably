import { useRef, useState } from 'react'
import { errorText } from './labels'
import type { PlanInput } from './types'

/** Lets the user pick a workbook. Its mistakes are listed right here, next to the button to try again with. */
export function ImportButton({ label, disabled, onRead }: {
  label: string
  disabled?: boolean
  onRead: (input: PlanInput) => void | Promise<void>
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<{ text: string; problems: string[] }>()
  const [busy, setBusy] = useState(false)

  async function read(file: File) {
    setBusy(true)
    setError(undefined)
    const { readDataWorkbook, WorkbookError } = await import('./excel/data')
    try {
      await onRead(readDataWorkbook(new Uint8Array(await file.arrayBuffer())))
    } catch (e) {
      setError(e instanceof WorkbookError
        ? { text: 'Excel dosyası alınamadı. Şunları düzeltip yeniden yükle:', problems: e.problems }
        : { text: errorText(e), problems: [] })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button disabled={disabled || busy} onClick={() => picker.current!.click()}>{busy ? 'Okunuyor…' : label}</button>
      <input ref={picker} type="file" hidden accept=".xlsx" aria-label={label} onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = '' // so that the same file can be picked again once corrected
        if (file) void read(file)
      }} />
      {error && (
        <div className="error problems" role="alert">
          <p>{error.text}</p>
          {error.problems.length > 0 && (
            <ul>
              {error.problems.slice(0, 100).map(p => <li key={p}>{p}</li>)}
              {error.problems.length > 100 && <li>ve {error.problems.length - 100} sorun daha</li>}
            </ul>
          )}
        </div>
      )}
    </>
  )
}
