/**
 * Колоночное хранилище аудитории.
 * Работает в Web Worker: держит сотни тысяч подписчиков в typed arrays (≈100–350 байт на человека),
 * фильтрует за один проход и считает фасеты, статистику, раскладки для 3D.
 * Главный поток получает только результаты и строки для видимой части списка.
 */
import { AGE_MAX, AGE_MIN, type DeviceGroup, type Filters, type Follower, type Gender, type GenderSource, type RawFollower } from '../types'
import { guessGender } from '../lib/gender'
import { parseAgeFromBio } from '../lib/age'
import { fold } from '../lib/text'
import { lookupName, NAME_BY_ID } from '../data/names'
import { AGE_GROUPS } from '../lib/filterUtils'

export const GENDER_CODES: Gender[] = ['female', 'male', 'unknown']
const GENDER_SOURCES: GenderSource[] = ['data', 'first-name', 'surname', 'username', 'none']
export const DEVICE_CODES: Array<DeviceGroup | undefined> = [undefined, 'ios', 'android', 'mobile-web', 'desktop']
const OCC_TYPES = [undefined, 'work', 'school', 'university'] as const
const NONE32 = 0xffffffff
const NO_AGE = 255
const DAY = 86_400_000
const CUM_DAYS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]

class Dict {
  names: string[] = ['']
  private map = new Map<string, number>()
  id(s: string | undefined): number {
    if (!s) return 0
    let v = this.map.get(s)
    if (v === undefined) {
      v = this.names.length
      this.names.push(s)
      this.map.set(s, v)
    }
    return v
  }
  find(s: string): number {
    return this.map.get(s) ?? -1
  }
}

export interface Availability {
  city: boolean
  country: boolean
  relation: boolean
  device: boolean
  lastSeen: boolean
  occupation: boolean
  birthday: boolean
  followers: boolean
  followedAt: boolean
  vk: boolean
}

export interface Facets {
  gender: [number, number, number]
  /** По годам: age[i] — сколько людей возраста AGE_MIN + i. */
  age: number[]
  ageUnknown: number
  names: Array<[number, number]>
  cities: Array<[string, number]>
  countries: Array<[string, number]>
  /** relations[code] для кодов 1…8. */
  relations: number[]
  /** devices[code] для кодов 1…4 (см. DEVICE_CODES). */
  devices: number[]
  occupations: Array<[string, number]>
  /** Сколько людей было в сети за 1 / 7 / 30 / 365 дней. */
  lastSeen: { d1: number; d7: number; d30: number; d365: number }
  birthday: { d7: number; d30: number }
  followers: { f100: number; f1000: number; f10000: number }
  /** Для каждого пересечения — сколько «тоже состоят». */
  overlaps: number[]
}

export interface Stats {
  gender: Record<Gender, number>
  ageGroups: number[]
  ageUnknown: number
  ageSum: number
  names: Array<[number, number]>
  cities: Array<[string, number]>
  privateCount: number
  relations: number[]
  devices: number[]
  occupations: Array<[string, number]>
  /** Последний визит: сегодня, неделя, месяц, год, давно, неизвестно. */
  lastSeen: number[]
  birthdaysWeek: number
}

export interface FilterResult {
  count: number
  total: number
  indices: Int32Array
  mask: Uint8Array
  facets: Facets
  stats: Stats
  availability: Availability
  tookMs: number
}

interface QueryToken {
  text: string
  nameIds?: Set<number>
  /** «-слово» — исключить тех, у кого оно встречается. */
  negative?: boolean
}

export function parseQuery(query: string): QueryToken[] {
  const out: QueryToken[] = []
  for (const raw of query.trim().split(/\s+/)) {
    if (!raw) continue
    const negative = raw.length > 1 && raw.startsWith('-')
    for (const text of fold(raw.replace(/^[-@]+/, '')).split(' ')) {
      if (!text) continue
      const ids = text.length >= 2 ? lookupName(text) : undefined
      out.push({ text, nameIds: ids ? new Set(ids) : undefined, negative })
    }
  }
  return out
}

/** Порядковый номер дня в году (без 29 февраля). */
function dayOfYear(month: number, day: number): number {
  return CUM_DAYS[month - 1] + day
}

function top<K>(m: Map<K, number>, limit: number): Array<[K, number]> {
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit)
}

export class AudienceStore {
  n = 0
  private cap = 0
  /** База ссылок на профили (если ссылка = база + ник, отдельно не храним). */
  profileBase = ''

