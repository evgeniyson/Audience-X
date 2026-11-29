import { describe, expect, it } from 'vitest'
import { ageFromBdate, mapUser, parseVkInput } from './vk'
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
