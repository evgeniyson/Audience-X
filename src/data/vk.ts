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

/** Подгружает подписчиков порциями (до 10 000 за запрос), пока не дойдёт до конца или лимита. */
export async function* loadVkMembers(account: Account, signal: AbortSignal): AsyncGenerator<RawFollower[]> {
  if (!account.sourceId) throw new Error('Нет id сообщества')
  let offset: number | null = 0
  while (offset !== null) {
    if (signal.aborted) return
    const page: { total: number; items: RawFollower[]; next: number | null } = await getJson(
      `/api/vk/members?source=${encodeURIComponent(account.sourceId)}&offset=${offset}`,
      signal,
    )
    yield page.items
    offset = page.next
  }
}
