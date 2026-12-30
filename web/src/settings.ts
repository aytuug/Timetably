import { t } from './language'

export const SCHEMES = { system: t('Cihazınki', 'Automatic'), light: t('Açık', 'Light'), dark: t('Koyu', 'Dark') }
export const COLORS = { green: t('Yeşil', 'Green'), blue: t('Mavi', 'Blue'), purple: t('Mor', 'Purple'), gray: t('Gri', 'Grey') }
export const SIZES = { normal: 'Normal', large: t('Büyük', 'Large'), larger: t('Çok büyük', 'Very large') }
export const DURATIONS = { 10: t('10 saniye', '10 seconds'), 30: t('30 saniye', '30 seconds'), 120: t('2 dakika', '2 minutes'), 600: t('10 dakika', '10 minutes') }

export type Settings = {
  scheme: keyof typeof SCHEMES
  color: keyof typeof COLORS
  size: keyof typeof SIZES
  /** How long to look for a timetable. */
  seconds: number
}
const DEFAULTS: Settings = { scheme: 'system', color: 'green', size: 'normal', seconds: 30 }
const KEY = 'timetably-settings'

/** Only takes over what this version of the site knows. */
export function readSettings(stored: string | null): Settings {
  let found: Partial<Record<keyof Settings, unknown>> = {}
  try {
    found = JSON.parse(stored ?? '{}') ?? {}
  } catch {
    // Someone or something else wrote there; start afresh.
  }
  const known = <T>(value: unknown, choices: object, fallback: T) => (Object.hasOwn(choices, String(value)) ? (value as T) : fallback)
  return {
    scheme: known(found.scheme, SCHEMES, DEFAULTS.scheme),
    color: known(found.color, COLORS, DEFAULTS.color),
    size: known(found.size, SIZES, DEFAULTS.size),
    seconds: Number(known(found.seconds, DURATIONS, DEFAULTS.seconds)),
  }
}

export function loadSettings(): Settings {
  try {
    return readSettings(localStorage.getItem(KEY))
  } catch {
    return DEFAULTS // storage is blocked
  }
}

export function saveSettings(change: Partial<Settings>): Settings {
  const settings = { ...loadSettings(), ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Then they last until the page is closed.
  }
  showSettings(settings)
  return settings
}

/** The style sheet does the rest. */
export function showSettings({ scheme, color, size }: Settings) {
  Object.assign(document.documentElement.dataset, { scheme, color, size })
}
