/**
 * Тонкий серверный клиент VK API.
 * Токен (сервисный ключ приложения VK) живёт только на сервере — в переменной окружения VK_TOKEN —
 * и передаётся в VK заголовком Authorization. В браузер он не попадает.
 * Ничего не сохраняется: функции только пересылают и упрощают ответы VK.
 */
import type { Account, DeviceGroup, RawFollower } from '../../src/types'

const API = 'https://api.vk.com/method/'
export const VK_VERSION = '5.199'
const PAGE = 1000
/** Сколько подписчиков максимум отдаёт сервер (браузер сам выбирает лимит под мощность устройства). */
export const LOAD_LIMIT = 300_000

export class VkError extends Error {
  code: number
  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function vk<T>(method: string, params: Record<string, string | number | undefined>): Promise<T> {
  const token = process.env.VK_TOKEN
  if (!token) throw new VkError(-1, 'VK_TOKEN не задан на сервере')
  const body = new URLSearchParams({ v: VK_VERSION })
  for (const [k, v] of Object.entries(params)) if (v !== undefined) body.set(k, String(v))

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + method, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    })
    if (!res.ok) throw new VkError(-2, `VK API ответил HTTP ${res.status}`)
    const json = (await res.json()) as { response?: T; error?: { error_code: number; error_msg: string } }
    if (json.error) {
      // 6 — слишком много запросов в секунду: подождать и повторить.
      if (json.error.error_code === 6 && attempt < 4) {
        await sleep(350 * (attempt + 1))
        continue
      }
      throw new VkError(json.error.error_code, json.error.error_msg)
    }
    return json.response as T
  }
}

/** Понятные пользователю тексты для частых ошибок VK. */
export function humanError(e: unknown): { status: number; error: string; code?: number } {
  if (!(e instanceof VkError)) return { status: 500, error: 'Не удалось связаться с ВКонтакте. Попробуйте ещё раз.' }
  switch (e.code) {
    case -1:
      return { status: 503, error: 'ВКонтакте ещё не подключён: на сервере не задан ключ VK_TOKEN.', code: e.code }
    case 5:
      return { status: 503, error: 'Ключ VK недействителен или отозван. Обновите VK_TOKEN.', code: e.code }
    case 15:
    case 203:
      return { status: 403, error: 'Сообщество скрыло список участников или закрыто — VK не отдаёт его.', code: e.code }
    case 18:
      return { status: 404, error: 'Страница удалена или заблокирована.', code: e.code }
    case 30:
      return { status: 403, error: 'Это закрытый профиль — его подписчики недоступны.', code: e.code }
    case 9:
      return {
        status: 423,
        error:
          'ВКонтакте временно ограничил загрузку участников сообществ для подключённого ключа (ошибка 9 «Flood control»). Обычно это снимается в течение суток. Подписчики личных страниц и сообщества из кеша доступны.',
        code: e.code,
      }
    case 29:
      return { status: 429, error: 'VK временно ограничил количество запросов. Попробуйте через несколько минут.', code: e.code }
    case 100:
    case 113:
      return { status: 404, error: 'Не нашёл такое сообщество или страницу во ВКонтакте.', code: e.code }
    default:
      return { status: 502, error: `Ошибка VK ${e.code}: ${e.message}`, code: e.code }
  }
}

/**
 * Разбирает то, что ввёл человек: ссылку, @имя, короткое имя, club123, public123, id123, -123.
 * Возвращает короткое имя или числовой id с подсказкой типа.
 */
