/**
 * Фоновый поток: загрузка (VK, демо, кеш), обогащение, фильтрация, раскладки 3D.
 * Главный поток не держит массив подписчиков и не подвисает даже на сотнях тысяч людей.
 */
import { AudienceStore } from './store'
import { computeBubbles } from './bubbles'
import * as cache from './cache'
import { generateFollowers } from '../data/mock'
import type { Account, RawFollower } from '../types'
import type { Api, ApiName, Request, Response as WorkerResponse, WorkerEvent } from './protocol'

/** Минимальный тип глобального объекта воркера (DOM-типы проекта описывают window). */
const ctx = self as unknown as {
  postMessage(message: unknown, transfer?: Transferable[]): void
  onmessage: ((e: MessageEvent<Request>) => void) | null
}

let store = new AudienceStore()
/** Маска последнего фильтра — по ней строятся пузыри. */
let lastMask: Uint8Array | null = null
let session = 0
let loader: AbortController | null = null
const overlapLoads = new Map<string, Promise<number>>()

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function emit(e: WorkerEvent) {
  ctx.postMessage(e satisfies WorkerResponse)
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { signal })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new HttpError(0, 'Нет связи с сервером. Проверьте интернет.')
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new HttpError(res.status, data.error ?? `Ошибка сервера ${res.status}`)
  return data
}

async function retrying<T>(fn: () => Promise<T>, signal: AbortSignal, attempts = 3): Promise<T> {
  for (let a = 0; ; a++) {
    try {
      return await fn()
    } catch (e) {
      // 423 — VK заблокировал метод (ошибка 9): повторы только продлевают блок, поэтому не повторяем.
      const temporary = e instanceof HttpError && (e.status === 0 || e.status === 429 || e.status >= 500)
      if (signal.aborted || !temporary || a >= attempts - 1) throw e
      await sleep(1500 * (a + 1))
    }
  }
}

/**
 * Запускает задачи по смещениям параллельно (не больше `concurrency` одновременно, с паузой между стартами —
 * VK разрешает ~3 запроса в секунду) и отдаёт результаты по мере готовности.
 */
/**
 * Запускает задачи по смещениям: не больше `concurrency` одновременно и не чаще одной в `minIntervalMs`
 * (+ случайная пауза). Результаты отдаёт по мере готовности.
 */
async function* parallel<T>(
  offsets: number[],
  opts: { concurrency: number; minIntervalMs: number },
  run: (offset: number) => Promise<T>,
  signal: AbortSignal,
  more?: (r: T) => number[],
) {
  const pending = new Map<number, Promise<{ offset: number; r: T }>>()
  let next = 0
  let lastLaunch = 0
  const launch = async () => {
    const wait = lastLaunch + opts.minIntervalMs + Math.random() * 400 - Date.now()
    if (wait > 0) await sleep(wait)
    lastLaunch = Date.now()
    const offset = offsets[next++]
    pending.set(
      offset,
      run(offset).then((r) => ({ offset, r })),
    )
  }
  while (pending.size < opts.concurrency && next < offsets.length && !signal.aborted) await launch()
  while (pending.size) {
    if (signal.aborted) return
    const { offset, r } = await Promise.race(pending.values())
    pending.delete(offset)
    if (more) offsets.push(...more(r))
    yield { offset, r }
    if (next < offsets.length && !signal.aborted) await launch()
  }
}

/**
 * Темп запросов к VK. groups.getMembers VK ограничивает строже всего (≈2,5 вызова/с → блок на сутки),
 * поэтому сообщества грузим по одному запросу на 3 страницы не чаще раза в ~3,3 с (≈0,9 вызова в секунду).
 */
const PACE = {
  group: { step: 3000, pages: 3, concurrency: 1, minIntervalMs: 3300 },
  user: { step: 4000, pages: 4, concurrency: 2, minIntervalMs: 1200 },
  groupIds: { step: 5000, pages: 5, concurrency: 1, minIntervalMs: 5500 },
  userIds: { step: 10000, pages: 10, concurrency: 1, minIntervalMs: 2500 },
}

// ───────────────────────── загрузка аудитории ─────────────────────────

