import type { Account, Filters, Follower, GalaxyColor, GalaxyLayout, RawFollower } from '../types'
import type { FilterResult } from './store'
import type { GalaxyColorData, GalaxyLayoutData } from './layout'

/** Запросы главного потока к воркеру и ответы на них. */
export interface Api {
  open: { req: { account: Account; limit: number; refresh?: boolean }; res: { session: number } }
  append: { req: { raws: RawFollower[] }; res: { n: number } }
  stop: { req: Record<string, never>; res: { n: number } }
  filter: { req: { filters: Filters; now: number }; res: FilterResult }
  rows: { req: { indices: number[] }; res: Follower[] }
  lookup: { req: { usernames: string[] }; res: Int32Array }
  csv: { req: { indices: Int32Array | number[] }; res: string }
  galaxy: { req: { layout: GalaxyLayout; color: GalaxyColor; now: number }; res: { layout: GalaxyLayoutData; colors: GalaxyColorData } }
  overlap: { req: { sourceId: string; refresh?: boolean }; res: { size: number } }
  removeOverlap: { req: { sourceId: string }; res: { ok: true } }
  clearCache: { req: Record<string, never>; res: { ok: true } }
}

export type ApiName = keyof Api

export type Request = { [K in ApiName]: { t: K; id: number } & Api[K]['req'] }[ApiName]

/** События, которые воркер шлёт сам. */
export type WorkerEvent =
  | {
      t: 'progress'
      session: number
      loaded: number
      total: number
      done: boolean
      error?: string
      fromCache?: boolean
      cachedAt?: number
      stopped?: boolean
    }
  | { t: 'overlap-progress'; sourceId: string; loaded: number; total: number; done: boolean; error?: string }

export type Response = { t: 'res'; id: number; data: unknown } | { t: 'err'; id: number; error: string } | WorkerEvent
