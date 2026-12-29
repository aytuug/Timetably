import type { Lesson, PlanInput } from '../types'
import { lessonsOf } from './lessons'
import { ImpossibleLessonError, type Reason } from './placements'
import { solve, type Result } from './solve'

export type Request = { input: PlanInput; current?: Lesson[]; milliseconds: number; seed: number }
export type Response =
  | ({ type: 'better' | 'done' } & Result)
  | { type: 'impossible'; code: Reason; sectionId: string }

const reply = (response: Response) => postMessage(response)

onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    const result = solve(data.input, lessonsOf(data.input), {
      ...data,
      onImprovement: better => reply({ type: 'better', ...better }),
    })
    reply({ type: 'done', ...result })
  } catch (e) {
    if (!(e instanceof ImpossibleLessonError)) throw e
    reply({ type: 'impossible', code: e.code, sectionId: e.sectionId })
  }
}