  gender = new Uint8Array(0)
  gConf = new Uint8Array(0)
  gSrc = new Uint8Array(0)
  age = new Uint8Array(0)
  ageSrc = new Uint8Array(0)
  nameId = new Int16Array(0)
  city = new Uint32Array(0)
  country = new Uint16Array(0)
  occ = new Uint32Array(0)
  occType = new Uint8Array(0)
  relation = new Uint8Array(0)
  device = new Uint8Array(0)
  lastSeen = new Uint32Array(0)
  followedAt = new Uint32Array(0)
  followers = new Uint32Array(0)
  following = new Uint32Array(0)
  bday = new Uint16Array(0)
  flags = new Uint8Array(0)
  vkId = new Uint32Array(0)

  ids: string[] = []
  username: string[] = []
  fullName: string[] = []
  bio: string[] = []
  photo: Array<string | undefined> = []
  searchKey: string[] = []
  private profileOverride = new Map<number, string>()

  cities = new Dict()
  countries = new Dict()
  occupations = new Dict()

  private counts = { city: 0, country: 0, relation: 0, device: 0, lastSeen: 0, occupation: 0, birthday: 0, followers: 0, followedAt: 0, vk: 0 }
  private usernameIndex: Map<string, number> | null = null
  private nameSortKey: string[] | null = null
  /** Принадлежность к другим сообществам: sourceId → membership[i]. */
  overlapMembership = new Map<string, Uint8Array>()
  private overlapSets = new Map<string, Set<number>>()

  private grow(min: number) {
    if (min <= this.cap) return
    const cap = Math.max(min, this.cap * 2, 1024)
    const g = <T extends Uint8Array | Uint16Array | Uint32Array | Int16Array>(a: T, fill?: number): T => {
      const b = new (a.constructor as new (n: number) => T)(cap)
      b.set(a)
      if (fill !== undefined) b.fill(fill, a.length)
      return b
    }
    this.gender = g(this.gender)
    this.gConf = g(this.gConf)
    this.gSrc = g(this.gSrc)
    this.age = g(this.age, NO_AGE)
    this.ageSrc = g(this.ageSrc)
    this.nameId = g(this.nameId, -1)
    this.city = g(this.city)
    this.country = g(this.country)
    this.occ = g(this.occ)
    this.occType = g(this.occType)
    this.relation = g(this.relation)
    this.device = g(this.device)
    this.lastSeen = g(this.lastSeen)
    this.followedAt = g(this.followedAt)
    this.followers = g(this.followers, NONE32)
    this.following = g(this.following, NONE32)
    this.bday = g(this.bday)
    this.flags = g(this.flags)
    this.vkId = g(this.vkId)
    for (const [k, m] of this.overlapMembership) {
      const b = new Uint8Array(cap)
      b.set(m)
      this.overlapMembership.set(k, b)
    }
    this.cap = cap
  }

  append(raws: readonly RawFollower[], now = new Date()) {
    this.grow(this.n + raws.length)
    for (const r of raws) this.add(r, now)
    this.usernameIndex = null
    this.nameSortKey = null
    for (const [k, set] of this.overlapSets) this.fillMembership(k, set, this.n - raws.length)
  }

