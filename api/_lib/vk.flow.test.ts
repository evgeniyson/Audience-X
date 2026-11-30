import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { humanError, loadMembers, resolve } from './vk'

type Handler = (method: string, params: URLSearchParams) => unknown

function stubVk(handler: Handler) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const method = url.split('/method/')[1]
    calls.push(method)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-token')
    const body = handler(method, new URLSearchParams(String(init.body)))
    return new Response(JSON.stringify(body), { status: 200 })
  })
  return calls
}

const user = (id: number, sex: 1 | 2 = 1) => ({ id, first_name: sex === 1 ? 'Анна' : 'Иван', last_name: 'Петрова', sex, bdate: '1.2.1999', domain: `id${id}`, has_photo: 0 })

beforeEach(() => {
  process.env.VK_TOKEN = 'test-token'
})
afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.VK_TOKEN
})

describe('resolve', () => {
  it('находит сообщество по ссылке и проверяет доступность участников', async () => {
    stubVk((method) => {
      if (method === 'utils.resolveScreenName') return { response: { type: 'group', object_id: 99 } }
      if (method === 'groups.getById') return { response: { groups: [{ id: 99, name: 'Cofe Cafe', screen_name: 'cofecafe', members_count: 1000, is_closed: 0, activity: 'Кофейня', city: { title: 'Москва' } }] } }
      if (method === 'groups.getMembers') return { response: { count: 1234, items: [] } }
      throw new Error(method)
    })
    const r = await resolve('https://vk.com/cofecafe')
    expect(r.available).toBe(true)
    expect(r.account.sourceId).toBe('group:99')
    expect(r.account.followersCount).toBe(1234)
    expect(r.account.platform).toBe('vk')
  })

  it('сообщает, что участники скрыты', async () => {
    stubVk((method) => {
      if (method === 'groups.getById') return { response: { groups: [{ id: 5, name: 'Секрет', is_closed: 0 }] } }
      if (method === 'groups.getMembers') return { error: { error_code: 15, error_msg: 'Access denied: group hide members' } }
      throw new Error(method)
    })
    const r = await resolve('club5')
    expect(r.available).toBe(false)
    expect(r.reason).toMatch(/скрыло/)
  })

  it('кратковременное ограничение (29) при проверке не блокирует загрузку', async () => {
    stubVk((method) => {
      if (method === 'groups.getById') return { response: { groups: [{ id: 7, name: 'Кофейня', is_closed: 0, members_count: 500 }] } }
      if (method === 'groups.getMembers') return { error: { error_code: 29, error_msg: 'Rate limit reached' } }
      throw new Error(method)
    })
    const r = await resolve('club7')
    expect(r.available).toBe(true)
    expect(r.account.followersCount).toBe(500)
  })

  it('блок метода (9, flood control) — честно «недоступно», без повторов', async () => {
    const calls = stubVk((method) => {
      if (method === 'groups.getById') return { response: { groups: [{ id: 7, name: 'Кофейня', is_closed: 0, members_count: 500 }] } }
      if (method === 'groups.getMembers') return { error: { error_code: 9, error_msg: 'Flood control' } }
      throw new Error(method)
    })
    const r = await resolve('club7')
    expect(r.available).toBe(false)
    expect(r.reason).toMatch(/ошибка 9/)
    expect(calls.filter((c) => c === 'groups.getMembers')).toHaveLength(1)
  })

  it('загрузка сообщества: не больше 3 вызовов getMembers за запрос', async () => {
    let code = ''
    stubVk((method, p) => {
      if (method === 'execute') {
        code = String(p.get('code'))
        return { response: { count: 100, items: [user(1)], next: 1000 } }
      }
      throw new Error(method)
    })
    await loadMembers('group', 5, 0, 10)
    expect(code).toContain('while (i < 3)')
  })

  it('без ключа — понятная ошибка 503', async () => {
    delete process.env.VK_TOKEN
    const err = await resolve('cofecafe').catch((e) => e)
    expect(humanError(err).status).toBe(503)
  })
})

describe('loadMembers', () => {
  it('грузит пачку через execute и отдаёт смещение для продолжения', async () => {
    const calls = stubVk((method) => {
      if (method === 'execute') return { response: { count: 25000, items: Array.from({ length: 10000 }, (_, i) => user(i + 1, i % 2 ? 2 : 1)), next: 10000 } }
      throw new Error(method)
    })
    const page = await loadMembers('group', 99, 0, 10)
    expect(calls).toEqual(['execute'])
    expect(page.items).toHaveLength(10000)
    expect(page.next).toBe(10000)
    expect(page.items[0].gender).toBe('female')
    expect(page.items[0].age).toBeGreaterThan(20)
  })

  it('если execute недоступен — переходит на обычные запросы и пропускает удалённых', async () => {
    const calls = stubVk((method, p) => {
      if (method === 'execute') return { error: { error_code: 15, error_msg: 'Access denied: execute' } }
      if (method === 'groups.getMembers') {
        const off = Number(p.get('offset'))
        return { response: { count: 1500, items: off === 0 ? [...Array.from({ length: 999 }, (_, i) => user(i + 1)), { id: 1000, first_name: 'DELETED', deactivated: 'deleted' }] : Array.from({ length: 500 }, (_, i) => user(2000 + i, 2)) } }
      }
      throw new Error(method)
    })
    const page = await loadMembers('group', 99, 0)
    expect(calls).toEqual(['execute', 'groups.getMembers', 'groups.getMembers'])
    expect(page.items).toHaveLength(1499)
    expect(page.next).toBeNull()
  })

  it('повторяет запрос при «слишком много запросов в секунду»', async () => {
    let n = 0
    stubVk((method) => {
      if (method === 'execute') return n++ === 0 ? { error: { error_code: 6, error_msg: 'Too many requests per second' } } : { response: { count: 2, items: [user(1), user(2)], next: 1000 } }
      throw new Error(method)
    })
    const page = await loadMembers('group', 1, 0)
    expect(page.items).toHaveLength(2)
    expect(page.next).toBeNull()
  })
})
