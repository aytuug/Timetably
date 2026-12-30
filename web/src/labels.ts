import { ImpossibleLessonError } from './solver/placements'
import { t } from './language'
import { ChangedElsewhereError } from './store'
import type { PlanInput, RoomType } from './types'

export { ALL_DAYS, DAY_NAMES, DAYS, SHORT_DAYS } from './days'

/** In both languages, for reading files that may come from the other one. */
export const ROOM_TYPE_NAMES: Record<RoomType, [turkish: string, english: string]> = {
  CLASSROOM: ['Derslik', 'Classroom'],
  COMPUTER_LAB: ['Bilgisayar laboratuvarı', 'Computer lab'],
  SCIENCE_LAB: ['Fen laboratuvarı', 'Science lab'],
  SPORTS_HALL: ['Spor salonu', 'Sports hall'],
  ART_ROOM: ['Resim atölyesi', 'Art room'],
  MUSIC_ROOM: ['Müzik odası', 'Music room'],
}
export const ROOM_TYPES = Object.fromEntries(
  Object.entries(ROOM_TYPE_NAMES).map(([type, names]) => [type, t(...names)])) as Record<RoomType, string>

/** Keys are the engine's rule names. */
export const RULES: Record<string, string> = {
  'Block fits day': t('Ders güne sığmıyor ya da uzun araya taşıyor', 'Lesson does not fit the day or runs into a long break'),
  'Room conflict': t('Mekânda aynı anda iki ders var', 'Two lessons in the same room at once'),
  'Teacher conflict': t('Öğretmenin aynı anda iki dersi var', 'Teacher has two lessons at once'),
  'Student group conflict': t('Öğrencilerin aynı anda iki dersi var', 'Students have two lessons at once'),
  'Teacher unavailable': t('Öğretmen bu saatte müsait değil', 'Teacher is not available at this time'),
  'Section unavailable': t('Ders bu saatte olamaz', 'Lesson may not take place at this time'),
  'Teacher daily hours': t('Öğretmenin günlük saat sınırı aşılıyor', 'Teacher has too many hours in a day'),
  'Group daily hours': t('Öğrencilerin günlük saat sınırı aşılıyor', 'Students have too many hours in a day'),
  'Teacher free days': t('Öğretmene yeterince boş gün kalmıyor', 'Teacher does not get enough free days'),
  'Room capacity': t('Mekân öğrencilere yetmiyor', 'Room is too small for the students'),
  'Room type': t('Mekân bu derse uygun türde değil', 'Room is of the wrong type for the lesson'),
  'Student gaps': t('Öğrencilerin dersleri arasında boş saat', "Gaps between students' lessons"),
  'Teacher gaps': t('Öğretmenlerin dersleri arasında boş saat', "Gaps between teachers' lessons"),
  'Same section same day': t('Aynı dersin iki oturumu aynı günde', 'Same lesson twice on one day'),
  'Preferred room': t('Ders tercih edilen mekânda değil', 'Lesson is not in its preferred room'),
}
/** The rest are what makes a timetable possible at all, so they are not up for choice. */
export const ADJUSTABLE_RULES = ['Student gaps', 'Teacher gaps', 'Same section same day', 'Preferred room',
  'Teacher daily hours', 'Group daily hours', 'Teacher free days']

export function errorText(error: unknown, input?: PlanInput): string {
  if (error instanceof ImpossibleLessonError) {
    const name = input?.sections.find(s => s.id === error.sectionId)?.name
    return error.code === 'NO_TIME'
      ? t(`“${name}” hiçbir saate sığmıyor: öğretmeninin müsait olduğu ve dersin olabileceği saatlerde yeterince uzun boşluk yok.`, `“${name}” does not fit anywhere: there is no stretch long enough when both the teacher is available and the lesson may take place.`)
      : t(`“${name}” için uygun mekân yok: doğru türde ve yeterli kapasitede bir mekân ekle.`, `There is no suitable room for “${name}”: add one of the right type that is large enough.`)
  }
  if (error instanceof ChangedElsewhereError) {
    return t('Bu plan başka bir sekmede değiştirildi ya da silindi. Son değişikliğin kaydedilmedi; güncel hâli gösteriliyor.', 'This plan was changed or deleted in another tab. Your last change was not saved; you are seeing the current state.')
  }
  if (error instanceof DOMException) {
    return t('Tarayıcı planı kaydedemedi. Gizli pencerede olabilirsin ya da diskte yer kalmamış olabilir.', 'The browser could not save the plan. This may be a private window, or the disk may be full.')
  }
  console.error(error)
  return t('Beklenmeyen bir hata oluştu. Sayfayı yenileyip tekrar dene.', 'Something unexpected went wrong. Reload the page and try again.')
}
