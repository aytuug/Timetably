import { useRef, useState } from 'react'
import { COLORS, loadSettings, saveSettings, SCHEMES, SIZES, type Settings } from './settings'

export function SettingsButton() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [settings, setSettings] = useState(loadSettings)
  const set = (change: Partial<Settings>) => setSettings(saveSettings(change))
  return (
    <>
      <button className="settings-button" aria-label="Ayarlar" title="Ayarlar" onClick={() => {
        setSettings(loadSettings())
        dialog.current!.showModal()
      }}><span aria-hidden="true">⚙{'\uFE0E'}</span></button>
      <dialog ref={dialog} className="settings" aria-label="Ayarlar" onClick={e => {
        if (e.target === dialog.current) dialog.current.close() // the backdrop
      }}>
        <div>
          <h2>Ayarlar</h2>
          <Choice name="scheme" label="Görünüm" options={SCHEMES} value={settings.scheme} onChange={scheme => set({ scheme })} />
          <Choice name="color" label="Renk" options={COLORS} value={settings.color} onChange={color => set({ color })} />
          <Choice name="size" label="Yazı boyutu" options={SIZES} value={settings.size} onChange={size => set({ size })} />
          <p className="hint">Ayarlar bu tarayıcıda hatırlanır.</p>
          <button className="primary" onClick={() => dialog.current!.close()}>Tamam</button>
        </div>
      </dialog>
    </>
  )
}

function Choice<T extends string>({ name, label, options, value, onChange }: {
  name: string
  label: string
  options: Record<T, string>
  value: T
  onChange: (value: T) => void
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="choices">
        {(Object.keys(options) as T[]).map(key => (
          <label key={key}>
            <input type="radio" name={name} checked={key === value} onChange={() => onChange(key)} />
            {name === 'color' && <i className="swatch" data-color={key} />}
            {options[key]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
