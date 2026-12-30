import type { PlanInput } from '../types'
import type { ExamPlan } from './exams'
import { solveExams, type ExamResult } from './solve'

export type ExamRequest = { input: PlanInput; plan: ExamPlan; repair: boolean; milliseconds: number; seed: number }
export type ExamResponse = { type: 'better' | 'done' } & ExamResult

const reply = (response: ExamResponse) => postMessage(response)

onmessage = ({ data }: MessageEvent<ExamRequest>) =>
  reply({ type: 'done', ...solveExams(data.input, data.plan, { ...data, onImprovement: better => reply({ type: 'better', ...better }) }) })
