import type { Lesson, PlanInput } from '../types'
import { weightOf, DEFAULT_WEIGHTS } from './evaluate'
import type { Problem } from './lessons'
import { HARD, Placements } from './placements'

export type Options = {
  milliseconds: number
  seed?: number
  /** Repair this timetable, changing as little as possible. Lessons missing from it are added. */
  current?: Lesson[]
  /** Called a few times a second at most, with the best timetable so far. */
  onImprovement?: (result: Result) => void
}

/** Costs of the same problem can be compared: lower is better, and the hard rules come first. */
export type Result = { lessons: Lesson[]; cost: number }

const REPORT_INTERVAL = 300
const FINAL_TEMPERATURE = 2
/** Moving a lesson of a published timetable has to be worth this much. */
const CHANGE_COST = 15
/** Repairs start cooler, or the old timetable would be forgotten before the search settles. */
const REPAIR_FREEDOM = 0.2

/**
 * Simulated annealing: tries random small changes, always keeps those that help, and those that do harm with a
 * chance that shrinks with the harm and with time. Accepting some harm early on is what gets it out of dead ends.
 *
 * Uses all the time it is given unless it finds a perfect timetable. The result may still break rules: check it.
 */
export function solve(input: PlanInput, problem: Problem, options: Options): Result {
  const placements = new Placements(input, problem, options.current, CHANGE_COST)
  const random = randomNumbers(options.seed ?? 0)
  const genes = placements.genesOf(options.current ?? [], placements.randomGenes(random))
  let cost = placements.cost(genes)
  let best = cost
  const bestGenes = genes.slice()

  // While searching, a hard breach costs only about twice the worst soft one. If it cost infinitely more, the search
  // could never pass through a slightly invalid timetable on the way to a better one.
  const hard = searchCostOfHard(input, problem)
  const firstTemperature = Math.max(FINAL_TEMPERATURE, (hard / 2) * (options.current ? REPAIR_FREEDOM : 1))
  let temperature = firstTemperature
  const acceptable = (change: number) => {
    if (change <= 0) return true
    const hardPart = Math.round(change / HARD)
    const harm = hardPart * hard + (change - hardPart * HARD)
    return harm <= 0 || random() < Math.exp(-harm / temperature)
  }

  const start = performance.now()
  let reported = start
  let news = false
  for (let step = 0; best > 0 && placements.count > 0; step++) {
    if (step % 256 === 0) {
      const now = performance.now()
      const progress = (now - start) / options.milliseconds
      if (progress >= 1) break
      temperature = firstTemperature * (FINAL_TEMPERATURE / firstTemperature) ** progress
      if (news && now - reported >= REPORT_INTERVAL) {
        options.onImprovement?.({ lessons: placements.lessonsFrom(bestGenes), cost: best })
        reported = now
        news = false
      }
    }
    cost += random() < 0.5 ? tryMove(placements, genes, random, acceptable) : trySwap(placements, genes, random, acceptable)
    if (cost < best) {
      best = cost
      bestGenes.set(genes)
      news = true
    }
  }
  return { lessons: placements.lessonsFrom(bestGenes), cost: best }
}

function searchCostOfHard(input: PlanInput, problem: Problem): number {
  const largestGroup = Math.max(1, ...problem.groups.map(g => g.size))
  const softCosts = Object.keys(DEFAULT_WEIGHTS).map(
    rule => weightOf(input, rule).soft * (rule === 'Student gaps' ? largestGroup : 1),
  )
  return Math.max(100, 2 * Math.max(...softCosts))
}

/** Gives one lesson another time or another room. Returns the change in cost, zero if undone. */
function tryMove(placements: Placements, genes: Int32Array, random: () => number, acceptable: (change: number) => boolean) {
  const i = Math.floor(random() * placements.count)
  const oldStart = genes[2 * i]
  const oldRoom = genes[2 * i + 1]
  const change =
    random() < 0.5
      ? placements.move(genes, i, placements.randomStart(i, random), oldRoom)
      : placements.move(genes, i, oldStart, placements.randomRoom(i, random))
  if (acceptable(change)) return change
  genes[2 * i] = oldStart
  genes[2 * i + 1] = oldRoom
  return 0
}

/** Exchanges two lessons' times, the only way to rearrange a week without free periods. */
function trySwap(placements: Placements, genes: Int32Array, random: () => number, acceptable: (change: number) => boolean) {
  const a = Math.floor(random() * placements.count)
  const b = Math.floor(random() * placements.count)
  const oldA = genes[2 * a]
  const oldB = genes[2 * b]
  const newA = placements.sameSlot(a, oldB)
  const newB = placements.sameSlot(b, oldA)
  if (a === b || newA < 0 || newB < 0) return 0
  const change =
    placements.move(genes, a, newA, genes[2 * a + 1]) + placements.move(genes, b, newB, genes[2 * b + 1])
  if (acceptable(change)) return change
  genes[2 * a] = oldA
  genes[2 * b] = oldB
  return 0
}

/** The sfc32 generator: unlike Math.random it can be seeded, which makes runs repeatable. */
export function randomNumbers(seed: number): () => number {
  let a = 0x9e3779b9
  let b = 0x243f6a88
  let c = seed | 0
  let counter = 1
  const next = () => {
    const result = (a + b + counter) | 0
    counter = (counter + 1) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = ((c << 21) | (c >>> 11)) + result | 0
    return (result >>> 0) / 2 ** 32
  }
  for (let i = 0; i < 12; i++) next()
  return next
}
