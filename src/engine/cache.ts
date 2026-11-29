/**
 * Кеш загруженных сообществ в IndexedDB (в браузере пользователя).
 * Хранит последние 5 сообществ: страницы подписчиков и списки id для пересечений.
 * Если IndexedDB недоступен (приватный режим) — всё просто работает без кеша.
 */
import type { Account, RawFollower } from '../types'

export interface CacheMeta {
  sourceId: string
  account: Account
  savedAt: number
  /** Смещения страниц, которые лежат в кеше. */
  offsets: number[]
  loaded: number
  complete: boolean
}

const DB_NAME = 'audiencex'
const KEEP = 5
let dbPromise: Promise<IDBDatabase | null> | null = null

function db(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1)
        req.onupgradeneeded = () => {
          const d = req.result
          if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'sourceId' })
          if (!d.objectStoreNames.contains('pages')) d.createObjectStore('pages')
          if (!d.objectStoreNames.contains('ids')) d.createObjectStore('ids')
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  }
  return dbPromise
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const d = await db()
    if (!d) return undefined
    return await wrap(fn(d.transaction(store, mode).objectStore(store)))
  } catch {
    return undefined
  }
}

const pageKey = (sourceId: string, offset: number) => `${sourceId}|${String(offset).padStart(8, '0')}`

export const getMeta = (sourceId: string) => tx<CacheMeta | undefined>('meta', 'readonly', (s) => s.get(sourceId))
export const getPage = (sourceId: string, offset: number) => tx<RawFollower[] | undefined>('pages', 'readonly', (s) => s.get(pageKey(sourceId, offset)))
export const putPage = (sourceId: string, offset: number, items: RawFollower[]) => tx('pages', 'readwrite', (s) => s.put(items, pageKey(sourceId, offset)))
export const listMeta = async () => (await tx<CacheMeta[]>('meta', 'readonly', (s) => s.getAll())) ?? []

export interface CachedIds {
  ids: Uint32Array
  total: number
  savedAt: number
}
export const getIds = (sourceId: string) => tx<CachedIds | undefined>('ids', 'readonly', (s) => s.get(sourceId))
export const putIds = (sourceId: string, v: CachedIds) => tx('ids', 'readwrite', (s) => s.put(v, sourceId))

export async function deleteCommunity(sourceId: string) {
  await tx('pages', 'readwrite', (s) => s.delete(IDBKeyRange.bound(`${sourceId}|`, `${sourceId}|￿`)))
  await tx('meta', 'readwrite', (s) => s.delete(sourceId))
}

export async function putMeta(meta: CacheMeta) {
  await tx('meta', 'readwrite', (s) => s.put(meta))
  // Оставляем только последние KEEP сообществ.
  const all = (await listMeta()).sort((a, b) => b.savedAt - a.savedAt)
  for (const old of all.slice(KEEP)) await deleteCommunity(old.sourceId)
  const ids = (await tx<IDBValidKey[]>('ids', 'readonly', (s) => s.getAllKeys())) ?? []
  if (ids.length > KEEP * 2) for (const k of ids.slice(0, ids.length - KEEP * 2)) await tx('ids', 'readwrite', (s) => s.delete(k))
}

export async function clearAll() {
  for (const store of ['meta', 'pages', 'ids']) await tx(store, 'readwrite', (s) => s.clear())
}
