import { useRef, useState } from 'react'
import { language, LANGUAGES, switchLanguage, t } from './language'
import { COLORS, loadSettings, saveSettings, SCHEMES, SIZES, type Settings } from './settings'

export function SettingsButton() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [settings, setSettings] = useState(loadSettings)
  const set = (change: Partial<Settings>) => setSettings(saveSettings(change))
  return (
    <>
      <button className="settings-button" aria-label={t('Ayarlar', 'Settings')} title={t('Ayarlar', 'Settings')} onClick={() => {
        setSettings(loadSettings())
        dialog.current!.showModal()
      }}><span aria-hidden="true">⚙{'\uFE0E'}</span></button>
      <dialog ref={dialog} className="settings" aria-label={t('Ayarlar', 'Settings')} onClick={e => {
        if (e.target === dialog.current) dialog.current.close() // the backdrop
      }}>
        <div>
          <h2>{t('Ayarlar', 'Settings')}</h2>
          <Choice name="scheme" label={t('Görünüm', 'Appearance')} options={SCHEMES} value={settings.scheme} onChange={scheme => set({ scheme })} />
          <Choice name="color" label={t('Renk', 'Colour')} options={COLORS} value={settings.color} onChange={color => set({ color })} />
          <Choice name="size" label={t('Yazı boyutu', 'Text size')} options={SIZES} value={settings.size} onChange={size => set({ size })} />
          <Choice name="language" label="Dil / Language" options={LANGUAGES} value={language} onChange={switchLanguage} />
          <p className="hint">{t('Ayarlar bu tarayıcıda hatırlanır.', 'Settings are remembered in this browser.')}</p>
          <button className="primary" onClick={() => dialog.current!.close()}>{t('Tamam', 'Done')}</button>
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
