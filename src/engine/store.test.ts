import { describe, expect, it } from 'vitest'
import { AudienceStore } from './store'
import { computeBubbles, ROOT_R } from './bubbles'
import { DEFAULT_FILTERS, type Filters, type RawFollower } from '../types'
import { DEMO_ACCOUNTS, generateFollowers } from '../data/mock'

const NOW = new Date('2026-11-29T12:00:00Z').getTime()
const DAY = 86_400_000
const base = { bio: '', isPrivate: false, isVerified: false, hasAvatar: true }
const people: RawFollower[] = [
  { ...base, id: '1', username: 'katya_s', fullName: 'Катя Смирнова', age: 24, city: 'Москва', country: 'Россия', relation: 1, device: 'ios', lastSeen: NOW - 2 * 3600_000, occupation: 'Яндекс', occupationType: 'work', birthDay: 2, birthMonth: 12, followers: 1500, vkId: 101 },
  { ...base, id: '2', username: 'ekaterina.p', fullName: 'Ekaterina Petrova', isPrivate: true, age: 31, city: 'Москва', country: 'Россия', relation: 4, device: 'android', lastSeen: NOW - 40 * DAY, vkId: 102 },
  { ...base, id: '3', username: 'dima_k', fullName: 'Дмитрий', bio: 'бариста', city: 'Казань', country: 'Россия', device: 'desktop', lastSeen: NOW - 3 * DAY, birthDay: 20, birthMonth: 6, followers: 50, vkId: 103 },
  { ...base, id: '4', username: 'coffee.addict', fullName: '', hasAvatar: false },
  { ...base, id: '5', username: 'id555', fullName: 'Анна Иванова', gender: 'female', age: 19, city: 'Тбилиси', country: 'Грузия', occupation: 'МГУ', occupationType: 'university', vkId: 105 },
]

function store() {
  const s = new AudienceStore()
  s.profileBase = 'https://vk.com/'
  s.append(people, new Date(NOW))
  return s
}
const run = (s: AudienceStore, f: Partial<Filters>) => s.filter({ ...DEFAULT_FILTERS, ...f }, NOW)
const ids = (s: AudienceStore, f: Partial<Filters>) => [...run(s, f).indices].map((i) => s.username[i]).sort()

