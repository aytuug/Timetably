import { ApiError, type Day, type PlanInput, type RoomType, type Summary } from './api'

export const DAYS: Record<Day, string> = {
  MONDAY: 'Pazartesi',
  TUESDAY: 'Salı',
  WEDNESDAY: 'Çarşamba',
  THURSDAY: 'Perşembe',
  FRIDAY: 'Cuma',
  SATURDAY: 'Cumartesi',
  SUNDAY: 'Pazar',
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

export const STATUS: Record<Summary['status'], string> = {
  DRAFT: 'Taslak',
  SOLVING: 'Çözülüyor',
  SOLVED: 'Hazır',
  FAILED: 'Yarıda kaldı',
}

export function statusText(summary: Summary): string {
  return summary.status === 'SOLVED' && summary.score && summary.score.hard < 0
    ? 'Kural ihlali var'
    : STATUS[summary.status]
}

export function errorText(error: unknown, input?: PlanInput): string {
  if (!(error instanceof ApiError)) return 'Beklenmeyen bir hata oluştu.'
  const section = input?.sections.find(s => s.id === error.sectionId)
  switch (error.code) {
    case 'OFFLINE':
      return 'Sunucuya ulaşılamıyor. Uygulamanın çalıştığından emin olup tekrar dene.'
    case 'NO_LESSONS':
      return 'Henüz ders yok. Önce Veriler sekmesinden ders ekle.'
    case 'NO_TIME':
      return `“${section?.name}” hiçbir saate sığmıyor: öğretmeninin müsait olduğu saatlerde yeterince uzun boşluk yok.`
    case 'NO_ROOM':
      return `“${section?.name}” için uygun mekân yok: doğru türde ve yeterli kapasitede bir mekân ekle.`
    case 'SOLVING':
      return 'Program şu anda çözülüyor. Önce durdur.'
    case 'CHANGED':
      return 'Plan bu sırada başka bir yerde değişti. Güncel hâli yüklendi, tekrar dene.'
    case 'NOT_FOUND':
      return 'Bu plan bulunamadı; silinmiş olabilir.'
    case 'TOO_LARGE':
      return 'Dosya 5 MB sınırını aşıyor.'
    case 'WORKBOOK':
      return 'Excel dosyası alınamadı. Şunları düzeltip yeniden yükle:'
    case 'INVALID':
      return 'Veriler kaydedilemedi: ' + error.problems.slice(0, 5).join('; ')
    default:
      return 'Bir hata oluştu: ' + error.message
  }
}
