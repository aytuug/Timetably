import type { Plan } from './plan'

/** Plans live in this browser's own database and nowhere else. */

const PLANS = 'plans'

/** The plan was saved from another tab since it was loaded here. */
export class ChangedElsewhereError extends Error {}

let opened: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('ttexecuter', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(PLANS, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch(e => {
    opened = undefined // so that the next attempt starts afresh
    throw e
  })
  return opened
}

async function run<T>(mode: IDBTransactionMode, work: (plans: IDBObjectStore, done: (result: T) => void) => void): Promise<T> {
  const transaction = (await open()).transaction(PLANS, mode)
  return new Promise((resolve, reject) => {
    let result: T
    work(transaction.objectStore(PLANS), value => (result = value))
    transaction.oncomplete = () => resolve(result)
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new ChangedElsewhereError())
  })
}

export const listPlans = () =>
  run<Plan[]>('readonly', (plans, done) => {
    const request = plans.getAll()
    request.onsuccess = () => done((request.result as Plan[]).sort((a, b) => b.updatedAt - a.updatedAt))
  })

export const loadPlan = (id: string) =>
  run<Plan | undefined>('readonly', (plans, done) => {
    const request = plans.get(id)
    request.onsuccess = () => done(request.result)
  })

export async function createPlan({ input, lessons = [], exams, alternatives, variant, office }: Pick<Plan, 'input'> & Partial<Plan>): Promise<Plan> {
  // Asks the browser not to clear this away when the disk fills up. It may say no; plans are saved either way.
  void navigator.storage?.persist?.()
  const plan: Plan = { id: crypto.randomUUID(), input, lessons, ...(exams && { exams }), ...(alternatives && { alternatives }), ...(variant && { variant }), ...(office && { office }), updatedAt: Date.now() }
  await run<void>('readwrite', plans => plans.add(plan))
  return plan
}

/** @returns the plan as saved, which the next save has to be based on */
export async function savePlan(plan: Plan): Promise<Plan> {
  const saved = { ...plan, updatedAt: Math.max(Date.now(), plan.updatedAt + 1) }
  await run<void>('readwrite', plans => {
    const request = plans.get(plan.id)
    request.onsuccess = () => {
      if (request.result?.updatedAt === plan.updatedAt) plans.put(saved)
      else plans.transaction.abort()
    }
  })
  return saved
}

export const deletePlan = (id: string) => run<void>('readwrite', plans => plans.delete(id))
