import { lookupName } from '../data/names'
import { AGE_MAX, AGE_MIN, type Filters, type Follower, type Gender } from '../types'
import { fold } from './text'

export const AGE_GROUPS: Array<[number, number, string]> = [
  [14, 17, 'до 18'],
  [18, 24, '18–24'],
  [25, 34, '25–34'],
  [35, 44, '35–44'],
  [45, 54, '45–54'],
  [55, AGE_MAX, '55+'],
]

export interface Distribution {
  gender: Record<Gender, number>
  ageGroups: number[]
  ageUnknown: number
  ageSum: number
  names: Array<[number, number]>
  cities: Array<[string, number]>
  privateCount: number
}

export interface FilterResult {
  /** Индексы подходящих подписчиков в нужном порядке. */
  indices: Int32Array
  /** mask[i] = 1, если подписчик i подходит — для 3D-сцены. */
  mask: Uint8Array
  count: number
  /** Счётчики «что будет, если выбрать этот вариант» (каждый — без учёта своего же фильтра). */
  facets: {
    gender: Record<Gender, number>
    cities: Array<[string, number]>
    names: Array<[number, number]>
    /** По годам: age[i] — сколько людей возраста AGE_MIN + i. */
    age: Uint32Array
    ageUnknown: number
  }
  /** Распределения внутри найденных. */
  stats: Distribution
  /** Время фильтрации, мс. */
  tookMs: number
}

interface QueryToken {
  text: string
  nameIds?: Set<number>
}

export function parseQuery(query: string): QueryToken[] {
  const q = fold(query.replace(/^@/, ''))
  if (!q) return []
  return q.split(' ').map((text) => {
    const ids = text.length >= 2 ? lookupName(text) : undefined
    return { text, nameIds: ids ? new Set(ids) : undefined }
  })
}

/** 0 — не подходит; > 0 — подходит, чем больше, тем релевантнее. */
export function scoreQuery(f: Follower, tokens: QueryToken[]): number {
  if (!tokens.length) return 1
  const key = f.searchKey
  const bioStart = key.indexOf(' | ')
  let score = 0
  for (const t of tokens) {
    if (t.nameIds && f.nameId !== undefined && t.nameIds.has(f.nameId)) {
      score += 4
      continue
    }
    const pos = key.indexOf(t.text)
    if (pos === -1) return 0
    if (pos < bioStart) score += key.charCodeAt(pos - 1) === 32 ? 3 : 2
    else score += 1
  }
  return score
}

function topEntries<K>(m: Map<K, number>, limit: number): Array<[K, number]> {
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit)
}

const collator = new Intl.Collator('ru', { sensitivity: 'base' })

export function displayName(f: Follower): string {
  return f.fullName.trim() || f.username
}