async function loadVk(account: Account, limit: number, refresh: boolean, sess: number, signal: AbortSignal) {
  const sourceId = account.sourceId!
  const alive = () => sess === session && !signal.aborted

  if (!refresh) {
    const meta = await cache.getMeta(sourceId)
    if (meta && meta.offsets.length) {
      const total = Math.min(meta.account.followersCount, limit)
      for (const offset of [...meta.offsets].sort((a, b) => a - b)) {
        const page = await cache.getPage(sourceId, offset)
        if (!alive()) return
        if (page) store.append(page)
        emit({ t: 'progress', session: sess, loaded: store.n, total, done: false, fromCache: true, cachedAt: meta.savedAt })
        await sleep(0)
      }
      emit({ t: 'progress', session: sess, loaded: store.n, total, done: true, fromCache: true, cachedAt: meta.savedAt, stopped: !meta.complete })
      return
    }
  }

  const pace = sourceId.startsWith('group:') ? PACE.group : PACE.user
  const STEP = pace.step
  let end = Math.max(1, Math.min(account.followersCount, limit))
  const offsets: number[] = []
  for (let o = 0; o < end; o += STEP) offsets.push(o)
  const done: number[] = []
  let failed: string | undefined

  type Page = { total: number; items: RawFollower[]; next: number | null }
  const fetchPage = (offset: number) =>
    retrying(() => getJson<Page>(`/api/vk/members?source=${encodeURIComponent(sourceId)}&offset=${offset}&pages=${pace.pages}`, signal), signal)

  try {
    for await (const { offset, r } of parallel(offsets, pace, fetchPage, signal, (page) => {
      // В сообществе больше людей, чем было в карточке, — догружаем хвост.
      const add: number[] = []
      const realEnd = Math.min(page.total, limit)
      while (realEnd > end) {
        add.push(end)
        end += STEP
      }
      return add
    })) {
      if (!alive()) return
      store.append(r.items)
      done.push(offset)
      void cache.putPage(sourceId, offset, r.items)
      emit({ t: 'progress', session: sess, loaded: store.n, total: end, done: false })
    }
  } catch (e) {
    if (!alive()) {
      // остановлено пользователем — сохраняем то, что успели
    } else failed = e instanceof Error ? e.message : String(e)
  }
  if (sess !== session) return
  if (done.length) await cache.putMeta({ sourceId, account, savedAt: Date.now(), offsets: done, loaded: store.n, complete: !failed && !signal.aborted })
  emit({ t: 'progress', session: sess, loaded: store.n, total: end, done: true, error: failed, stopped: signal.aborted })
}

async function loadDemo(account: Account, limit: number, sess: number, signal: AbortSignal) {
  const total = Math.min(account.followersCount, limit)
  for await (const batch of generateFollowers(account, 4000, signal, 25, limit)) {
    if (sess !== session) return
    store.append(batch)
    emit({ t: 'progress', session: sess, loaded: store.n, total, done: false })
  }
  if (sess === session) emit({ t: 'progress', session: sess, loaded: store.n, total, done: true, stopped: signal.aborted })
}

// ───────────────────────── пересечения сообществ ─────────────────────────

/** Сколько id второго сообщества загружаем для сравнения (бережно к лимитам VK: ~1 000 id в секунду). */
const OVERLAP_LIMIT = 300_000

