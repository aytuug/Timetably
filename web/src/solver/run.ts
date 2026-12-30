import type { ExamResult } from '../exams/solve'
import type { ExamRequest, ExamResponse } from '../exams/worker'
import type { ExamPlan } from '../exams/exams'
import type { Lesson, PlanInput } from '../types'
import { ImpossibleLessonError } from './placements'
import type { Result } from './solve'
import type { Request, Response } from './worker'

type Report<T> = {
  onBetter: (result: T) => void
  onDone: () => void
  onError: (error: unknown) => void
}
type Answer<T> = ({ type: 'better' | 'done' } & T) | Extract<Response, { type: 'impossible' }>

/** Solves the weekly timetable, either from nothing or by repairing the current one. */
export const startSolving = (options: { input: PlanInput; current?: Lesson[]; milliseconds: number } & Report<Result>) =>
  race<Result, Response>(
    () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    (seed): Request => ({ input: options.input, current: options.current, milliseconds: options.milliseconds, seed }),
    options,
  )

export const startSolvingExams = (options: { input: PlanInput; plan: ExamPlan; repair: boolean; milliseconds: number } & Report<ExamResult>) =>
  race<ExamResult, ExamResponse>(
    () => new Worker(new URL('../exams/worker.ts', import.meta.url), { type: 'module' }),
    (seed): ExamRequest => ({ input: options.input, plan: options.plan, repair: options.repair, milliseconds: options.milliseconds, seed }),
    options,
  )

/**
 * Solves in the background on several processor cores, each trying its own luck; the best result counts.
 *
 * @returns a function that stops everything, after which nothing is reported any more
 */
function race<T extends { cost: number }, R extends Answer<T>>(
  create: () => Worker,
  request: (seed: number) => unknown,
  { onBetter, onDone, onError }: Report<T>,
): () => void {
  // One core stays free for the page itself and whatever else the computer is doing.
  const count = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
  let best = Infinity
  let running = count
  const workers = Array.from({ length: count }, (_, i) => {
    const worker = create()
    worker.onmessage = ({ data }: MessageEvent<R>) => {
      if (data.type === 'impossible') {
        stop()
        onError(new ImpossibleLessonError(data.code, data.sectionId))
        return
      }
      if (data.cost < best) {
        best = data.cost
        onBetter(data as unknown as T)
      }
      if (data.type === 'done' && (--running === 0 || data.cost === 0)) {
        stop()
        onDone()
      }
    }
    worker.onerror = e => {
      stop()
      onError(new Error(e.message))
    }
    worker.postMessage(request((Math.random() * 2 ** 31 + i) | 0))
    return worker
  })
  const stop = () => workers.forEach(worker => {
    worker.onmessage = worker.onerror = null
    worker.terminate()
  })
  return stop
}
