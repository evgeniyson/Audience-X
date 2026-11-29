/**
 * Связь главного потока с фоновым движком: промисы на запросы + подписка на события загрузки.
 */
import type { Api, ApiName, Response, WorkerEvent } from './protocol'

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
const listeners = new Set<(e: WorkerEvent) => void>()

function get(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module', name: 'audience-engine' })
    worker.onmessage = (e: MessageEvent<Response>) => {
      const m = e.data
      if (m.t === 'res' || m.t === 'err') {
        const p = pending.get(m.id)
        if (!p) return
        pending.delete(m.id)
        if (m.t === 'res') p.resolve(m.data)
        else p.reject(new Error(m.error))
      } else for (const l of listeners) l(m)
    }
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'Ошибка фонового потока'))
      pending.clear()
    }
  }
  return worker
}

export function call<K extends ApiName>(t: K, req: Api[K]['req'], transfer: Transferable[] = []): Promise<Api[K]['res']> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
    get().postMessage({ t, id, ...req }, transfer)
  })
}

export function onEngineEvent(fn: (e: WorkerEvent) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