export function parseVkInput(input: string): { name: string; hint?: 'group' | 'user'; id?: number } | null {
  let s = input.trim()
  if (!s) return null
  s = s.replace(/^https?:\/\//i, '').replace(/^(m\.|www\.)/i, '')
  s = s.replace(/^vk\.(com|ru)\//i, '')
  s = s.replace(/^@/, '').split(/[?#/]/)[0].trim().toLowerCase()
  if (!s) return null
  let m = s.match(/^(?:club|public|event)(\d+)$/)
  if (m) return { name: s, hint: 'group', id: Number(m[1]) }
  m = s.match(/^-(\d+)$/)
  if (m) return { name: `club${m[1]}`, hint: 'group', id: Number(m[1]) }
  m = s.match(/^id(\d+)$/)
  if (m) return { name: s, hint: 'user', id: Number(m[1]) }
  if (!/^[a-z0-9_.]{2,64}$/.test(s)) return null
  return { name: s }
}

interface VkCity {
  title?: string
}

export interface VkUser {
  id: number
  first_name?: string
  last_name?: string
  deactivated?: string
  is_closed?: boolean
  sex?: 0 | 1 | 2
  bdate?: string
  city?: VkCity
  photo_100?: string
  photo_200?: string
  has_photo?: 0 | 1
  domain?: string
  status?: string
  verified?: 0 | 1
  followers_count?: number
  country?: VkCity
  last_seen?: { time?: number; platform?: number }
  relation?: number
  occupation?: { type?: 'work' | 'school' | 'university'; name?: string }
}

export interface VkGroup {
  id: number
  name: string
  screen_name?: string
  is_closed?: 0 | 1 | 2
  deactivated?: string
  type?: string
  photo_200?: string
  members_count?: number
  description?: string
  activity?: string
  city?: VkCity
  verified?: 0 | 1
}

export const USER_FIELDS = 'sex,bdate,city,country,photo_100,has_photo,domain,status,verified,last_seen,relation,occupation,followers_count'

/** Возраст по дате рождения VK «Д.М.ГГГГ». Если год скрыт («Д.М») — неизвестен. */
export function ageFromBdate(bdate: string | undefined, now = new Date()): number | undefined {
  const m = bdate?.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  if (!m) return undefined
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  let age = now.getFullYear() - y
  if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) age--
  return age >= 10 && age <= 100 ? age : undefined
}

/** Платформа последнего визита VK → группа устройств. */
export function deviceFromPlatform(p: number | undefined): DeviceGroup | undefined {
  switch (p) {
    case 2:
    case 3:
      return 'ios'
    case 4:
      return 'android'
    case 1:
    case 5:
      return 'mobile-web'
    case 6:
    case 7:
      return 'desktop'
    default:
      return undefined
  }
}

export function mapUser(u: VkUser): RawFollower | null {
  if (u.deactivated) return null
  const handle = u.domain || `id${u.id}`
  const hasPhoto = u.has_photo !== undefined ? u.has_photo === 1 : !!u.photo_100 && !/camera_|deactivated|\/images\//.test(u.photo_100)
  return {
    id: `vk${u.id}`,
    username: handle,
    fullName: `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim(),
    bio: u.status ?? '',
    isPrivate: !!u.is_closed,
    isVerified: u.verified === 1,
    hasAvatar: hasPhoto,
    photoUrl: hasPhoto ? u.photo_100 : undefined,
    city: u.city?.title || undefined,
    gender: u.sex === 1 ? 'female' : u.sex === 2 ? 'male' : undefined,
    age: ageFromBdate(u.bdate),
    profileUrl: `https://vk.com/${handle}`,
    vkId: u.id,
    country: u.country?.title || undefined,
    relation: u.relation && u.relation >= 1 && u.relation <= 8 ? u.relation : undefined,
    lastSeen: u.last_seen?.time ? u.last_seen.time * 1000 : undefined,
    device: deviceFromPlatform(u.last_seen?.platform),
    occupation: u.occupation?.name?.trim() || undefined,
    occupationType: u.occupation?.name ? u.occupation.type : undefined,
    followers: u.followers_count,
    ...birthDayMonth(u.bdate),
  }
}

/** День и месяц рождения — известны, даже если год скрыт («15.8»). */
export function birthDayMonth(bdate: string | undefined): { birthDay?: number; birthMonth?: number } {
  const m = bdate?.match(/^(\d{1,2})\.(\d{1,2})(?:\.\d{4})?$/)
  if (!m) return {}
  const d = Number(m[1])
  const mo = Number(m[2])
  return d >= 1 && d <= 31 && mo >= 1 && mo <= 12 ? { birthDay: d, birthMonth: mo } : {}
}

function hue(id: number): number {
  return (id * 47) % 360
}

export function groupToAccount(g: VkGroup): Account {
  const handle = g.screen_name || `club${g.id}`
  return {
    platform: 'vk',
    username: handle,
    fullName: g.name,
    category: g.activity || (g.type === 'page' ? 'Публичная страница' : g.type === 'event' ? 'Мероприятие' : 'Сообщество'),
    bio: (g.description ?? '').slice(0, 280),
    city: g.city?.title ?? '',
    followersCount: g.members_count ?? 0,
    followingCount: 0,
    postsCount: 0,
    isVerified: g.verified === 1,
    isDemo: false,
    hue: hue(g.id),
    photoUrl: g.photo_200,
    profileUrl: `https://vk.com/${handle}`,
    sourceId: `group:${g.id}`,
    loadLimit: LOAD_LIMIT,
  }
}

export function userToAccount(u: VkUser): Account {
  const handle = u.domain || `id${u.id}`
  return {
    platform: 'vk',
    username: handle,
    fullName: `${u.first_name ?? ''} ${u.last_name ?? ''}`.trim(),
    category: 'Личная страница',
    bio: u.status ?? '',
    city: u.city?.title ?? '',
    followersCount: u.followers_count ?? 0,
    followingCount: 0,
    postsCount: 0,
    isVerified: u.verified === 1,
    isDemo: false,
    hue: hue(u.id),
    photoUrl: u.photo_200,
    profileUrl: `https://vk.com/${handle}`,
    sourceId: `user:${u.id}`,
    loadLimit: LOAD_LIMIT,
  }
}

export interface Resolved {
  account: Account
  /** Можно ли загрузить подписчиков; если нет — почему. */
  available: boolean
  reason?: string
}

async function probeMembers(kind: 'group' | 'user', id: number): Promise<{ available: boolean; reason?: string; count?: number }> {
  try {
    const r =
      kind === 'group'
        ? await vk<{ count: number }>('groups.getMembers', { group_id: id, count: 0 })
        : await vk<{ count: number }>('users.getFollowers', { user_id: id, count: 0 })
    return { available: true, count: r.count }
  } catch (e) {
    const h = humanError(e)
    if (h.status === 503) throw e
    // Кратковременные ограничения (6, 29) не блокируют: загрузка сама подождёт и повторит.
    if (e instanceof VkError && [6, 29].includes(e.code)) return { available: true }
    return { available: false, reason: h.error }
  }
}

export async function resolve(input: string): Promise<Resolved> {
  const parsed = parseVkInput(input)
  if (!parsed) throw new VkError(100, 'bad input')

  let kind = parsed.hint
  let id = parsed.id
  if (!kind || !id) {
    const r = await vk<{ type?: string; object_id?: number } | []>('utils.resolveScreenName', { screen_name: parsed.name })
    if (Array.isArray(r) || !r?.type || !r.object_id) throw new VkError(100, 'not found')
    if (r.type === 'user') kind = 'user'
    else if (r.type === 'group' || r.type === 'page' || r.type === 'event') kind = 'group'
    else throw new VkError(100, 'unsupported type')
    id = r.object_id
  }

  if (kind === 'group') {
    const r = await vk<{ groups?: VkGroup[] } | VkGroup[]>('groups.getById', {
      group_id: id,
      fields: 'members_count,description,activity,city,verified,screen_name,photo_200',
    })
    const g = Array.isArray(r) ? r[0] : r.groups?.[0]
    if (!g || g.deactivated) throw new VkError(18, 'deactivated')
    const account = groupToAccount(g)
    if (g.is_closed) return { account, available: false, reason: 'Это закрытое сообщество — VK не отдаёт список участников.' }
    const probe = await probeMembers('group', g.id)
    if (probe.count !== undefined) account.followersCount = probe.count
    return { account, ...probe }
  }

  const users = await vk<VkUser[]>('users.get', { user_ids: id, fields: 'followers_count,photo_200,city,status,domain,verified' })
  const u = users[0]
  if (!u || u.deactivated) throw new VkError(18, 'deactivated')
  const account = userToAccount(u)
  if (u.is_closed) return { account, available: false, reason: 'Это закрытый профиль — его подписчики недоступны.' }
  const probe = await probeMembers('user', u.id)
  if (probe.count !== undefined) account.followersCount = probe.count
  return { account, ...probe }
}

export interface MembersPage {
  total: number
  items: RawFollower[]
  /** Смещение для следующего запроса или null, если всё загружено. */
  next: number | null
}

/**
 * Сколько страниц по 1000 человек грузим за один вызов функции.
 * groups.getMembers VK ограничивает строже всего: при ~2,5 вызова в секунду ключ блокируется (ошибка 9) примерно на сутки.
 * Поэтому для сообществ — не больше 3 страниц за запрос, а клиент делает запросы по одному с паузами (≈1 вызов в секунду).
 */
export const DEFAULT_PAGES = 3
export const MAX_GROUP_PAGES = 3

/**
 * Загружает до `pages` страниц по 1000 человек одним запросом execute (до 25 вызовов внутри VK),
 * а если execute недоступен — обычными запросами по одной странице.
 */
export async function loadMembers(kind: 'group' | 'user', id: number, offset: number, pages = DEFAULT_PAGES): Promise<MembersPage> {
  pages = Math.min(pages, kind === 'group' ? MAX_GROUP_PAGES : 10)
  const limit = LOAD_LIMIT
  const users: VkUser[] = []
  let total = 0
  let off = offset
  const call = kind === 'group' ? `API.groups.getMembers({"group_id": ${id}` : `API.users.getFollowers({"user_id": ${id}`

  const code = `
    var off = ${off}; var total = 0; var items = []; var i = 0;
    while (i < ${pages}) {
      var r = ${call}, "offset": off, "count": ${PAGE}, "fields": "${USER_FIELDS}"});
      total = r.count;
      items = items + r.items;
      off = off + ${PAGE};
      i = i + 1;
      if (off >= total || off >= ${limit}) { i = ${pages}; }
    }
    return {"count": total, "items": items, "next": off};`
  try {
    const r = await vk<{ count: number; items: VkUser[]; next: number } & { execute_errors?: unknown }>('execute', { code })
    if (r && typeof r.count === 'number') {
      users.push(...(r.items ?? []))
      total = r.count
      off = r.next
    } else throw new VkError(15, 'access denied')
  } catch (e) {
    // Если execute недоступен с этим ключом — грузим обычными запросами.
    if (!(e instanceof VkError) || [5, 29, -1].includes(e.code)) throw e
    const r = await pagesSequential(kind, id, off, Math.min(pages, 3))
    users.push(...r.users)
    total = r.total
    off = r.next
  }

  const items = users.map(mapUser).filter((x): x is RawFollower => x !== null)
  const cap = Math.min(total, limit)
  return { total, items, next: off < cap ? off : null }
}

export interface IdsPage {
  total: number
  ids: number[]
  next: number | null
}

/** Только id участников (без полей) — для пересечения сообществ. До 25 000 за запрос. */
export async function loadIds(kind: 'group' | 'user', id: number, offset: number, pages = 5): Promise<IdsPage> {
  pages = Math.min(pages, kind === 'group' ? 5 : 10)
  const call = kind === 'group' ? `API.groups.getMembers({"group_id": ${id}` : `API.users.getFollowers({"user_id": ${id}`
  const code = `
    var off = ${offset}; var total = 0; var items = []; var i = 0;
    while (i < ${pages}) {
      var r = ${call}, "offset": off, "count": ${PAGE}});
      total = r.count;
      items = items + r.items;
      off = off + ${PAGE};
      i = i + 1;
      if (off >= total || off >= ${IDS_LIMIT}) { i = ${pages}; }
    }
    return {"count": total, "items": items, "next": off};`
  const r = await vk<{ count: number; items: number[]; next: number }>('execute', { code })
  if (!r || typeof r.count !== 'number') throw new VkError(15, 'access denied')
  const cap = Math.min(r.count, IDS_LIMIT)
  return { total: r.count, ids: r.items ?? [], next: r.next < cap ? r.next : null }
}

/** Максимум id для сравнения сообществ. */
export const IDS_LIMIT = 1_000_000

async function pagesSequential(kind: 'group' | 'user', id: number, offset: number, pages: number) {
  const users: VkUser[] = []
  let total = 0
  let off = offset
  for (let i = 0; i < pages; i++) {
    const r =
      kind === 'group'
        ? await vk<{ count: number; items: VkUser[] }>('groups.getMembers', { group_id: id, offset: off, count: PAGE, fields: USER_FIELDS })
        : await vk<{ count: number; items: VkUser[] }>('users.getFollowers', { user_id: id, offset: off, count: PAGE, fields: USER_FIELDS })
    total = r.count
    users.push(...r.items)
    off += PAGE
    if (off >= Math.min(total, LOAD_LIMIT)) break
    await sleep(340)
  }
  return { users, total, next: off }
}

export function json(data: unknown, status = 200, cache = 'no-store'): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
  })
}
