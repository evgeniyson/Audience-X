import { describe, expect, it } from 'vitest'
import { ageFromBdate, birthDayMonth, deviceFromPlatform, mapUser, parseVkInput } from './vk'
import { enrich } from '../../src/lib/enrich'

describe('parseVkInput', () => {
  it('понимает разные виды ссылок', () => {
    expect(parseVkInput('https://vk.com/cofecafe')).toEqual({ name: 'cofecafe' })
    expect(parseVkInput('vk.com/CofeCafe?w=wall-1_2')).toEqual({ name: 'cofecafe' })
    expect(parseVkInput('https://m.vk.com/club12345')).toEqual({ name: 'club12345', hint: 'group', id: 12345 })
    expect(parseVkInput('public777')).toEqual({ name: 'public777', hint: 'group', id: 777 })
    expect(parseVkInput('-555')).toEqual({ name: 'club555', hint: 'group', id: 555 })
    expect(parseVkInput('vk.ru/id1')).toEqual({ name: 'id1', hint: 'user', id: 1 })
    expect(parseVkInput('@durov')).toEqual({ name: 'durov' })
    expect(parseVkInput('кофейня')).toBeNull()
    expect(parseVkInput('  ')).toBeNull()
  })
})

describe('ageFromBdate', () => {
  const now = new Date('2026-11-29')
  it('считает возраст только при известном годе', () => {
    expect(ageFromBdate('15.8.1998', now)).toBe(28)
    expect(ageFromBdate('30.12.2000', now)).toBe(25)
    expect(ageFromBdate('15.8', now)).toBeUndefined()
    expect(ageFromBdate(undefined, now)).toBeUndefined()
  })
})

describe('mapUser', () => {
  it('переносит пол, возраст, город и фото из VK', () => {
    const r = mapUser({
      id: 42,
      first_name: 'Екатерина',
      last_name: 'Смирнова',
      sex: 1,
      bdate: '1.1.2000',
      city: { title: 'Москва' },
      photo_100: 'https://sun1.userapi.com/a.jpg',
      has_photo: 1,
      domain: 'katya_s',
      is_closed: false,
    })!
    expect(r.username).toBe('katya_s')
    expect(r.profileUrl).toBe('https://vk.com/katya_s')
    expect(r.gender).toBe('female')
    expect(r.city).toBe('Москва')
    expect(r.photoUrl).toContain('userapi')
    const f = enrich(r, 0)
    expect(f.genderSource).toBe('data')
    expect(f.firstName).toBe('Екатерина')
    expect(f.ageSource).toBe('data')
  })
  it('без указанного пола определяет его по имени, удалённых пропускает', () => {
    const r = mapUser({ id: 7, first_name: 'Дмитрий', last_name: 'Иванов', sex: 0, has_photo: 0 })!
    expect(r.username).toBe('id7')
    expect(r.hasAvatar).toBe(false)
    expect(enrich(r, 0).gender).toBe('male')
    expect(mapUser({ id: 8, first_name: 'DELETED', deactivated: 'deleted' })).toBeNull()
  })
})

describe('новые поля VK', () => {
  it('визит, устройство, семейное положение, работа, ДР без года, страна, подписчики', () => {
    const r = mapUser({
      id: 9,
      first_name: 'Ольга',
      last_name: 'Петрова',
      sex: 1,
      bdate: '14.2',
      country: { title: 'Россия' },
      last_seen: { time: 1_700_000_000, platform: 2 },
      relation: 6,
      occupation: { type: 'work', name: ' Яндекс ' },
      followers_count: 2500,
      has_photo: 1,
      photo_100: 'https://sun1.userapi.com/x.jpg',
    })!
    expect(r.age).toBeUndefined()
    expect([r.birthDay, r.birthMonth]).toEqual([14, 2])
    expect(r.lastSeen).toBe(1_700_000_000_000)
    expect(r.device).toBe('ios')
    expect(r.relation).toBe(6)
    expect(r.occupation).toBe('Яндекс')
    expect(r.occupationType).toBe('work')
    expect(r.country).toBe('Россия')
    expect(r.followers).toBe(2500)
    expect(r.vkId).toBe(9)
  })
  it('платформы и даты', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 99].map(deviceFromPlatform)).toEqual(['mobile-web', 'ios', 'ios', 'android', 'mobile-web', 'desktop', 'desktop', undefined])
    expect(birthDayMonth('1.12.1990')).toEqual({ birthDay: 1, birthMonth: 12 })
    expect(birthDayMonth('40.1')).toEqual({})
    expect(birthDayMonth(undefined)).toEqual({})
  })
})
