import { describe, expect, it } from 'vitest'
import { importFile } from './importer'
import { enrich } from '../lib/enrich'

describe('importFile', () => {
  it('читает CSV с русскими заголовками', async () => {
    const csv = 'ник,имя,дата рождения,город\nkatya_s,Катя Смирнова,15.08.1998,Москва\n@dima.k,Дмитрий,,Казань\n'
    const { account, followers } = await importFile(new File([csv], 'loyalty.csv', { type: 'text/csv' }))
    expect(account.isDemo).toBe(false)
    expect(followers).toHaveLength(2)
    expect(followers[1].username).toBe('dima.k')
    const f = enrich(followers[0], 0)
    expect(f.gender).toBe('female')
    expect(f.firstName).toBe('Екатерина')
    expect(f.age).toBeGreaterThan(25)
    expect(f.city).toBe('Москва')
  })

  it('читает выгрузку Instagram followers_1.json', async () => {
    const json = JSON.stringify([
      { title: '', media_list_data: [], string_list_data: [{ href: 'https://www.instagram.com/masha.petrova', value: 'masha.petrova', timestamp: 1700000000 }] },
      { title: '', media_list_data: [], string_list_data: [{ href: 'https://www.instagram.com/ivan_k', value: 'ivan_k', timestamp: 1710000000 }] },
    ])
    const { followers } = await importFile(new File([json], 'followers_1.json', { type: 'application/json' }))
    expect(followers.map((f) => f.username)).toEqual(['masha.petrova', 'ivan_k'])
    expect(enrich(followers[0], 0).gender).toBe('female')
    expect(enrich(followers[1], 1).gender).toBe('male')
    expect(followers[0].followedAt).toBe(1700000000 * 1000)
  })

  it('ругается понятной ошибкой на файл без нужных колонок', async () => {
    await expect(importFile(new File(['a,b\n1,2'], 'x.csv'))).rejects.toThrow(/колонку/)
  })
})
