/**
 * «Пузыри сегментов»: аудитория раскладывается на вложенные круги по выбранным признакам
 * (например, Пол → Возраст → Город), площадь круга = сколько людей подходит под фильтры.
 * Внутри конечных пузырей — сами люди: точки, уложенные спиралью-«подсолнухом».
 * Считается в Web Worker.
 */
import { hierarchy, pack, type HierarchyCircularNode } from 'd3-hierarchy'
import { AGE_MAX, type BubbleDim, type DeviceGroup, type DotColor, type Gender } from '../types'
import { AGE_GROUPS, DEVICE_LABEL, RELATION_LABEL } from '../lib/filterUtils'
import { DEVICE_CODES, GENDER_CODES, type AudienceStore } from './store'
import { computeColors, GENDER_HEX, noise, type Legend } from './colors'

export type BubbleAction =
  | { dim: 'gender'; value: Gender }
  | { dim: 'age'; min: number; max: number }
  | { dim: 'city' | 'country' | 'occupation'; value: string }
  | { dim: 'device'; value: DeviceGroup }
  | { dim: 'relation'; value: number }
  | { dim: 'activity'; days: number }

export interface BubbleNode {
  id: string
  parent: string | null
  depth: number
  x: number
  y: number
  r: number
  label: string
  count: number
  /** Доля от родителя, 0…1. */
  share: number
  color: string
  action?: BubbleAction
  leaf: boolean
  /** Люди этого пузыря — order[start … start + len). */
  start: number
  len: number
}

export interface BubbleData {
  n: number
  matched: number
  levels: BubbleDim[]
  nodes: BubbleNode[]
  /** Позиции людей (x, y, 0); у неподходящих — за краем, размер 0. */
  positions: Float32Array
  /** Диаметр точки в мировых единицах; 0 — человек скрыт. */
  sizes: Float32Array
  colors: Float32Array
  /** Индексы людей, сгруппированные по конечным пузырям. */
  order: Int32Array
  legend: Legend
}

export const ROOT_R = 10
const NO_AGE = 255
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
/** Категориальная палитра (тёмная тема): проверена на различимость. */
const PALETTE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
const MUTED = '#6b6880'
const GENDER_LABEL: Record<Gender, string> = { female: 'Женщины', male: 'Мужчины', unknown: 'Пол не определён' }
const ACTIVITY: Array<[string, number | undefined]> = [
  ['Сегодня', 1],
  ['На этой неделе', 7],
  ['В этом месяце', 30],
  ['В этом году', 365],
  ['Давно', undefined],
  ['Нет данных', undefined],
]

interface Group {
  label: string
  color?: string
  action?: BubbleAction
  muted?: boolean
}

interface Grouper {
  key(i: number): number
  group(k: number): Group
}

function topValues(matched: number[], col: Uint32Array | Uint16Array, k: number): number[] {
  const counts = new Map<number, number>()
  for (const i of matched) {
    const v = col[i]
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, k)
    .map(([v]) => v)
}

