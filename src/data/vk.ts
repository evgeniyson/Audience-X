import type { Account, RawFollower } from '../types'

/** Клиент к нашим серверным функциям /api/vk/* (сам VK API из браузера недоступен — нет CORS, и ключ должен оставаться на сервере). */

export interface VkResolved {
  account: Account
  available: boolean
  reason?: string
}

export class VkClientError extends Error {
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
    throw new VkClientError(0, 'Нет связи с сервером. Проверьте интернет.')
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new VkClientError(res.status, data.error ?? `Ошибка сервера ${res.status}`)
  return data
}

/** Похоже ли введённое на ссылку/имя VK. */
export function looksLikeVk(input: string): boolean {
  const s = input.trim()
  return /(^|\/\/|\b)(m\.)?vk\.(com|ru)\//i.test(s) || /^(club|public|event|id)\d+$/i.test(s) || /^-\d+$/.test(s)
}

export function resolveVk(query: string, signal?: AbortSignal): Promise<VkResolved> {
  return getJson<VkResolved>(`/api/vk/resolve?q=${encodeURIComponent(query)}`, signal)
}

export async function vkAvailable(): Promise<boolean> {
  try {
    const r = await getJson<{ vk: boolean }>('/api/health')
    return r.vk
  } catch {
    return false
  }
}

interface MembersPage {
  total: number
  items: RawFollower[]
  next: number | null
}

const STEP = 4000 // человек за один запрос к нашей функции (4 страницы VK)
const CONCURRENCY = 3 // запросов одновременно: VK разрешает ~3 запроса в секунду
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Подгружает подписчиков параллельными порциями по 4 000 и отдаёт их по мере готовности.
 * Общее число известно заранее (из карточки сообщества), поэтому смещения планируются сразу.
 */
export async function* loadVkMembers(account: Account, signal: AbortSignal): AsyncGenerator<RawFollower[]> {
  if (!account.sourceId) throw new Error('Нет id сообщества')
  const limit = account.loadLimit ?? 50_000
  let end = Math.max(1, Math.min(account.followersCount, limit))
  const offsets: number[] = []
  for (let o = 0; o < end; o += STEP) offsets.push(o)

  const fetchPage = async (offset: number, attempt = 0): Promise<MembersPage> => {
    try {
      return await getJson<MembersPage>(`/api/vk/members?source=${encodeURIComponent(account.sourceId!)}&offset=${offset}&pages=${STEP / 1000}`, signal)
    } catch (e) {
      // Временные сбои (лимит запросов VK, сеть) — пробуем ещё пару раз.
      if (!signal.aborted && attempt < 2 && e instanceof VkClientError && (e.status === 429 || e.status === 0 || e.status >= 500)) {
        await sleep(1500 * (attempt + 1))
        return fetchPage(offset, attempt + 1)
      }
      throw e
    }
  }

  const pending = new Map<number, Promise<{ offset: number; page: MembersPage }>>()
  let next = 0
  const launch = () => {
    const offset = offsets[next++]
    pending.set(offset, fetchPage(offset).then((page) => ({ offset, page })))
  }

  while (pending.size < CONCURRENCY && next < offsets.length) {
    launch()
    if (next < offsets.length) await sleep(400)
  }
  while (pending.size) {
    if (signal.aborted) return
    const { offset, page } = await Promise.race(pending.values())
    pending.delete(offset)
    // Если в сообществе стало больше людей, чем было в карточке, — догружаем хвост.
    const realEnd = Math.min(page.total, limit)
    while (realEnd > end) {
      offsets.push(end)
      end += STEP
    }
    if (next < offsets.length) launch()
    yield page.items
  }
}
