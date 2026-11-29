import { describe, expect, it } from 'vitest'
import { fold } from './text'
import { guessGender } from './gender'
import { parseAgeFromBio, parseAgeValue } from './age'
import { NAME_BY_ID } from '../data/names'
import { enrich } from './enrich'
import { applyFilters } from './filter'
import { DEFAULT_FILTERS, type RawFollower } from '../types'
import { DEMO_ACCOUNTS, generateFollowers } from '../data/mock'

const name = (id?: number) => (id === undefined ? undefined : NAME_BY_ID.get(id)!.canonical)

describe('fold', () => {
  it('сводит варианты транслита к одному ключу', () => {
    expect(fold('Катя')).toBe(fold('katia'))
    expect(fold('Катя')).toBe(fold('Katya'))
    expect(fold('Ксения')).toBe(fold('Xenia'))
    expect(fold('Юлия')).toBe(fold('Julia'))
    expect(fold('Дмитрий')).toBe(fold('Dmitry'))
    expect(fold('Михаил')).toBe(fold('Mikhail'))
    expect(fold('Алексей')).toBe(fold('Alexey'))
    expect(fold('Анна')).toBe(fold('Ana'))
    expect(fold('Наталья')).toBe(fold('Natalia'))
  })
})

describe('guessGender', () => {
  const cases: Array<[string, string, string, string | undefined]> = [
    ['Екатерина Смирнова', 'katya_smirnova', 'female', 'Екатерина'],
    ['Катя 🌸', 'its_katya', 'female', 'Екатерина'],
    ['', 'dima.ivanov99', 'male', 'Дмитрий'],
    ['', 'katyasmirnova97', 'female', 'Екатерина'],
    ['Саша Иванова', 'sasha_i', 'female', 'Александра'],
    ['Саша Петров', 'sasha_p', 'male', 'Александр'],
    ['', 'markova_a', 'female', undefined],
    ['Emma Wilson', 'emma.wilson', 'female', 'Emma'],
    ['Coffee Addict', 'coffee.addict', 'unknown', undefined],
    ['Moscow Vibes', 'moscow_vibes', 'unknown', undefined],
    ['Мальвина', 'malvina', 'female', undefined],
  ]
  for (const [full, user, g, n] of cases) {
    it(`${full || '—'} / @${user} → ${g}`, () => {
      const r = guessGender(full, user)
      expect(r.gender).toBe(g)
      expect(name(r.nameId)).toBe(n)
    })
  }
})

describe('age', () => {
  const now = new Date('2026-06-01')
  it('находит возраст в био', () => {
    expect(parseAgeFromBio('Дизайнер · 23 y.o.', now)).toBe(23)
    expect(parseAgeFromBio('мне 25 лет, люблю кофе', now)).toBe(25)
    expect(parseAgeFromBio('21 год', now)).toBe(21)
    expect(parseAgeFromBio('2001 г.р.', now)).toBe(25)
    expect(parseAgeFromBio('🎂 1999', now)).toBe(27)
    expect(parseAgeFromBio('Обжариваем с 2016 года', now)).toBeUndefined()
    expect(parseAgeFromBio('24/7 на связи', now)).toBeUndefined()
  })
  it('разбирает возраст из колонок импорта', () => {
    expect(parseAgeValue('30', now)).toBe(30)
    expect(parseAgeValue('1990', now)).toBe(36)
    expect(parseAgeValue('15.08.1995', now)).toBe(30)
    expect(parseAgeValue('1995-05-20', now)).toBe(31)
  })
})

describe('filters', () => {
  const raws: RawFollower[] = [
    { id: '1', username: 'katya_s', fullName: 'Катя Смирнова', bio: '', isPrivate: false, isVerified: false, hasAvatar: true, age: 24, city: 'Москва' },
    { id: '2', username: 'ekaterina.p', fullName: 'Ekaterina Petrova', bio: '', isPrivate: true, isVerified: false, hasAvatar: true, age: 31, city: 'Москва' },
    { id: '3', username: 'dima_k', fullName: 'Дмитрий', bio: 'бариста', isPrivate: false, isVerified: false, hasAvatar: true, city: 'Казань' },
    { id: '4', username: 'coffee.addict', fullName: '', bio: '', isPrivate: false, isVerified: false, hasAvatar: false },
  ]
  const fs = raws.map((r, i) => enrich(r, i))

  it('«катя» находит и Катю, и Ekaterina', () => {
    const r = applyFilters(fs, { ...DEFAULT_FILTERS, query: 'катя' })
    expect([...r.indices].sort()).toEqual([0, 1])
  })
  it('комбинирует пол + возраст + город', () => {
    const r = applyFilters(fs, { ...DEFAULT_FILTERS, genders: ['female'], ageMin: 20, ageMax: 28, includeUnknownAge: false, cities: ['Москва'] })
    expect([...r.indices]).toEqual([0])
    expect(r.facets.gender.male).toBe(0)
  })
  it('поиск по био', () => {
    expect([...applyFilters(fs, { ...DEFAULT_FILTERS, query: 'бариста' }).indices]).toEqual([2])
  })
  it('поиск по нику с цифрами', () => {
    expect([...applyFilters(fs, { ...DEFAULT_FILTERS, query: '@dima_k' }).indices]).toEqual([2])
  })
})

describe('demo generator', () => {
  it('генерирует 20 000 подписчиков @cofecafe и распознаёт пол у большинства', async () => {
    const acc = DEMO_ACCOUNTS[0]
    const all: RawFollower[] = []
    for await (const batch of generateFollowers(acc, 20000)) all.push(...batch)
    expect(all.length).toBe(20000)
    const t = performance.now()
    const fs = all.map((r, i) => enrich(r, i))
    const enrichMs = performance.now() - t
    const res = applyFilters(fs, { ...DEFAULT_FILTERS, query: 'катя', genders: ['female'], ageMin: 20, ageMax: 30 })
    const known = fs.filter((f) => f.gender !== 'unknown').length / fs.length
    const withAge = fs.filter((f) => f.age !== undefined).length / fs.length
    console.log({ enrichMs: Math.round(enrichMs), filterMs: res.tookMs.toFixed(1), katya20to30: res.count, known, withAge, sample: fs.slice(0, 8).map((f) => `${f.fullName} @${f.username} ${f.gender} ${f.firstName} ${f.age ?? '?'} | ${f.bio}`) })
    expect(known).toBeGreaterThan(0.8)
    expect(res.count).toBeGreaterThan(0)
  })
})