export function applyFilters(followers: readonly Follower[], filters: Filters, now = Date.now()): FilterResult {
  const t0 = performance.now()
  const n = followers.length
  const tokens = parseQuery(filters.query)
  const genders = new Set(filters.genders)
  const names = new Set(filters.nameIds)
  const cities = new Set(filters.cities)
  const ageActive = filters.ageMin > AGE_MIN || filters.ageMax < AGE_MAX || !filters.includeUnknownAge
  const minFollowedAt = filters.followedWithinDays > 0 ? now - filters.followedWithinDays * 86_400_000 : 0

  const mask = new Uint8Array(n)
  const scores = tokens.length ? new Float32Array(n) : undefined
  const matched: number[] = []

  const fGender: Record<Gender, number> = { female: 0, male: 0, unknown: 0 }
  const fCities = new Map<string, number>()
  const fNames = new Map<number, number>()
  const fAge = new Uint32Array(AGE_MAX - AGE_MIN + 1)
  let fAgeUnknown = 0

  const sGender: Record<Gender, number> = { female: 0, male: 0, unknown: 0 }
  const sAge = new Array(AGE_GROUPS.length).fill(0)
  let sAgeUnknown = 0
  let sAgeSum = 0
  const sNames = new Map<number, number>()
  const sCities = new Map<string, number>()
  let sPrivate = 0

  for (let i = 0; i < n; i++) {
    const f = followers[i]

    // Базовые критерии, которые не участвуют в фасетах.
    if (filters.privacy === 'public' && f.isPrivate) continue
    if (filters.privacy === 'private' && !f.isPrivate) continue
    if (filters.withAvatarOnly && !f.hasAvatar) continue
    if (minFollowedAt && (f.followedAt ?? 0) < minFollowedAt) continue
    const score = scoreQuery(f, tokens)
    if (score === 0) continue

    const okGender = genders.size === 0 || genders.has(f.gender)
    const okName = names.size === 0 || (f.nameId !== undefined && names.has(f.nameId))
    const okCity = cities.size === 0 || (f.city !== undefined && cities.has(f.city))
    const okAge = !ageActive || (f.age === undefined ? filters.includeUnknownAge : f.age >= filters.ageMin && f.age <= filters.ageMax)

    if (okName && okCity && okAge) fGender[f.gender]++
    if (okGender && okName && okAge && f.city) fCities.set(f.city, (fCities.get(f.city) ?? 0) + 1)
    if (okGender && okCity && okAge && f.nameId !== undefined) fNames.set(f.nameId, (fNames.get(f.nameId) ?? 0) + 1)
    if (okGender && okName && okCity) {
      if (f.age === undefined) fAgeUnknown++
      else fAge[Math.min(AGE_MAX, Math.max(AGE_MIN, f.age)) - AGE_MIN]++
    }

    if (!(okGender && okName && okCity && okAge)) continue

    mask[i] = 1
    matched.push(i)
    if (scores) scores[i] = score

    sGender[f.gender]++
    if (f.isPrivate) sPrivate++
    if (f.age === undefined) sAgeUnknown++
    else {
      sAgeSum += f.age
      const g = AGE_GROUPS.findIndex(([lo, hi]) => f.age! >= lo && f.age! <= hi)
      if (g >= 0) sAge[g]++
    }
    if (f.nameId !== undefined) sNames.set(f.nameId, (sNames.get(f.nameId) ?? 0) + 1)
    if (f.city) sCities.set(f.city, (sCities.get(f.city) ?? 0) + 1)
  }

  const recent = (a: number, b: number) => (followers[b].followedAt ?? 0) - (followers[a].followedAt ?? 0)
  switch (filters.sort) {
    case 'name':
      matched.sort((a, b) => collator.compare(displayName(followers[a]), displayName(followers[b])))
      break
    case 'age-asc':
    case 'age-desc': {
      const dir = filters.sort === 'age-asc' ? 1 : -1
      matched.sort((a, b) => {
        const x = followers[a].age
        const y = followers[b].age
        if (x === undefined) return y === undefined ? 0 : 1
        if (y === undefined) return -1
        return (x - y) * dir
      })
      break
    }
    case 'recent':
      matched.sort(recent)
      break
    default:
      if (scores) matched.sort((a, b) => scores[b] - scores[a] || recent(a, b))
      else matched.sort(recent)
  }

  return {
    indices: Int32Array.from(matched),
    mask,
    count: matched.length,
    facets: {
      gender: fGender,
      cities: topEntries(fCities, 40),
      names: topEntries(fNames, 60),
      age: fAge,
      ageUnknown: fAgeUnknown,
    },
    stats: {
      gender: sGender,
      ageGroups: sAge,
      ageUnknown: sAgeUnknown,
      ageSum: sAgeSum,
      names: topEntries(sNames, 10),
      cities: topEntries(sCities, 8),
      privateCount: sPrivate,
    },
    tookMs: performance.now() - t0,
  }
}

export function activeFilterCount(f: Filters): number {
  let c = 0
  if (f.query.trim()) c++
  if (f.genders.length) c++
  if (f.ageMin > AGE_MIN || f.ageMax < AGE_MAX || !f.includeUnknownAge) c++
  if (f.nameIds.length) c++
  if (f.cities.length) c++
  if (f.privacy !== 'all') c++
  if (f.withAvatarOnly) c++
  if (f.followedWithinDays) c++
  return c
}