  private add(r: RawFollower, now: Date) {
    const i = this.n++
    // Пол и имя. Если источник знает пол (VK), имя ищем только по первому слову — это в разы быстрее.
    let g: Gender = 'unknown'
    let conf = 0
    let src: GenderSource = 'none'
    let nameId = -1
    if (r.gender && r.gender !== 'unknown') {
      g = r.gender
      conf = 100
      src = 'data'
      const first = r.fullName.trim().split(/\s+/)[0]
      const ids = first ? lookupName(fold(first)) : undefined
      if (ids) nameId = ids.find((id) => NAME_BY_ID.get(id)!.gender === g) ?? (ids.length === 1 ? ids[0] : -1)
    } else {
      const guess = guessGender(r.fullName, r.username)
      g = guess.gender
      conf = Math.round(guess.confidence * 100)
      src = guess.source
      nameId = guess.nameId ?? -1
    }
    this.gender[i] = GENDER_CODES.indexOf(g)
    this.gConf[i] = conf
    this.gSrc[i] = GENDER_SOURCES.indexOf(src)
    this.nameId[i] = nameId

    let age = r.age
    let ageSrc = age !== undefined ? 1 : 0
    if (age === undefined) {
      age = parseAgeFromBio(r.bio, now)
      if (age !== undefined) ageSrc = 2
    }
    this.age[i] = age !== undefined ? Math.max(0, Math.min(254, Math.round(age))) : NO_AGE
    this.ageSrc[i] = ageSrc

    this.city[i] = this.cities.id(r.city)
    this.country[i] = this.countries.id(r.country)
    this.occ[i] = this.occupations.id(r.occupation)
    this.occType[i] = r.occupationType ? OCC_TYPES.indexOf(r.occupationType) : 0
    this.relation[i] = r.relation ?? 0
    this.device[i] = r.device ? DEVICE_CODES.indexOf(r.device) : 0
    this.lastSeen[i] = r.lastSeen ? Math.floor(r.lastSeen / 1000) : 0
    this.followedAt[i] = r.followedAt ? Math.floor(r.followedAt / 1000) : 0
    this.followers[i] = r.followers ?? NONE32
    this.following[i] = r.following ?? NONE32
    this.bday[i] = r.birthMonth && r.birthDay ? r.birthMonth * 32 + r.birthDay : 0
    this.flags[i] = (r.isPrivate ? 1 : 0) | (r.isVerified ? 2 : 0) | (r.hasAvatar ? 4 : 0)
    this.vkId[i] = r.vkId ?? 0

    this.ids[i] = r.id
    this.username[i] = r.username
    this.fullName[i] = r.fullName
    this.bio[i] = r.bio
    this.photo[i] = r.photoUrl
    if (r.profileUrl && r.profileUrl !== this.profileBase + r.username) this.profileOverride.set(i, r.profileUrl)
    this.searchKey[i] =
      ` ${fold(r.fullName)} ${fold(r.username.replace(/[._\-\d]+/g, ' '))} ${r.username.toLowerCase()} | ` +
      `${fold(r.bio)} ${r.city ? fold(r.city) : ''} ${r.occupation ? fold(r.occupation) : ''}`

    const c = this.counts
    if (r.city) c.city++
    if (r.country) c.country++
    if (r.relation) c.relation++
    if (r.device) c.device++
    if (r.lastSeen) c.lastSeen++
    if (r.occupation) c.occupation++
    if (r.birthMonth) c.birthday++
    if (r.followers !== undefined) c.followers++
    if (r.followedAt) c.followedAt++
    if (r.vkId) c.vk++
  }

  availability(): Availability {
    const c = this.counts
    // Фильтр показываем, если данные есть хотя бы у ~0,5% людей (или у 20 человек).
    const enough = (k: number) => k > 0 && (k >= 20 || k / Math.max(1, this.n) > 0.005)
    return {
      city: enough(c.city),
      country: enough(c.country),
      relation: enough(c.relation),
      device: enough(c.device),
      lastSeen: enough(c.lastSeen),
      occupation: enough(c.occupation),
      birthday: enough(c.birthday),
      followers: enough(c.followers),
      followedAt: enough(c.followedAt),
      vk: c.vk > 0,
    }
  }

  // ───────────────────────── пересечения сообществ ─────────────────────────

  setOverlap(sourceId: string, ids: Iterable<number>) {
    const set = ids instanceof Set ? (ids as Set<number>) : new Set(ids)
    this.overlapSets.set(sourceId, set)
    this.overlapMembership.set(sourceId, new Uint8Array(Math.max(this.cap, 1)))
    this.fillMembership(sourceId, set, 0)
  }

  removeOverlap(sourceId: string) {
    this.overlapSets.delete(sourceId)
    this.overlapMembership.delete(sourceId)
  }

  hasOverlap(sourceId: string): boolean {
    return this.overlapSets.has(sourceId)
  }

  private fillMembership(sourceId: string, set: Set<number>, from: number) {
    const m = this.overlapMembership.get(sourceId)!
    for (let i = from; i < this.n; i++) m[i] = this.vkId[i] && set.has(this.vkId[i]) ? 1 : 0
  }

  // ───────────────────────── строки для интерфейса ─────────────────────────