describe('AudienceStore', () => {
  it('поиск «катя» находит и Катю, и Ekaterina; ищет и по работе', () => {
    const s = store()
    expect(ids(s, { query: 'катя' })).toEqual(['ekaterina.p', 'katya_s'])
    expect(ids(s, { query: 'яндекс' })).toEqual(['katya_s'])
    expect(ids(s, { query: '@dima_k' })).toEqual(['dima_k'])
  })

  it('комбинирует новые фильтры', () => {
    const s = store()
    expect(ids(s, { relations: [1, 6] })).toEqual(['katya_s'])
    expect(ids(s, { devices: ['android', 'desktop'] })).toEqual(['dima_k', 'ekaterina.p'])
    expect(ids(s, { lastSeenWithinDays: 7 })).toEqual(['dima_k', 'katya_s'])
    expect(ids(s, { occupations: ['МГУ'] })).toEqual(['id555'])
    expect(ids(s, { countries: ['Грузия'] })).toEqual(['id555'])
    expect(ids(s, { birthdayWithinDays: 7 })).toEqual(['katya_s'])
    expect(ids(s, { minFollowers: 1000 })).toEqual(['katya_s'])
    expect(ids(s, { genders: ['female'], ageMin: 18, ageMax: 30, includeUnknownAge: false, cities: ['Москва'] })).toEqual(['katya_s'])
  })

  it('фасеты считаются без учёта своего же фильтра', () => {
    const s = store()
    const r = run(s, { genders: ['male'], devices: ['ios'] })
    expect(r.count).toBe(0)
    // Если снять фильтр пола — iPhone у одной женщины
    expect(r.facets.gender[0]).toBe(1)
    // Если снять фильтр устройства — у мужчины компьютер (код 4)
    expect(r.facets.devices[4]).toBe(1)
    expect(r.availability.device && r.availability.relation && r.availability.vk).toBe(true)
  })

  it('пересечение сообществ: «тоже состоят» и «не состоят»', () => {
    const s = store()
    s.setOverlap('group:9', [101, 105, 999])
    expect(ids(s, { overlaps: [{ sourceId: 'group:9', title: 'X', mode: 'in' }] })).toEqual(['id555', 'katya_s'])
    expect(ids(s, { overlaps: [{ sourceId: 'group:9', title: 'X', mode: 'out' }] })).toEqual(['coffee.addict', 'dima_k', 'ekaterina.p'])
    const r = run(s, { genders: ['female'], overlaps: [{ sourceId: 'group:9', title: 'X', mode: 'in' }] })
    expect(r.facets.overlaps[0]).toBe(2)
    // Новые строки тоже получают отметку пересечения
    s.append([{ ...base, id: '6', username: 'late', fullName: 'Олег', vkId: 999 }], new Date(NOW))
    expect(ids(s, { overlaps: [{ sourceId: 'group:9', title: 'X', mode: 'in' }] })).toContain('late')
  })

  it('строки, ссылки и сортировки', () => {
    const s = store()
    const r = s.row(0)
    expect(r.firstName).toBe('Екатерина')
    expect(r.profileUrl).toBe('https://vk.com/katya_s')
    expect(r.birthDay).toBe(2)
    expect(r.device).toBe('ios')
    expect(s.row(4).genderSource).toBe('data')
    const byOnline = [...run(s, { sort: 'online' }).indices].map((i) => s.username[i])
    expect(byOnline.slice(0, 3)).toEqual(['katya_s', 'dima_k', 'ekaterina.p'])
    const byName = [...run(s, { sort: 'name' }).indices].map((i) => s.username[i])
    expect(byName[0]).toBe('coffee.addict')
    expect(s.lookup(['dima_k', 'nope'])).toEqual(Int32Array.from([2]))
    expect(s.csv([0])).toContain('katya_s')
  })

  it('исключения и минус-слова', () => {
    const s = store()
    const ex = { ...DEFAULT_FILTERS.exclude }
    expect(ids(s, { exclude: { ...ex, cities: ['Москва'] } })).toEqual(['coffee.addict', 'dima_k', 'id555'])
    expect(ids(s, { exclude: { ...ex, devices: ['android', 'desktop'] } })).toEqual(['coffee.addict', 'id555', 'katya_s'])
    expect(ids(s, { query: 'катя', exclude: { ...ex, relations: [4] } })).toEqual(['katya_s'])
    // «-катя» убирает и Катю, и Екатерину (по словарю имён)
    expect(ids(s, { query: '-катя' })).toEqual(['coffee.addict', 'dima_k', 'id555'])
    expect(ids(s, { query: 'смирнова -яндекс' })).toEqual([])
    const r = run(s, { exclude: { ...ex, cities: ['Москва'] } })
    // фасет города считается без своего фильтра — Москва видна со счётчиком
    expect(r.facets.cities.find(([c]) => c === 'Москва')?.[1]).toBe(2)
  })

  it('пузыри: вложенность, размеры и люди внутри', () => {
    const s = store()
    const mask = run(s, {}).mask
    const b = computeBubbles(s, mask, ['gender', 'city'], 'gender', NOW)
    const root = b.nodes.find((x) => x.depth === 0)!
    expect(root.count).toBe(5)
    expect(root.r).toBeCloseTo(ROOT_R, 1)
    const women = b.nodes.find((x) => x.depth === 1 && x.label === 'Женщины')!
    expect(women.count).toBe(3)
    expect(women.action).toEqual({ dim: 'gender', value: 'female' })
    const msk = b.nodes.find((x) => x.parent === women.id && x.label === 'Москва')!
    expect(msk.leaf).toBe(true)
    // высота горы растёт с размером группы, у групп из групп своей горы нет
    const solo = b.nodes.find((x) => x.leaf && x.len === 1)!
    expect(msk.h).toBeGreaterThan(solo.h)
    expect(women.h).toBe(0)
    expect(msk.len).toBe(2)
    // каждый подходящий человек — внутри своего конечного пузыря
    for (const leaf of b.nodes.filter((x) => x.leaf)) {
      for (let k = leaf.start; k < leaf.start + leaf.len; k++) {
        const i = b.order[k]
        const dx = b.positions[i * 3] - leaf.x
        const dy = b.positions[i * 3 + 1] - leaf.y
        expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(leaf.r)
        expect(b.sizes[i]).toBeGreaterThan(0)
        // человек стоит на склоне своей горы: не ниже земли и не выше вершины
        expect(b.positions[i * 3 + 2]).toBeGreaterThanOrEqual(0)
        expect(b.positions[i * 3 + 2]).toBeLessThanOrEqual(leaf.h + 1e-6)
      }
    }
    // фильтр — пузыри перестраиваются, неподходящие скрыты
    const only = run(s, { genders: ['male'] })
    const b2 = computeBubbles(s, only.mask, ['gender', 'age'], 'age', NOW)
    expect(b2.matched).toBe(1)
    expect(b2.nodes.filter((x) => x.depth === 1).map((x) => x.label)).toEqual(['Мужчины'])
    expect([...b2.sizes].filter((v) => v > 0)).toHaveLength(1)
    for (const dim of ['device', 'activity', 'relation', 'occupation', 'country'] as const) expect(computeBubbles(s, mask, [dim], 'activity', NOW).nodes.length).toBeGreaterThan(1)
  })
})

describe('производительность', () => {
  it('200 000 подписчиков: загрузка, фильтр и раскладка укладываются в разумное время', async () => {
    const acc = { ...DEMO_ACCOUNTS[0], username: 'perf', followersCount: 200_000 }
    const s = new AudienceStore()
    let t = performance.now()
    for await (const batch of generateFollowers(acc, 20_000, undefined, 0)) s.append(batch)
    const appendMs = performance.now() - t
    t = performance.now()
    const r = s.filter({ ...DEFAULT_FILTERS, query: 'маша', genders: ['female'], lastSeenWithinDays: 30, sort: 'online' })
    const filterMs = performance.now() - t
    t = performance.now()
    const b = computeBubbles(s, r.mask, ['gender', 'age', 'city'], 'age')
    const layoutMs = performance.now() - t
    expect(b.matched).toBe(r.count)
    t = performance.now()
    const all = computeBubbles(s, null, ['gender', 'age', 'city'], 'gender')
    const bubblesAllMs = performance.now() - t
    expect(all.matched).toBe(200_000)
    expect(bubblesAllMs).toBeLessThan(3000)
    console.log({ bubblesAllMs: Math.round(bubblesAllMs), nodes: all.nodes.length })
    console.log({ n: s.n, appendMs: Math.round(appendMs), filterMs: Math.round(filterMs), layoutMs: Math.round(layoutMs), found: r.count })
    expect(s.n).toBe(200_000)
    expect(filterMs).toBeLessThan(1500)
  }, 60_000)
})