async function loadOverlap(sourceId: string, refresh: boolean): Promise<number> {
  if (!refresh) {
    const c = await cache.getIds(sourceId)
    if (c && Date.now() - c.savedAt < 3 * 86_400_000) {
      store.setOverlap(sourceId, c.ids)
      emit({ t: 'overlap-progress', sourceId, loaded: c.ids.length, total: c.total, done: true })
      return c.ids.length
    }
  }
  const ctl = new AbortController()
  type Page = { total: number; ids: number[]; next: number | null }
  const pace = sourceId.startsWith('group:') ? PACE.groupIds : PACE.userIds
  const get = (offset: number) =>
    retrying(() => getJson<Page>(`/api/vk/ids?source=${encodeURIComponent(sourceId)}&offset=${offset}&pages=${pace.pages}`, ctl.signal), ctl.signal)
  const first = await get(0)
  const all: number[] = [...first.ids]
  const total = first.total
  emit({ t: 'overlap-progress', sourceId, loaded: all.length, total, done: false })
  if (first.next !== null) {
    const offsets: number[] = []
    for (let o = first.next; o < Math.min(total, OVERLAP_LIMIT); o += pace.step) offsets.push(o)
    await sleep(pace.minIntervalMs)
    for await (const { r } of parallel(offsets, pace, get, ctl.signal)) {
      for (const id of r.ids) all.push(id)
      emit({ t: 'overlap-progress', sourceId, loaded: all.length, total, done: false })
    }
  }
  const ids = Uint32Array.from(all)
  store.setOverlap(sourceId, ids)
  void cache.putIds(sourceId, { ids, total, savedAt: Date.now() })
  emit({ t: 'overlap-progress', sourceId, loaded: ids.length, total, done: true })
  return ids.length
}

// ───────────────────────── обработчики ─────────────────────────

type Handlers = { [K in ApiName]: (req: Api[K]['req']) => Promise<Api[K]['res']> | Api[K]['res'] }

const handlers: Handlers = {
  open({ account, limit, refresh }) {
    loader?.abort()
    loader = new AbortController()
    session++
    store = new AudienceStore()
    lastMask = null
    store.profileBase = account.platform === 'vk' ? 'https://vk.com/' : ''
    overlapLoads.clear()
    const sess = session
    if (account.platform === 'vk') void loadVk(account, limit, !!refresh, sess, loader.signal)
    else if (account.platform === 'demo') void loadDemo(account, limit, sess, loader.signal)
    return { session: sess }
  },
  append({ raws }) {
    store.append(raws)
    emit({ t: 'progress', session, loaded: store.n, total: store.n, done: true })
    return { n: store.n }
  },
  stop() {
    loader?.abort()
    return { n: store.n }
  },
  filter({ filters, now }) {
    const r = store.filter(filters, now)
    lastMask = r.mask.slice()
    return r
  },
  rows({ indices }) {
    return store.rows(indices)
  },
  lookup({ usernames }) {
    return store.lookup(usernames)
  },
  csv({ indices }) {
    return store.csv(indices)
  },
  bubbles({ levels, color, now }) {
    return computeBubbles(store, lastMask, levels, color, now)
  },
  async overlap({ sourceId, refresh }) {
    if (store.hasOverlap(sourceId) && !refresh) return { size: 1 }
    let p = overlapLoads.get(sourceId)
    if (!p || refresh) {
      p = loadOverlap(sourceId, !!refresh)
      overlapLoads.set(sourceId, p)
    }
    try {
      return { size: await p }
    } catch (e) {
      overlapLoads.delete(sourceId)
      emit({ t: 'overlap-progress', sourceId, loaded: 0, total: 0, done: true, error: e instanceof Error ? e.message : String(e) })
      throw e
    }
  },
  removeOverlap({ sourceId }) {
    store.removeOverlap(sourceId)
    overlapLoads.delete(sourceId)
    return { ok: true }
  },
  async clearCache() {
    await cache.clearAll()
    return { ok: true }
  },
}

/** Что можно передать без копирования. */
function transferables(data: unknown): Transferable[] {
  const out: Transferable[] = []
  if (data instanceof Int32Array) out.push(data.buffer)
  else if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>
    if (d.indices instanceof Int32Array) out.push(d.indices.buffer)
    if (d.mask instanceof Uint8Array) out.push(d.mask.buffer)
    for (const k of ['positions', 'sizes', 'colors', 'order']) {
      const v = d[k]
      if (v instanceof Float32Array || v instanceof Int32Array) out.push(v.buffer)
    }
  }
  return out
}

ctx.onmessage = async (e: MessageEvent<Request>) => {
  const { t, id, ...req } = e.data
  try {
    const fn = handlers[t] as (r: unknown) => unknown
    const data = await fn(req)
    ctx.postMessage({ t: 'res', id, data } satisfies WorkerResponse, transferables(data))
  } catch (err) {
    ctx.postMessage({ t: 'err', id, error: err instanceof Error ? err.message : String(err) } satisfies WorkerResponse)
  }
}