  row(i: number): Follower {
    const g = GENDER_CODES[this.gender[i]]
    const nameId = this.nameId[i] >= 0 ? this.nameId[i] : undefined
    const bmd = this.bday[i]
    const occT = OCC_TYPES[this.occType[i]]
    return {
      index: i,
      id: this.ids[i],
      username: this.username[i],
      fullName: this.fullName[i],
      bio: this.bio[i],
      isPrivate: (this.flags[i] & 1) !== 0,
      isVerified: (this.flags[i] & 2) !== 0,
      hasAvatar: (this.flags[i] & 4) !== 0,
      photoUrl: this.photo[i],
      profileUrl: this.profileOverride.get(i) ?? (this.profileBase ? this.profileBase + this.username[i] : undefined),
      gender: g,
      genderConfidence: this.gConf[i] / 100,
      genderSource: GENDER_SOURCES[this.gSrc[i]],
      nameId,
      firstName: nameId !== undefined ? NAME_BY_ID.get(nameId)?.canonical : undefined,
      age: this.age[i] !== NO_AGE ? this.age[i] : undefined,
      ageSource: this.ageSrc[i] === 1 ? 'data' : this.ageSrc[i] === 2 ? 'bio' : undefined,
      city: this.city[i] ? this.cities.names[this.city[i]] : undefined,
      country: this.country[i] ? this.countries.names[this.country[i]] : undefined,
      occupation: this.occ[i] ? this.occupations.names[this.occ[i]] : undefined,
      occupationType: occT,
      relation: this.relation[i] || undefined,
      device: DEVICE_CODES[this.device[i]],
      lastSeen: this.lastSeen[i] ? this.lastSeen[i] * 1000 : undefined,
      followedAt: this.followedAt[i] ? this.followedAt[i] * 1000 : undefined,
      followers: this.followers[i] !== NONE32 ? this.followers[i] : undefined,
      following: this.following[i] !== NONE32 ? this.following[i] : undefined,
      birthMonth: bmd ? Math.floor(bmd / 32) : undefined,
      birthDay: bmd ? bmd % 32 : undefined,
      vkId: this.vkId[i] || undefined,
    }
  }

  rows(indices: ArrayLike<number>): Follower[] {
    const out: Follower[] = []
    for (let k = 0; k < indices.length; k++) if (indices[k] >= 0 && indices[k] < this.n) out.push(this.row(indices[k]))
    return out
  }

  lookup(usernames: string[]): Int32Array {
    if (!this.usernameIndex) {
      this.usernameIndex = new Map()
      for (let i = 0; i < this.n; i++) this.usernameIndex.set(this.username[i], i)
    }
    const out: number[] = []
    for (const u of usernames) {
      const i = this.usernameIndex.get(u)
      if (i !== undefined) out.push(i)
    }
    return Int32Array.from(out)
  }

  // ───────────────────────── фильтрация ─────────────────────────

