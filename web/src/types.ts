export type Day = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY'
export type RoomType = 'CLASSROOM' | 'COMPUTER_LAB' | 'SCIENCE_LAB' | 'SPORTS_HALL' | 'ART_ROOM' | 'MUSIC_ROOM'
/** `period` counts from zero within the day. */
export type Slot = { day: Day; period: number }
export type Period = { start: string; end: string }
/** `breakAfter` lists the periods followed by a long break, such as lunch, that a lesson may not span. */
export type Grid = { days: Day[]; periods: Period[]; breakAfter: number[] }
export type Room = { id: string; name: string; capacity: number; type: RoomType }
export type Teacher = {
  id: string
  name: string
  unavailable: Slot[]
  /** Most hours a day; none means the plan's general limit. */
  maxHours?: number | null
  /** So many school days without any lesson. */
  freeDays?: number | null
}
/** Most hours a day for everyone. */
export type Limits = { teacherHours?: number | null; groupHours?: number | null }
/** Students who attend all their lessons together. */
export type Group = { id: string; name: string; size: number }
export type Section = {
  id: string
  name: string
  teacherId: string
  /** Length in periods of each weekly meeting. */
  meetings: number[]
  roomType: RoomType
  preferredRoomId: string | null
  groupIds: string[]
  /** When this lesson may not take place, whoever is there. */
  unavailable?: Slot[]
}
/** What one breach of a rule costs. Any hard cost makes the timetable invalid. */
export type Weight = { hard: number; soft: number }
/** Keeps a lesson where a person put it. */
export type Pin = Slot & { lessonId: string; roomId: string }

/** Everything needed to make a timetable. Schools fill in groups, universities may give enrollments instead. */
export type PlanInput = {
  name: string
  grid: Grid
  rooms: Room[]
  teachers: Teacher[]
  groups: Group[]
  sections: Section[]
  enrollments: { studentId: string; sectionId: string }[]
  limits?: Limits
  /** Replaces default rule weights. */
  weights: Record<string, Weight>
  pins: Pin[]
}

/** One weekly meeting of a section, with its place. */
export type Lesson = Slot & {
  id: string
  sectionId: string
  groupIds: string[]
  studentCount: number
  roomId: string
  duration: number
  pinned: boolean
}
export type Violation = {
  rule: string
  lessonIds: string[]
  /** Whom it concerns, when that is more to the point than the lessons. */
  detail?: string
}
export type Timetable = {
  valid: boolean
  costs: (Weight & { rule: string })[]
  violations: Violation[]
  groups: Group[]
  lessons: Lesson[]
  /** Lessons that have no place yet. */
  missing: number
}
