import { ImpossibleLessonError } from './solver/placements'
import { ChangedElsewhereError } from './store'
import type { Day, PlanInput, RoomType } from './types'

export const DAYS: Record<Day, string> = {
  MONDAY: 'Pazartesi',
  TUESDAY: 'Salı',
  WEDNESDAY: 'Çarşamba',
  THURSDAY: 'Perşembe',
  FRIDAY: 'Cuma',
  SATURDAY: 'Cumartesi',
  SUNDAY: 'Pazar',
}
export const SHORT_DAYS: Record<Day, string> = {
  MONDAY: 'Pzt', TUESDAY: 'Sal', WEDNESDAY: 'Çar', THURSDAY: 'Per', FRIDAY: 'Cum', SATURDAY: 'Cmt', SUNDAY: 'Paz',
}
export const ALL_DAYS = Object.keys(DAYS) as Day[]

export const ROOM_TYPES: Record<RoomType, string> = {
  CLASSROOM: 'Derslik',
  COMPUTER_LAB: 'Bilgisayar laboratuvarı',
  SCIENCE_LAB: 'Fen laboratuvarı',
  SPORTS_HALL: 'Spor salonu',
  ART_ROOM: 'Resim atölyesi',
  MUSIC_ROOM: 'Müzik odası',
}

/** Keys are the engine's rule names. */
export const RULES: Record<string, string> = {
  'Block fits day': 'Ders güne sığmıyor ya da uzun araya taşıyor',
  'Room conflict': 'Mekânda aynı anda iki ders var',
  'Teacher conflict': 'Öğretmenin aynı anda iki dersi var',
  'Student group conflict': 'Öğrencilerin aynı anda iki dersi var',
  'Teacher unavailable': 'Öğretmen bu saatte müsait değil',
  'Room capacity': 'Mekân öğrencilere yetmiyor',
  'Room type': 'Mekân bu derse uygun türde değil',
  'Student gaps': 'Öğrencilerin dersleri arasında boş saat',
  'Teacher gaps': 'Öğretmenlerin dersleri arasında boş saat',
  'Same section same day': 'Aynı dersin iki oturumu aynı günde',
  'Preferred room': 'Ders tercih edilen mekânda değil',
}
/** The rest are what makes a timetable possible at all, so they are not up for choice. */
export const ADJUSTABLE_RULES = ['Student gaps', 'Teacher gaps', 'Same section same day', 'Preferred room']

export function errorText(error: unknown, input?: PlanInput): string {
  if (error instanceof ImpossibleLessonError) {
    const name = input?.sections.find(s => s.id === error.sectionId)?.name
    return error.code === 'NO_TIME'
      ? `“${name}” hiçbir saate sığmıyor: öğretmeninin müsait olduğu saatlerde yeterince uzun boşluk yok.`
      : `“${name}” için uygun mekân yok: doğru türde ve yeterli kapasitede bir mekân ekle.`
  }
  if (error instanceof ChangedElsewhereError) {
    return 'Bu plan başka bir sekmede değiştirildi ya da silindi. Son değişikliğin kaydedilmedi; güncel hâli gösteriliyor.'
  }
  if (error instanceof DOMException) {
    return 'Tarayıcı planı kaydedemedi. Gizli pencerede olabilirsin ya da diskte yer kalmamış olabilir.'
  }
  console.error(error)
  return 'Beklenmeyen bir hata oluştu. Sayfayı yenileyip tekrar dene.'
}
