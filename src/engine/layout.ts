/**
 * Раскладки и раскраски 3D-галактики. Считаются в Web Worker по колонкам хранилища.
 *  - galaxy:   рукав = пол, радиус = возраст, гало = возраст неизвестен;
 *  - cities:   скопления-«планеты» по городам;
 *  - age:      3D-гистограмма: столбики по возрасту, дорожки по полу;
 *  - activity: рукав = устройство, радиус = давность последнего визита.
 */
import { AGE_MAX, AGE_MIN, type DeviceGroup, type GalaxyColor, type GalaxyLayout, type Gender } from '../types'
import { DEVICE_CODES, GENDER_CODES, type AudienceStore } from './store'

export type LabelAction =
  | { type: 'gender'; value: Gender }
  | { type: 'age'; min: number; max: number }
  | { type: 'city'; value: string }
  | { type: 'device'; value: DeviceGroup }
  | { type: 'lastSeen'; days: number }

export interface GalaxyLabel {
  id: string
  text: string
  sub?: string
  position: [number, number, number]
  color?: string
  action?: LabelAction
  kind: 'arm' | 'ring' | 'cluster' | 'axis'
}

export type Legend =
  | { kind: 'categorical'; items: Array<{ label: string; color: string }> }
  | { kind: 'ramp'; title: string; from: string; to: string; stops: string[]; unknown: string; unknownLabel: string }

export interface GalaxyLayoutData {
  n: number
  positions: Float32Array
  labels: GalaxyLabel[]
  /** Радиусы направляющих колец (в плоскости XZ). */
  rings: number[]
}

export interface GalaxyColorData {
  n: number
  colors: Float32Array
  legend: Legend
}

const nf = new Intl.NumberFormat('ru-RU')
const NO_AGE = 255