function makeGrouper(dim: BubbleDim, s: AudienceStore, matched: number[], nowSec: number): Grouper {
  switch (dim) {
    case 'gender':
      return {
        key: (i) => s.gender[i],
        group: (k) => {
          const g = GENDER_CODES[k]
          return { label: GENDER_LABEL[g], color: GENDER_HEX[g], action: { dim: 'gender', value: g } }
        },
      }
    case 'age':
      return {
        key: (i) => {
          const a = s.age[i]
          if (a === NO_AGE) return AGE_GROUPS.length
          for (let k = 0; k < AGE_GROUPS.length; k++) if (a <= AGE_GROUPS[k][1]) return k
          return AGE_GROUPS.length - 1
        },
        group: (k) =>
          k === AGE_GROUPS.length
            ? { label: 'Возраст не указан', muted: true }
            : { label: `${AGE_GROUPS[k][2]}${k === 0 ? '' : ' лет'}`, action: { dim: 'age', min: k === 0 ? 14 : AGE_GROUPS[k][0], max: AGE_GROUPS[k][1] >= AGE_MAX ? AGE_MAX : AGE_GROUPS[k][1] } },
      }
    case 'device':
      return {
        key: (i) => s.device[i],
        group: (k) => {
          const d = DEVICE_CODES[k]
          return d ? { label: DEVICE_LABEL[d], action: { dim: 'device', value: d } } : { label: 'Нет данных', muted: true }
        },
      }
    case 'relation':
      return {
        key: (i) => s.relation[i],
        group: (k) => (k ? { label: RELATION_LABEL[k], action: { dim: 'relation', value: k } } : { label: 'Не указано', muted: true }),
      }
    case 'activity':
      return {
        key: (i) => {
          const seen = s.lastSeen[i]
          if (!seen) return 5
          const ago = nowSec - seen
          return ago <= 86_400 ? 0 : ago <= 7 * 86_400 ? 1 : ago <= 30 * 86_400 ? 2 : ago <= 365 * 86_400 ? 3 : 4
        },
        group: (k) => {
          const [label, days] = ACTIVITY[k]
          return days ? { label, action: { dim: 'activity', days } } : { label, muted: true }
        },
      }
    case 'city':
    case 'country':
    case 'occupation': {
      const col = dim === 'city' ? s.city : dim === 'country' ? s.country : s.occ
      const dict = dim === 'city' ? s.cities : dim === 'country' ? s.countries : s.occupations
      const top = topValues(matched, col, dim === 'country' ? 6 : 7)
      const slot = new Map(top.map((v, k) => [v, k + 1]))
      const other = top.length + 1
      const noneLabel = dim === 'city' ? 'Город не указан' : dim === 'country' ? 'Страна не указана' : 'Не указано'
      const otherLabel = dim === 'city' ? 'Другие города' : dim === 'country' ? 'Другие страны' : 'Другие места'
      return {
        key: (i) => {
          const v = col[i]
          return v ? (slot.get(v) ?? other) : 0
        },
        group: (k) =>
          k === 0
            ? { label: noneLabel, muted: true }
            : k === other
              ? { label: otherLabel, muted: true }
              : { label: dict.names[top[k - 1]], action: { dim, value: dict.names[top[k - 1]] } },
      }
    }
  }
}

interface TreeNode {
  key: number
  group?: Group
  count: number
  children?: TreeNode[]
  people?: number[]
}