  filter(f: Filters, nowMs = Date.now()): FilterResult {
    const t0 = performance.now()
    const n = this.n
    const tokens = parseQuery(f.query)
    const nowSec = Math.floor(nowMs / 1000)
    const today = new Date(nowMs)
    const todayDoy = dayOfYear(today.getMonth() + 1, today.getDate())

    const genders = new Set(f.genders.map((g) => GENDER_CODES.indexOf(g)))
    const names = new Set(f.nameIds)
    const cityIds = new Set(f.cities.map((c) => this.cities.find(c)))
    const countryIds = new Set(f.countries.map((c) => this.countries.find(c)))
    const occIds = new Set(f.occupations.map((c) => this.occupations.find(c)))
    const relations = new Set(f.relations)
    const devices = new Set(f.devices.map((d) => DEVICE_CODES.indexOf(d)))
    const ex = f.exclude ?? { nameIds: [], cities: [], countries: [], relations: [], devices: [], occupations: [] }
    const exNames = new Set(ex.nameIds)
    const exCities = new Set(ex.cities.map((c) => this.cities.find(c)))
    const exCountries = new Set(ex.countries.map((c) => this.countries.find(c)))
    const exOcc = new Set(ex.occupations.map((c) => this.occupations.find(c)))
    const exRelations = new Set(ex.relations)
    const exDevices = new Set(ex.devices.map((d) => DEVICE_CODES.indexOf(d)))
    const positives = tokens.filter((t) => !t.negative).length
    const ageActive = f.ageMin > AGE_MIN || f.ageMax < AGE_MAX || !f.includeUnknownAge
    const minFollowedAt = f.followedWithinDays > 0 ? nowSec - f.followedWithinDays * 86_400 : 0
    const minLastSeen = f.lastSeenWithinDays > 0 ? nowSec - f.lastSeenWithinDays * 86_400 : 0
    const overlaps = f.overlaps
      .map((o) => ({ m: this.overlapMembership.get(o.sourceId), want: o.mode === 'in' ? 1 : 0 }))
      .filter((o): o is { m: Uint8Array; want: number } => !!o.m)

    const mask = new Uint8Array(n)
    const scores = positives ? new Float32Array(n) : null
    const matched: number[] = []

    // Фасеты: человек учитывается в фасете измерения d, если проходит все остальные измерения.
    const fGender: [number, number, number] = [0, 0, 0]
    const fAge = new Array<number>(AGE_MAX - AGE_MIN + 1).fill(0)
    let fAgeUnknown = 0
    const fNames = new Map<number, number>()
    const fCities = new Map<number, number>()
    const fCountries = new Map<number, number>()
    const fRel = new Array<number>(9).fill(0)
    const fDev = new Array<number>(5).fill(0)
    const fOcc = new Map<number, number>()
    const fSeen = { d1: 0, d7: 0, d30: 0, d365: 0 }
    const fBday = { d7: 0, d30: 0 }
    const fFol = { f100: 0, f1000: 0, f10000: 0 }
    const fOverlaps = new Array<number>(overlaps.length).fill(0)

    const sGender: Record<Gender, number> = { female: 0, male: 0, unknown: 0 }
    const sAge = new Array<number>(AGE_GROUPS.length).fill(0)
    let sAgeUnknown = 0
    let sAgeSum = 0
    const sNames = new Map<number, number>()
    const sCities = new Map<number, number>()
    let sPrivate = 0
    const sRel = new Array<number>(9).fill(0)
    const sDev = new Array<number>(5).fill(0)
    const sOcc = new Map<number, number>()
    const sSeen = new Array<number>(6).fill(0)
    let sBdayWeek = 0

    // Измерения фасетов
    const G = 1, A = 2, N = 3, C = 4, K = 5, R = 6, D = 7, L = 8, O = 9, B = 10, F = 11, X = 12

    for (let i = 0; i < n; i++) {
      // Базовые условия без фасетов
      const flags = this.flags[i]
      if (f.privacy === 'public' && flags & 1) continue
      if (f.privacy === 'private' && !(flags & 1)) continue
      if (f.withAvatarOnly && !(flags & 4)) continue
      if (minFollowedAt && this.followedAt[i] < minFollowedAt) continue
      let score = 1
      if (tokens.length) {
        score = positives ? 0 : 1
        const key = this.searchKey[i]
        const bioStart = key.indexOf(' | ')
        const nid = this.nameId[i]
        let ok = true
        for (const t of tokens) {
          const byName = !!t.nameIds && nid >= 0 && t.nameIds.has(nid)
          if (t.negative) {
            if (byName || key.indexOf(t.text) !== -1) {
              ok = false
              break
            }
            continue
          }
          if (byName) {
            score += 4
            continue
          }
          const pos = key.indexOf(t.text)
          if (pos === -1) {
            ok = false
            break
          }
          score += pos < bioStart ? (key.charCodeAt(pos - 1) === 32 ? 3 : 2) : 1
        }
        if (!ok) continue
      }

      let fails = 0
      let failed = 0
      const g = this.gender[i]
      if (genders.size && !genders.has(g)) (fails++, (failed = G))
      const age = this.age[i]
      if (ageActive && (age === NO_AGE ? !f.includeUnknownAge : (f.ageMin > AGE_MIN && age < f.ageMin) || (f.ageMax < AGE_MAX && age > f.ageMax))) (fails++, (failed = A))
      const nid = this.nameId[i]
      if ((names.size && !(nid >= 0 && names.has(nid))) || (nid >= 0 && exNames.has(nid))) (fails++, (failed = N))
      if (fails > 1) continue
      const city = this.city[i]
      if ((cityIds.size && !cityIds.has(city)) || (city && exCities.has(city))) (fails++, (failed = C))
      const country = this.country[i]
      if ((countryIds.size && !countryIds.has(country)) || (country && exCountries.has(country))) (fails++, (failed = K))
      const rel = this.relation[i]
      if ((relations.size && !relations.has(rel)) || (rel && exRelations.has(rel))) (fails++, (failed = R))
      const dev = this.device[i]
      if ((devices.size && !devices.has(dev)) || (dev && exDevices.has(dev))) (fails++, (failed = D))
      if (fails > 1) continue
      const seen = this.lastSeen[i]
      if (minLastSeen && seen < minLastSeen) (fails++, (failed = L))
      const occ = this.occ[i]
      if ((occIds.size && !occIds.has(occ)) || (occ && exOcc.has(occ))) (fails++, (failed = O))
      const bmd = this.bday[i]
      let bdayIn = -1
      if (bmd) bdayIn = (dayOfYear(bmd >> 5, bmd & 31) - todayDoy + 365) % 365
      if (f.birthdayWithinDays && !(bdayIn >= 0 && bdayIn < f.birthdayWithinDays)) (fails++, (failed = B))
      const fol = this.followers[i]
      if (f.minFollowers && !(fol !== NONE32 && fol >= f.minFollowers)) (fails++, (failed = F))
      if (fails > 1) continue
      if (overlaps.length) {
        let ok = true
        for (const o of overlaps) if (o.m[i] !== o.want) ok = false
        if (!ok) (fails++, (failed = X))
      }
      if (fails > 1) continue

      const all = fails === 0
      if (all || failed === G) fGender[g]++
      if (all || failed === A) {
        if (age === NO_AGE) fAgeUnknown++
        else fAge[Math.min(AGE_MAX, Math.max(AGE_MIN, age)) - AGE_MIN]++
      }
      if ((all || failed === N) && nid >= 0) fNames.set(nid, (fNames.get(nid) ?? 0) + 1)
      if ((all || failed === C) && city) fCities.set(city, (fCities.get(city) ?? 0) + 1)
      if ((all || failed === K) && country) fCountries.set(country, (fCountries.get(country) ?? 0) + 1)
      if (all || failed === R) fRel[rel]++
      if (all || failed === D) fDev[dev]++
      if ((all || failed === L) && seen) {
        const ago = nowSec - seen
        if (ago <= 86_400) fSeen.d1++
        if (ago <= 7 * 86_400) fSeen.d7++
        if (ago <= 30 * 86_400) fSeen.d30++
        if (ago <= 365 * 86_400) fSeen.d365++
      }
      if ((all || failed === O) && occ) fOcc.set(occ, (fOcc.get(occ) ?? 0) + 1)
      if ((all || failed === B) && bdayIn >= 0) {
        if (bdayIn < 7) fBday.d7++
        if (bdayIn < 30) fBday.d30++
      }
      if ((all || failed === F) && fol !== NONE32) {
        if (fol >= 100) fFol.f100++
        if (fol >= 1000) fFol.f1000++
        if (fol >= 10000) fFol.f10000++
      }
      if (all || failed === X) for (let j = 0; j < overlaps.length; j++) if (overlaps[j].m[i]) fOverlaps[j]++
      if (!all) continue

      mask[i] = 1
      matched.push(i)
      if (scores) scores[i] = score

      sGender[GENDER_CODES[g]]++
      if (flags & 1) sPrivate++
      if (age === NO_AGE) sAgeUnknown++
      else {
        sAgeSum += age
        for (let k = 0; k < AGE_GROUPS.length; k++)
          if (age >= AGE_GROUPS[k][0] && age <= AGE_GROUPS[k][1]) {
            sAge[k]++
            break
          }
      }
      if (nid >= 0) sNames.set(nid, (sNames.get(nid) ?? 0) + 1)
      if (city) sCities.set(city, (sCities.get(city) ?? 0) + 1)
      sRel[rel]++
      sDev[dev]++
      if (occ) sOcc.set(occ, (sOcc.get(occ) ?? 0) + 1)
      if (!seen) sSeen[5]++
      else {
        const ago = nowSec - seen
        sSeen[ago <= 86_400 ? 0 : ago <= 7 * 86_400 ? 1 : ago <= 30 * 86_400 ? 2 : ago <= 365 * 86_400 ? 3 : 4]++
      }
      if (bdayIn >= 0 && bdayIn < 7) sBdayWeek++
    }

    this.sort(matched, f, scores)

    const named = (m: Map<number, number>, dict: Dict, limit: number) => top(m, limit).map(([id, c]) => [dict.names[id], c] as [string, number])
    return {
      count: matched.length,
      total: n,
      indices: Int32Array.from(matched),
      mask,
      facets: {
        gender: fGender,
        age: fAge,
        ageUnknown: fAgeUnknown,
        names: top(fNames, 60),
        cities: named(fCities, this.cities, 60),
        countries: named(fCountries, this.countries, 30),
        relations: fRel,
        devices: fDev,
        occupations: named(fOcc, this.occupations, 40),
        lastSeen: fSeen,
        birthday: fBday,
        followers: fFol,
        overlaps: fOverlaps,
      },
      stats: {
        gender: sGender,
        ageGroups: sAge,
        ageUnknown: sAgeUnknown,
        ageSum: sAgeSum,
        names: top(sNames, 10),
        cities: named(sCities, this.cities, 8),
        privateCount: sPrivate,
        relations: sRel,
        devices: sDev,
        occupations: named(sOcc, this.occupations, 8),
        lastSeen: sSeen,
        birthdaysWeek: sBdayWeek,
      },
      availability: this.availability(),
      tookMs: performance.now() - t0,
    }
  }

