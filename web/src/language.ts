/** The two languages of the site. Texts stand next to each other in the code: t('Kaydet', 'Save'). */
export const LANGUAGES = { tr: 'Türkçe', en: 'English' }
export type Language = keyof typeof LANGUAGES

const KEY = 'timetably-language'

function chosen(): Language {
  try {
    const stored = localStorage.getItem(KEY)
    if (stored && Object.hasOwn(LANGUAGES, stored)) return stored as Language
  } catch {
    // Storage is blocked, or this runs in a worker, which has none.
  }
  return navigator.languages.some(l => l.toLowerCase().startsWith('tr')) ? 'tr' : 'en'
}

/** Stays the same until the page is loaded again, so that texts can be constants. */
export const language = chosen()

export const t = <T>(turkish: T, english: T): T => (language === 'en' ? english : turkish)

export function switchLanguage(to: Language) {
  try {
    localStorage.setItem(KEY, to)
  } catch {
    return // it could not be remembered over the reload
  }
  location.reload()
}

/** English counts: "1 hour", "2 hours". */
export const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

export const lower = (text: string) => text.toLocaleLowerCase(language)