export function noise(i: number, k: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35)
  h ^= h >>> 13
  h = Math.imul(h, 0x27d4eb2f)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export function gauss(i: number, k: number): number {
  const u = Math.max(1e-6, noise(i, k))
  const v = noise(i, k + 7)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

// ───────────────────────── «Галактика»: пол и возраст ─────────────────────────

const ARM: Record<Gender, number> = { female: 0, male: (2 * Math.PI) / 3, unknown: (4 * Math.PI) / 3 }
const R_MIN = 1.2
const R_MAX = 8.5
const TWIST = 0.38
const GENDER_LABEL: Record<Gender, string> = { female: '♀ Женщины', male: '♂ Мужчины', unknown: '? Пол не определён' }
const GENDER_HEX: Record<Gender, string> = { female: '#e24d8b', male: '#338ced', unknown: '#d28e05' }

export function radiusForAge(age: number): number {
  const t = Math.min(1, Math.max(0, (age - AGE_MIN) / (AGE_MAX - AGE_MIN)))
  return R_MIN + Math.pow(t, 0.8) * (R_MAX - R_MIN)
}

function layoutGalaxy(s: AudienceStore, out: Float32Array): Omit<GalaxyLayoutData, 'n' | 'positions'> {
  const counts = [0, 0, 0]
  for (let i = 0; i < s.n; i++) {
    const g = s.gender[i]
    counts[g]++
    const age = s.age[i]
    let r: number
    let thick: number
    if (age === NO_AGE) {
      r = R_MAX + 0.7 + noise(i, 1) * 2.4
      thick = 0.55
    } else {
      r = radiusForAge(age) + gauss(i, 2) * 0.16
      thick = 0.12 + 0.4 * Math.exp(-r / 2.2)
    }
    const spread = age === NO_AGE ? 0.5 : 0.22 + 0.018 * r
    const theta = ARM[GENDER_CODES[g]] + r * TWIST + gauss(i, 3) * spread
    out[i * 3] = Math.cos(theta) * r
    out[i * 3 + 1] = gauss(i, 4) * thick
    out[i * 3 + 2] = Math.sin(theta) * r
  }
  const labels: GalaxyLabel[] = GENDER_CODES.map((g, k) => {
    const r = R_MAX + 0.9
    const th = ARM[g] + r * TWIST
    return { id: `g-${g}`, kind: 'arm', text: GENDER_LABEL[g], sub: nf.format(counts[k]), color: GENDER_HEX[g], position: [Math.cos(th) * r, 0.7, Math.sin(th) * r], action: { type: 'gender', value: g } }
  })
  const rings = [20, 30, 40, 50, 60]
  for (const a of rings) labels.push({ id: `a-${a}`, kind: 'ring', text: `${a}`, sub: 'лет', position: [0, 0, radiusForAge(a)], action: { type: 'age', min: a, max: a + 9 } })
  return { labels, rings: rings.map(radiusForAge) }
}

// ───────────────────────── «Города»: скопления ─────────────────────────

function topCities(s: AudienceStore, k: number): Array<[number, number]> {
  const counts = new Map<number, number>()
  for (let i = 0; i < s.n; i++) {
    const c = s.city[i]
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, k)
}

function layoutCities(s: AudienceStore, out: Float32Array): Omit<GalaxyLayoutData, 'n' | 'positions'> {
  const top = topCities(s, 8)
  const K = top.length
  const max = top[0]?.[1] ?? 1
  const slot = new Map<number, number>(top.map(([id], k) => [id, k]))
  const centers = top.map(([, c], k) => {
    const a = (k / Math.max(K, 1)) * Math.PI * 2 - Math.PI / 2
    const rc = 0.7 + 1.9 * Math.sqrt(c / max)
    const R = K <= 1 ? 0 : 7
    return { x: Math.cos(a) * R, y: k % 2 ? 0.7 : -0.5, z: Math.sin(a) * R, rc }
  })
  let others = 0
  let unknown = 0
  for (let i = 0; i < s.n; i++) {
    const c = s.city[i]
    const k = c ? slot.get(c) : undefined
    let x: number, y: number, z: number
    if (k !== undefined) {
      const ctr = centers[k]
      // Равномерно по шару, плотнее к центру.
      const r = ctr.rc * Math.cbrt(noise(i, 31))
      const u = noise(i, 32) * 2 - 1
      const ph = noise(i, 33) * Math.PI * 2
      const sq = Math.sqrt(1 - u * u)
      x = ctr.x + r * sq * Math.cos(ph)
      y = ctr.y + r * u * 0.8
      z = ctr.z + r * sq * Math.sin(ph)
    } else if (c) {
      others++
      x = gauss(i, 34) * 1.1
      y = gauss(i, 35) * 0.7
      z = gauss(i, 36) * 1.1
    } else {
      unknown++
      const R = 10.6 + noise(i, 37) * 2.2
      const a = noise(i, 38) * Math.PI * 2
      x = Math.cos(a) * R
      y = gauss(i, 39) * 0.35
      z = Math.sin(a) * R
    }
    out[i * 3] = x
    out[i * 3 + 1] = y
    out[i * 3 + 2] = z
  }
  const labels: GalaxyLabel[] = top.map(([id, c], k) => ({
    id: `c-${id}`,
    kind: 'cluster',
    text: s.cities.names[id],
    sub: nf.format(c),
    position: [centers[k].x, centers[k].y + centers[k].rc + 0.45, centers[k].z],
    action: { type: 'city', value: s.cities.names[id] },
  }))
  if (others) labels.push({ id: 'c-others', kind: 'cluster', text: 'Другие города', sub: nf.format(others), position: [0, 1.9, 0] })
  if (unknown) labels.push({ id: 'c-unknown', kind: 'ring', text: 'Город не указан', sub: nf.format(unknown), position: [0, 0.6, 11.7] })
  return { labels, rings: [] }
}

// ───────────────────────── «Возраст»: 3D-гистограмма ─────────────────────────

const LANE_Z = [-2.3, 2.3, 0] // женщины, мужчины, не определён
const ageX = (age: number) => (Math.min(AGE_MAX, Math.max(AGE_MIN, age)) - 42) * 0.28
const UNKNOWN_X = 9

function layoutAge(s: AudienceStore, out: Float32Array): Omit<GalaxyLayoutData, 'n' | 'positions'> {
  const BUCKETS = (AGE_MAX - AGE_MIN + 2) * 3
  const counts = new Uint32Array(BUCKETS)
  const bucketOf = (i: number) => {
    const age = s.age[i]
    const a = age === NO_AGE ? AGE_MAX - AGE_MIN + 1 : Math.min(AGE_MAX, Math.max(AGE_MIN, age)) - AGE_MIN
    return a * 3 + s.gender[i]
  }
  for (let i = 0; i < s.n; i++) counts[bucketOf(i)]++
  const UNKNOWN_A = AGE_MAX - AGE_MIN + 1
  // Масштаб высоты — по известным возрастам; куча «без возраста» шире и масштабируется отдельно.
  let max = 1
  let maxU = 1
  for (let b = 0; b < BUCKETS; b++) {
    if (Math.floor(b / 3) === UNKNOWN_A) maxU = Math.max(maxU, counts[b])
    else max = Math.max(max, counts[b])
  }
  const FOOT = 9
  const FOOT_U = 49
  const cell = 0.08
  const h = Math.min(0.35, 7 / Math.ceil(max / FOOT))
  const hU = Math.min(0.35, 7 / Math.ceil(maxU / FOOT_U))
  const fill = new Uint32Array(BUCKETS)
  for (let i = 0; i < s.n; i++) {
    const b = bucketOf(i)
    const k = fill[b]++
    const a = Math.floor(b / 3)
    const g = b % 3
    const unknownAge = a === UNKNOWN_A
    const foot = unknownAge ? FOOT_U : FOOT
    const side = unknownAge ? 7 : 3
    const layer = Math.floor(k / foot)
    const c = k % foot
    const x = unknownAge ? UNKNOWN_X : ageX(AGE_MIN + a)
    const half = (side - 1) / 2
    out[i * 3] = x + ((c % side) - half) * cell + (noise(i, 41) - 0.5) * 0.03
    out[i * 3 + 1] = layer * (unknownAge ? hU : h) - 3.2 + (noise(i, 42) - 0.5) * (unknownAge ? hU : h) * 0.6
    out[i * 3 + 2] = LANE_Z[g] + (Math.floor(c / side) - half) * cell + (noise(i, 43) - 0.5) * 0.03
  }
  const labels: GalaxyLabel[] = []
  for (const a of [20, 30, 40, 50, 60]) labels.push({ id: `x-${a}`, kind: 'axis', text: `${a}`, sub: 'лет', position: [ageX(a), -3.7, 3.6], action: { type: 'age', min: a, max: a + 9 } })
  labels.push({ id: 'x-70', kind: 'axis', text: '70+', position: [ageX(70), -3.7, 3.6] })
  labels.push({ id: 'x-unknown', kind: 'axis', text: 'Возраст', sub: 'не указан', position: [UNKNOWN_X, -3.7, 3.6] })
  GENDER_CODES.forEach((g, k) => labels.push({ id: `l-${g}`, kind: 'arm', text: GENDER_LABEL[g], color: GENDER_HEX[g], position: [-8.9, -3.2, LANE_Z[k]], action: { type: 'gender', value: g } }))
  return { labels, rings: [] }
}

// ───────────────────────── «Активность»: давность визита и устройство ─────────────────────────

const DEVICE_ARM: Record<DeviceGroup, number> = { ios: 0, android: Math.PI / 2, 'mobile-web': Math.PI, desktop: (3 * Math.PI) / 2 }
const DEVICE_TEXT: Record<DeviceGroup, string> = { ios: 'iPhone', android: 'Android', 'mobile-web': 'Моб. сайт', desktop: 'Компьютер' }
const LOG_SPAN = Math.log(1 + 730)
const radiusForDays = (days: number) => R_MIN + 7.3 * Math.min(1, Math.max(0, Math.log(1 + days) / LOG_SPAN))

function layoutActivity(s: AudienceStore, out: Float32Array, nowMs: number): Omit<GalaxyLayoutData, 'n' | 'positions'> {
  const nowSec = nowMs / 1000
  const counts = [0, 0, 0, 0, 0]
  for (let i = 0; i < s.n; i++) {
    const seen = s.lastSeen[i]
    const dev = s.device[i]
    counts[dev]++
    let x: number, y: number, z: number
    if (!seen) {
      const R = 10.4 + noise(i, 51) * 2.2
      const a = noise(i, 52) * Math.PI * 2
      x = Math.cos(a) * R
      y = gauss(i, 53) * 0.4
      z = Math.sin(a) * R
    } else {
      const days = Math.max(0, (nowSec - seen) / 86_400)
      const r = radiusForDays(days) + gauss(i, 54) * 0.12
      const d = DEVICE_CODES[dev]
      const base = d ? DEVICE_ARM[d] : noise(i, 55) * Math.PI * 2
      const theta = base + r * 0.3 + gauss(i, 56) * (d ? 0.2 + 0.015 * r : 0.6)
      x = Math.cos(theta) * r
      y = gauss(i, 57) * (0.1 + 0.35 * Math.exp(-r / 2.5))
      z = Math.sin(theta) * r
    }
    out[i * 3] = x
    out[i * 3 + 1] = y
    out[i * 3 + 2] = z
  }
  const labels: GalaxyLabel[] = (Object.keys(DEVICE_ARM) as DeviceGroup[]).map((d) => {
    const r = R_MAX + 0.8
    const th = DEVICE_ARM[d] + r * 0.3
    return { id: `d-${d}`, kind: 'arm', text: DEVICE_TEXT[d], sub: nf.format(counts[DEVICE_CODES.indexOf(d)]), position: [Math.cos(th) * r, 0.7, Math.sin(th) * r], action: { type: 'device', value: d } }
  })
  const rings: Array<[number, string]> = [
    [1, 'сутки'],
    [7, 'неделя'],
    [30, 'месяц'],
    [365, 'год'],
  ]
  for (const [d, t] of rings) labels.push({ id: `s-${d}`, kind: 'ring', text: t, position: [0, 0, radiusForDays(d)], action: { type: 'lastSeen', days: d } })
  return { labels, rings: rings.map(([d]) => radiusForDays(d)) }
}

export function computeLayout(s: AudienceStore, mode: GalaxyLayout, nowMs = Date.now()): GalaxyLayoutData {
  const positions = new Float32Array(s.n * 3)
  const rest =
    mode === 'cities' ? layoutCities(s, positions) : mode === 'age' ? layoutAge(s, positions) : mode === 'activity' ? layoutActivity(s, positions, nowMs) : layoutGalaxy(s, positions)
  return { n: s.n, positions, ...rest }
}

// ───────────────────────── раскраски ─────────────────────────

function hexToLinear(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16)
  const c = (x: number) => Math.pow(x / 255, 2.2)
  return [c((v >> 16) & 255), c((v >> 8) & 255), c(v & 255)]
}

