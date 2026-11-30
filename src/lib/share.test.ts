import { describe, expect, it } from 'vitest'
import { DEFAULT_FILTERS, type Account } from '../types'
import { accountKey, filtersDiff, parseShare, shareUrl } from './share'

const vk = { platform: 'vk', username: 'cofecafe', sourceId: 'group:99' } as Account
describe('share', () => {
  it('ключи аккаунтов', () => {
    expect(accountKey(vk)).toBe('vk:club99')
    expect(accountKey({ platform: 'vk', username: 'durov', sourceId: 'user:1' } as Account)).toBe('vk:id1')
    expect(accountKey({ platform: 'demo', username: 'cofecafe' } as Account)).toBe('demo:cofecafe')
    expect(accountKey({ platform: 'import', username: 'x' } as Account)).toBeNull()
  })
  it('ссылка туда и обратно, с кириллицей и исключениями', () => {
    const f = { ...DEFAULT_FILTERS, query: 'катя -яндекс', genders: ['female' as const], cities: ['Москва'], exclude: { ...DEFAULT_FILTERS.exclude, devices: ['android' as const] } }
    expect(Object.keys(filtersDiff(f)).sort()).toEqual(['cities', 'exclude', 'genders', 'query'])
    const url = shareUrl(vk, f, 'https://audience-x.vercel.app')!
    expect(url.startsWith('https://audience-x.vercel.app/#a=vk%3Aclub99&f=')).toBe(true)
    const back = parseShare(new URL(url).hash)!
    expect(back.key).toBe('vk:club99')
    expect(back.filters).toEqual(filtersDiff(f))
  })
  it('мусор в ссылке игнорируется', () => {
    expect(parseShare('#a=evil:<script>')).toBeNull()
    expect(parseShare('#a=demo:cofecafe&f=%%%')?.filters).toEqual({})
  })
})