  private sort(m: number[], f: Filters, scores: Float32Array | null) {
    const fa = this.followedAt
    const ls = this.lastSeen
    const byRecent = (a: number, b: number) => fa[b] - fa[a] || a - b
    const byOnline = (a: number, b: number) => ls[b] - ls[a] || a - b
    const fallback = this.counts.followedAt ? byRecent : this.counts.lastSeen ? byOnline : (a: number, b: number) => a - b
    switch (f.sort) {
      case 'name': {
        const keys = this.nameKeys()
        m.sort((a, b) => (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b))
        break
      }
      case 'age-asc':
      case 'age-desc': {
        const dir = f.sort === 'age-asc' ? 1 : -1
        const age = this.age
        m.sort((a, b) => {
          const x = age[a]
          const y = age[b]
          if (x === NO_AGE) return y === NO_AGE ? a - b : 1
          if (y === NO_AGE) return -1
          return (x - y) * dir || a - b
        })
        break
      }
      case 'recent':
        m.sort(byRecent)
        break
      case 'online':
        m.sort(byOnline)
        break
      case 'popular': {
        const fol = this.followers
        m.sort((a, b) => {
          const x = fol[a] === NONE32 ? -1 : fol[a]
          const y = fol[b] === NONE32 ? -1 : fol[b]
          return y - x || a - b
        })
        break
      }
      default:
        if (scores) m.sort((a, b) => scores[b] - scores[a] || fallback(a, b))
        else m.sort(fallback)
    }
  }