export function computeBubbles(s: AudienceStore, mask: Uint8Array | null, levels: BubbleDim[], color: DotColor, nowMs = Date.now()): BubbleData {
  const n = s.n
  const nowSec = Math.floor(nowMs / 1000)
  const matched: number[] = []
  for (let i = 0; i < n; i++) if (!mask || (i < mask.length && mask[i])) matched.push(i)

  const groupers = levels.map((d) => makeGrouper(d, s, matched, nowSec))

  // Дерево: уровень за уровнем раскладываем людей по группам.
  const root: TreeNode = { key: -1, count: matched.length }
  const build = (node: TreeNode, people: number[], depth: number) => {
    if (depth >= groupers.length) {
      node.people = people
      return
    }
    const g = groupers[depth]
    const buckets = new Map<number, number[]>()
    for (const i of people) {
      const k = g.key(i)
      let b = buckets.get(k)
      if (!b) buckets.set(k, (b = []))
      b.push(i)
    }
    node.children = [...buckets.entries()].map(([key, list]) => {
      const child: TreeNode = { key, group: g.group(key), count: list.length }
      build(child, list, depth + 1)
      return child
    })
  }
  build(root, matched, 0)

  const h = hierarchy<TreeNode>(root, (d) => d.children)
    .sum((d) => (d.children ? 0 : d.count))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
  const packed = pack<TreeNode>()
    .size([ROOT_R * 2, ROOT_R * 2])
    .padding((d) => (d.depth === 0 ? ROOT_R * 0.025 : ROOT_R * 0.014))(h)

  // Порядок людей внутри пузыря задаёт рисунок «подсолнуха»: в центре — начало сортировки.
  const sortKey = (i: number): number => {
    switch (color) {
      case 'age':
        return s.age[i] === NO_AGE ? 1e9 : s.age[i]
      case 'activity':
        return s.lastSeen[i] ? -s.lastSeen[i] : 1e12
      case 'city':
        return s.city[i] ? s.city[i] : 1e9
      default:
        return s.gender[i] * 1000 + (s.age[i] === NO_AGE ? 999 : s.age[i])
    }
  }

  const positions = new Float32Array(n * 3)
  const sizes = new Float32Array(n)
  const order = new Int32Array(matched.length)
  let cursor = 0
  const nodes: BubbleNode[] = []
  const muted = new Set<string>()
  const ownColor = new Map<string, string>()

  const idOf = (node: HierarchyCircularNode<TreeNode>): string =>
    node.ancestors()
      .reverse()
      .slice(1)
      .map((a, k) => `${levels[k]}:${a.data.key}`)
      .join('/') || 'root'

  packed.each((node) => {
    const d = node.data
    const depth = node.depth
    const g = d.group
    const x = node.x - ROOT_R
    const y = ROOT_R - node.y
    const bn: BubbleNode = {
      id: idOf(node),
      parent: node.parent ? idOf(node.parent) : null,
      depth,
      x,
      y,
      r: node.r,
      label: depth === 0 ? 'Все' : (g?.label ?? ''),
      count: node.value ?? 0,
      share: node.parent && node.parent.value ? (node.value ?? 0) / node.parent.value : 1,
      color: '#9887ef',
      action: g?.action,
      leaf: !node.children,
      start: 0,
      len: 0,
    }
    if (!node.children && d.people && d.people.length) {
      const people = d.people.slice().sort((a, b) => sortKey(a) - sortKey(b) || a - b)
      const N = people.length
      const R = node.r * 0.92
      const spacing = R * Math.sqrt(Math.PI / N)
      const size = Math.min(spacing * 0.92, node.r * 0.45)
      bn.start = cursor
      bn.len = N
      for (let k = 0; k < N; k++) {
        const i = people[k]
        const rr = R * Math.sqrt((k + 0.5) / N)
        const th = k * GOLDEN
        positions[i * 3] = x + Math.cos(th) * rr
        positions[i * 3 + 1] = y + Math.sin(th) * rr
        sizes[i] = size
        order[cursor++] = i
      }
    }
    if (g?.muted) muted.add(bn.id)
    if (g?.color) ownColor.set(bn.id, g.color)
    nodes.push(bn)
  })

  // Неподходящие под фильтры «вылетают» за край большого пузыря и гаснут.
  for (let i = 0; i < n; i++) {
    if (sizes[i] > 0) continue
    const a = noise(i, 61) * Math.PI * 2
    const r = ROOT_R * (1.18 + noise(i, 62) * 0.25)
    positions[i * 3] = Math.cos(a) * r
    positions[i * 3 + 1] = Math.sin(a) * r
  }

  // Цвет: у пузырей первого уровня — свой (для пола — цвета пола), потомки наследуют его; «другие» и «не указано» — серые.
  const byId = new Map(nodes.map((b) => [b.id, b]))
  let pal = 0
  for (const b of nodes) {
    if (b.depth === 0) continue
    if (muted.has(b.id)) b.color = MUTED
    else if (b.depth === 1) b.color = ownColor.get(b.id) ?? PALETTE[pal++ % PALETTE.length]
    else {
      let top = b
      while (top.depth > 1 && top.parent) top = byId.get(top.parent)!
      b.color = top.color === MUTED ? (ownColor.get(b.id) ?? '#9887ef') : top.color
    }
  }

  const { colors, legend } = computeColors(s, color, nowMs)
  return { n, matched: matched.length, levels, nodes, positions, sizes, colors, order, legend }
}
