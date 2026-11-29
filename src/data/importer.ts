import Papa from 'papaparse'
import type { Account, Gender, RawFollower } from '../types'
import { parseAgeValue } from '../lib/age'
import { hashString } from '../lib/text'

/**
 * Импорт реальных списков подписчиков, полученных законным путём:
 *  - выгрузка Instagram «Скачать информацию» (followers_1.json) — свои подписчики;
 *  - CSV/JSON из CRM, программы лояльности, рассылки и т. п.
 */

const COLS = {
  username: ['username', 'user', 'login', 'handle', 'instagram', 'ig', 'ник', 'логин', 'аккаунт', 'инстаграм'],
  fullName: ['full_name', 'fullname', 'name', 'display_name', 'имя', 'фио', 'имя профиля', 'полное имя'],
  age: ['age', 'возраст'],
  birth: ['birthday', 'birth_date', 'birthdate', 'dob', 'birth_year', 'year_of_birth', 'дата рождения', 'год рождения', 'др'],
  gender: ['gender', 'sex', 'пол'],
  city: ['city', 'location', 'город', 'локация'],
  bio: ['bio', 'biography', 'description', 'about', 'био', 'описание', 'о себе'],
  isPrivate: ['is_private', 'private', 'закрытый'],
  followedAt: ['followed_at', 'timestamp', 'date', 'дата подписки'],
} as const

function pickKey(keys: string[], candidates: readonly string[]): string | undefined {
  const lower = new Map(keys.map((k) => [k.trim().toLowerCase(), k]))
  for (const c of candidates) {
    const k = lower.get(c)
    if (k) return k
  }
  return undefined
}

function parseGender(v: unknown): Gender | undefined {
  const s = String(v ?? '').trim().toLowerCase()
  if (!s) return undefined
  if (/^(f|female|w|woman|ж|жен|женский|женщина)$/.test(s)) return 'female'
  if (/^(m|male|man|м|муж|мужской|мужчина)$/.test(s)) return 'male'
  return undefined
}

function parseBool(v: unknown): boolean {
  return /^(1|true|yes|да|y)$/i.test(String(v ?? '').trim())
}

function parseTime(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined
  const n = Number(v)
  if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n
  const t = Date.parse(String(v))
  return Number.isNaN(t) ? undefined : t
}

function fromRecords(records: Record<string, unknown>[]): RawFollower[] {
  if (!records.length) return []
  const keys = Object.keys(records[0])
  const k = Object.fromEntries(Object.entries(COLS).map(([field, cands]) => [field, pickKey(keys, cands)])) as Record<keyof typeof COLS, string | undefined>
  if (!k.username && !k.fullName) {
    throw new Error('Не нашёл колонку с ником или именем. Нужна колонка username (или «ник») и/или name (или «имя»).')
  }
  const out: RawFollower[] = []
  records.forEach((r, i) => {
    const username = String((k.username && r[k.username]) ?? '').replace(/^@/, '').trim()
    const fullName = String((k.fullName && r[k.fullName]) ?? '').trim()
    if (!username && !fullName) return
    const age = (k.age && parseAgeValue(r[k.age])) || (k.birth && parseAgeValue(r[k.birth])) || undefined
    out.push({
      id: `i${i}`,
      username: username || fullName.toLowerCase().replace(/\s+/g, '_'),
      fullName,
      bio: String((k.bio && r[k.bio]) ?? ''),
      city: (k.city && String(r[k.city] ?? '').trim()) || undefined,
      gender: k.gender ? parseGender(r[k.gender]) : undefined,
      age,
      isPrivate: k.isPrivate ? parseBool(r[k.isPrivate]) : false,
      isVerified: false,
      hasAvatar: false,
      followedAt: k.followedAt ? parseTime(r[k.followedAt]) : undefined,
    })
  })
  return out
}

interface IgEntry {
  string_list_data?: Array<{ href?: string; value?: string; timestamp?: number }>
  title?: string
}

/** Формат выгрузки Instagram: [{ string_list_data: [{ value: "username", timestamp }] }] */
function fromInstagramExport(data: unknown): RawFollower[] | undefined {
  const list: IgEntry[] | undefined = Array.isArray(data)
    ? (data as IgEntry[])
    : data && typeof data === 'object'
      ? (Object.values(data).find((v) => Array.isArray(v) && (v as IgEntry[])[0]?.string_list_data) as IgEntry[] | undefined)
      : undefined
  if (!list?.length || !list[0]?.string_list_data) return undefined
  return list.flatMap((e, i) => {
    const d = e.string_list_data?.[0]
    const username = d?.value || e.title || d?.href?.split('/').filter(Boolean).pop()
    if (!username) return []
    return [{
      id: `ig${i}`,
      username,
      fullName: '',
      bio: '',
      isPrivate: false,
      isVerified: false,
      hasAvatar: false,
      followedAt: d?.timestamp ? d.timestamp * 1000 : undefined,
    } satisfies RawFollower]
  })
}

export interface ImportResult {
  account: Account
  followers: RawFollower[]
}

export async function importFile(file: File): Promise<ImportResult> {
  const text = await file.text()
  let followers: RawFollower[]
  if (/\.json$/i.test(file.name) || /^\s*[[{]/.test(text)) {
    const data = JSON.parse(text)
    followers = fromInstagramExport(data) ?? fromRecords(Array.isArray(data) ? data : [])
  } else {
    const parsed = Papa.parse<Record<string, unknown>>(text, { header: true, skipEmptyLines: true })
    followers = fromRecords(parsed.data)
  }
  if (!followers.length) throw new Error('В файле не нашлось ни одного подписчика.')

  const base = file.name.replace(/\.[^.]+$/, '')
  return {
    account: {
      username: base.toLowerCase().replace(/[^a-z0-9._]+/g, '_') || 'import',
      fullName: `Импорт: ${file.name}`,
      category: 'Импортированный список',
      bio: 'Данные загружены из файла и обрабатываются только в этом браузере',
      city: '',
      followersCount: followers.length,
      followingCount: 0,
      postsCount: 0,
      isVerified: false,
      isDemo: false,
      platform: 'import',
      hue: hashString(file.name) % 360,
    },
    followers,
  }
}
