import { useRef, useState } from 'react'
import { t } from './language'
import { FileError } from './files'
import { errorText } from './labels'

/** Lets the user pick a file. Its mistakes are listed right here, next to the button to try again with. */
export function ImportButton<T>({ label, accept, disabled, read, onRead }: {
  label: string
  accept: string
  disabled?: boolean
  read: (data: Uint8Array) => T | Promise<T>
  onRead: (content: T) => void | Promise<void>
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<{ text: string; problems: string[] }>()
  const [busy, setBusy] = useState(false)

  async function take(file: File) {
    setBusy(true)
    setError(undefined)
    try {
      await onRead(await read(new Uint8Array(await file.arrayBuffer())))
    } catch (e) {
      setError(e instanceof FileError
        ? { text: t('Dosya alınamadı. Şunları düzeltip yeniden dene:', 'The file could not be used. Correct these and try again:'), problems: e.problems }
        : { text: errorText(e), problems: [] })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button disabled={disabled || busy} onClick={() => picker.current!.click()}>{busy ? t('Okunuyor…', 'Reading…') : label}</button>
      <input ref={picker} type="file" hidden accept={accept} aria-label={label} onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = '' // so that the same file can be picked again once corrected
        if (file) void take(file)
      }} />
      {error && (
        <div className="error problems" role="alert">
          <p>{error.text}</p>
          {error.problems.length > 0 && (
            <ul>
              {error.problems.slice(0, 100).map(p => <li key={p}>{p}</li>)}
              {error.problems.length > 100 && <li>{t(`ve ${error.problems.length - 100} sorun daha`, `and ${error.problems.length - 100} more problems`)}</li>}
            </ul>
          )}
        </div>
      )}
    </>
  )
}

export const readExcel = async (data: Uint8Array) => (await import('./excel/data')).readDataWorkbook(data)
