export type Day = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY'
export type RoomType = 'CLASSROOM' | 'COMPUTER_LAB' | 'SCIENCE_LAB' | 'SPORTS_HALL' | 'ART_ROOM' | 'MUSIC_ROOM'
export type Slot = { day: Day; period: number }
export type Period = { start: string; end: string }
export type Grid = { days: Day[]; periods: Period[]; breakAfter: number[] }
export type Room = { id: string; name: string; capacity: number; type: RoomType }
export type Teacher = { id: string; name: string; unavailable: Slot[] }
export type Group = { id: string; name: string; size: number }
export type Section = {
  id: string
  name: string
  teacherId: string
  meetings: number[]
  roomType: RoomType
  preferredRoomId: string | null
  groupIds: string[]
}
export type Weight = { hard: number; soft: number }
export type Pin = Slot & { lessonId: string; roomId: string }
export type PlanInput = {
  name: string
  grid: Grid
  rooms: Room[]
  teachers: Teacher[]
  groups: Group[]
  sections: Section[]
  enrollments: { studentId: string; sectionId: string }[]
  weights: Record<string, Weight>
  pins: Pin[]
}
export type Summary = {
  id: string
  name: string
  status: 'DRAFT' | 'SOLVING' | 'SOLVED' | 'FAILED'
  score: Weight | null
  updatedAt: string
}
export type Plan = { summary: Summary; input: PlanInput }
export type Lesson = Slot & {
  id: string
  sectionId: string
  groupIds: string[]
  studentCount: number
  roomId: string
  duration: number
  pinned: boolean
}
export type Violation = { rule: string; detail: string; lessonIds: string[] }
export type Timetable = {
  valid: boolean
  costs: (Weight & { rule: string })[]
  violations: Violation[]
  groups: Group[]
  lessons: Lesson[]
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    detail: string,
    readonly problems: string[] = [],
    readonly sectionId?: string,
  ) {
    super(detail)
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isFile = body instanceof FormData
  let response: Response
  try {
    response = await fetch('/api' + path, {
      method,
      headers: body === undefined || isFile ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined || isFile ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('OFFLINE', 'No connection')
  }
  if (response.status === 413) throw new ApiError('TOO_LARGE', response.statusText)
  const text = await response.text()
  if (response.ok) return (text ? JSON.parse(text) : undefined) as T
  try {
    const problem = JSON.parse(text)
    throw new ApiError(problem.code ?? 'OTHER', problem.detail ?? response.statusText, problem.problems, problem.sectionId)
  } catch (e) {
    throw e instanceof ApiError ? e : new ApiError(response.status >= 502 ? 'OFFLINE' : 'OTHER', response.statusText)
  }
}

export const api = {
  list: () => call<Summary[]>('GET', '/plans'),
  create: (input: PlanInput) => call<Plan>('POST', '/plans', input),
  createSample: (sample: 'HIGH_SCHOOL' | 'UNIVERSITY') => call<Plan>('POST', `/plans/samples/${sample}`),
  get: (id: string) => call<Plan>('GET', `/plans/${id}`),
  save: (id: string, input: PlanInput) => call<Plan>('PUT', `/plans/${id}`, input),
  remove: (id: string) => call<void>('DELETE', `/plans/${id}`),
  solve: (id: string, seconds: number) => call<Summary>('POST', `/plans/${id}/solve?seconds=${seconds}`),
  stop: (id: string) => call<void>('POST', `/plans/${id}/stop`),
  timetable: (id: string) => call<Timetable>('GET', `/plans/${id}/timetable`),
  move: (id: string, place: Pin, pinned: boolean) =>
    call<Timetable>('PUT', `/plans/${id}/placement`, { place, pinned }),
  rules: () => call<Record<string, Weight>>('GET', '/rules'),
  readWorkbook: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return call<PlanInput>('POST', '/import', form)
  },
  templateUrl: '/api/template.xlsx',
  dataUrl: (id: string) => `/api/plans/${id}/data.xlsx`,
  excelUrl: (id: string) => `/api/plans/${id}/timetable.xlsx`,
}