function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

/** Яркие версии цветов пола для свечения на тёмном фоне. */
const STAR: Record<Gender, string> = { female: '#ff5c9e', male: '#3f9bff', unknown: '#f0a516' }
const AGE_FROM = '#ece6ff'
const AGE_TO = '#5b3fd6'
const SEEN_FROM = '#9af8e4'
const SEEN_TO = '#0f5247'
const UNKNOWN = '#3a3750'
const CITY = ['#338ced', '#e76624', '#00a888']
const CITY_OTHER = '#7a7790'

export function computeColors(s: AudienceStore, mode: GalaxyColor, nowMs = Date.now()): GalaxyColorData {
  const colors = new Float32Array(s.n * 3)
  const put = (i: number, c: [number, number, number], j = 1) => {
    colors[i * 3] = c[0] * j
    colors[i * 3 + 1] = c[1] * j
    colors[i * 3 + 2] = c[2] * j
  }
  const unknown = hexToLinear(UNKNOWN)
  let legend: Legend

  if (mode === 'age') {
    const from = hexToLinear(AGE_FROM)
    const to = hexToLinear(AGE_TO)
    for (let i = 0; i < s.n; i++) {
      const a = s.age[i]
      put(i, a === NO_AGE ? unknown : mix(from, to, Math.min(1, Math.max(0, (a - AGE_MIN) / (AGE_MAX - AGE_MIN)))), 0.9 + noise(i, 9) * 0.2)
    }
    legend = { kind: 'ramp', title: 'Возраст', from: AGE_FROM, to: AGE_TO, stops: ['14', '30', '50', '70+'], unknown: UNKNOWN, unknownLabel: 'не указан' }
  } else if (mode === 'activity') {
    const from = hexToLinear(SEEN_FROM)
    const to = hexToLinear(SEEN_TO)
    const nowSec = nowMs / 1000
    for (let i = 0; i < s.n; i++) {
      const seen = s.lastSeen[i]
      if (!seen) put(i, unknown)
      else {
        const days = Math.max(0, (nowSec - seen) / 86_400)
        put(i, mix(from, to, Math.min(1, Math.log(1 + days) / LOG_SPAN)), 0.9 + noise(i, 9) * 0.2)
      }
    }
    legend = { kind: 'ramp', title: 'Был(а) в сети', from: SEEN_FROM, to: SEEN_TO, stops: ['сегодня', 'месяц', 'год', '2 года'], unknown: UNKNOWN, unknownLabel: 'неизвестно' }
  } else if (mode === 'city') {
    const top = topCities(s, 3)
    const slot = new Map(top.map(([id], k) => [id, k]))
    const pal = CITY.map(hexToLinear)
    const other = hexToLinear(CITY_OTHER)
    for (let i = 0; i < s.n; i++) {
      const c = s.city[i]
      const k = c ? slot.get(c) : undefined
      put(i, k !== undefined ? pal[k] : c ? other : unknown, 0.9 + noise(i, 9) * 0.2)
    }
    legend = {
      kind: 'categorical',
      items: [...top.map(([id], k) => ({ label: s.cities.names[id], color: CITY[k] })), { label: 'Другие города', color: CITY_OTHER }, { label: 'Не указан', color: UNKNOWN }],
    }
  } else {
    const pal = GENDER_CODES.map((g) => hexToLinear(STAR[g]))
    for (let i = 0; i < s.n; i++) put(i, pal[s.gender[i]], 0.85 + noise(i, 9) * 0.3)
    legend = { kind: 'categorical', items: GENDER_CODES.map((g) => ({ label: GENDER_LABEL[g].slice(2), color: GENDER_HEX[g] })) }
  }
  return { n: s.n, colors, legend }
}