  /** Ключ сортировки по имени: нижний регистр, ё→е. Кириллица в Unicode идёт по алфавиту. */
  private nameKeys(): string[] {
    if (!this.nameSortKey) {
      this.nameSortKey = new Array(this.n)
      for (let i = 0; i < this.n; i++) this.nameSortKey[i] = (this.fullName[i].trim() || this.username[i]).toLowerCase().replace(/ё/g, 'е')
    }
    return this.nameSortKey
  }

  // ───────────────────────── экспорт ─────────────────────────

  csv(indices: ArrayLike<number>): string {
    const esc = (v: unknown) => {
      const s = v === undefined || v === null ? '' : String(v)
      return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const header = ['username', 'full_name', 'profile_url', 'gender', 'gender_confidence', 'first_name', 'age', 'age_source', 'city', 'country', 'relation', 'occupation', 'device', 'last_seen', 'birthday', 'followers', 'private', 'followed_at', 'bio']
    const lines = [header.join(',')]
    for (let k = 0; k < indices.length; k++) {
      const r = this.row(indices[k])
      lines.push(
        [
          r.username,
          r.fullName,
          r.profileUrl ?? '',
          r.gender,
          r.gender === 'unknown' ? '' : r.genderConfidence.toFixed(2),
          r.firstName ?? '',
          r.age ?? '',
          r.ageSource ?? '',
          r.city ?? '',
          r.country ?? '',
          r.relation ?? '',
          r.occupation ?? '',
          r.device ?? '',
          r.lastSeen ? new Date(r.lastSeen).toISOString().slice(0, 16).replace('T', ' ') : '',
          r.birthMonth ? `${String(r.birthDay).padStart(2, '0')}.${String(r.birthMonth).padStart(2, '0')}` : '',
          r.followers ?? '',
          r.isPrivate ? 'yes' : 'no',
          r.followedAt ? new Date(r.followedAt).toISOString().slice(0, 10) : '',
          r.bio,
        ]
          .map(esc)
          .join(','),
      )
    }
    return '﻿' + lines.join('\n')
  }
}

export const DAY_MS = DAY
