import type { Lesson, PlanInput } from '../types'
import { ImpossibleLessonError } from './placements'
import type { Request, Response } from './worker'

type Options = {
  input: PlanInput
  /** Repair this timetable instead of starting from nothing. */
  current?: Lesson[]
  milliseconds: number
  onBetter: (lessons: Lesson[]) => void
  onDone: () => void
  onError: (error: unknown) => void
}

/**
 * Solves in the background on several processor cores, each trying its own luck; the best result counts.
 *
 * @returns a function that stops everything, after which nothing is reported any more
 */
export function startSolving({ input, current, milliseconds, onBetter, onDone, onError }: Options): () => void {
  // One core stays free for the page itself and whatever else the computer is doing.
  const count = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1))
  let best = Infinity
  let running = count
  const workers = Array.from({ length: count }, (_, i) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.type === 'impossible') {
        stop()
        onError(new ImpossibleLessonError(data.code, data.sectionId))
        return
      }
      if (data.cost < best) {
        best = data.cost
        onBetter(data.lessons)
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
    const request: Request = { input, current, milliseconds, seed: (Math.random() * 2 ** 31 + i) | 0 }
    worker.postMessage(request)
    return worker
  })
  const stop = () => workers.forEach(worker => {
    worker.onmessage = worker.onerror = null
    worker.terminate()
  })
  return stop
}
