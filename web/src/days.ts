import { t } from './language'
import type { Day } from './types'

/** In both languages, for reading files that may come from the other one. */
export const DAY_NAMES: Record<Day, [turkish: string, english: string]> = {
  MONDAY: ['Pazartesi', 'Monday'],
  TUESDAY: ['Salı', 'Tuesday'],
  WEDNESDAY: ['Çarşamba', 'Wednesday'],
  THURSDAY: ['Perşembe', 'Thursday'],
  FRIDAY: ['Cuma', 'Friday'],
  SATURDAY: ['Cumartesi', 'Saturday'],
  SUNDAY: ['Pazar', 'Sunday'],
}
export const ALL_DAYS = Object.keys(DAY_NAMES) as Day[]
export const DAYS = Object.fromEntries(ALL_DAYS.map(day => [day, t(...DAY_NAMES[day])])) as Record<Day, string>
export const SHORT_DAYS: Record<Day, string> = t(
  { MONDAY: 'Pzt', TUESDAY: 'Sal', WEDNESDAY: 'Çar', THURSDAY: 'Per', FRIDAY: 'Cum', SATURDAY: 'Cmt', SUNDAY: 'Paz' },
  { MONDAY: 'Mon', TUESDAY: 'Tue', WEDNESDAY: 'Wed', THURSDAY: 'Thu', FRIDAY: 'Fri', SATURDAY: 'Sat', SUNDAY: 'Sun' },
)
