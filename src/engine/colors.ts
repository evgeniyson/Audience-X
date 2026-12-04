/**
 * Раскраски точек-людей и легенды. Считаются в Web Worker по колонкам хранилища.
 */
import { AGE_MAX, AGE_MIN, type DotColor, type Gender } from '../types'
import { GENDER_CODES, type AudienceStore } from './store'

export type Legend =
  | { kind: 'categorical'; items: Array<{ label: string; color: string }> }
  | { kind: 'ramp'; title: string; from: string; to: string; stops: string[]; unknown: string; unknownLabel: string }

export interface DotColorData {
  n: number
  colors: Float32Array
  legend: Legend
}

const NO_AGE = 255
const LOG_SPAN = Math.log(1 + 730)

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

const GENDER_LABEL: Record<Gender, string> = { female: 'Женщины', male: 'Мужчины', unknown: 'Пол не определён' }
export const GENDER_HEX: Record<Gender, string> = { female: '#e24d8b', male: '#338ced', unknown: '#d28e05' }

export function topCities(s: AudienceStore, k: number): Array<[number, number]> {
  const counts = new Map<number, number>()
  for (let i = 0; i < s.n; i++) {
    const c = s.city[i]
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, k)
}

// ───────────────────────── раскраски ─────────────────────────

export function hexToLinear(hex: string): [number, number, number] {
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

export function computeColors(s: AudienceStore, mode: DotColor, nowMs = Date.now()): DotColorData {
  const colors = new Float32Array(s.n * 3)
  const put = (i: number, c: [number, number, number], j = 1) => {
    colors[i * 3] = c[0] * j
    colors[i * 3 + 1] = c[1] * j
    colors[i * 3 + 2] = c[2] * j
  }
  const unknown = hexToLinear(UNKNOWN)
  let legend: Legend

  if (mode === 'mono') {
    // Монохром: яркость точки задаёт освещённость склона (её домножают при раскладке).
    for (let i = 0; i < s.n; i++) {
      const v = 0.82 + noise(i, 9) * 0.18
      put(i, [v, v, v * 1.02])
    }
    legend = { kind: 'categorical', items: [{ label: 'Точка — один подписчик', color: '#e8e9eb' }] }
  } else if (mode === 'age') {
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
    legend = { kind: 'categorical', items: GENDER_CODES.map((g) => ({ label: GENDER_LABEL[g], color: GENDER_HEX[g] })) }
  }
  return { n: s.n, colors, legend }
}
