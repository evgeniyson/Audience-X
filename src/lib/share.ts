import { DEFAULT_FILTERS, type Account, type Filters } from '../types'

/** Только отличающиеся от значений по умолчанию поля — чтобы ссылка была короткой. */
export function filtersDiff(f: Filters): Partial<Filters> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(f)) {
    if (k === 'sort' && v === DEFAULT_FILTERS.sort) continue
    if (JSON.stringify(v) !== JSON.stringify((DEFAULT_FILTERS as unknown as Record<string, unknown>)[k])) out[k] = v
  }
  return out as Partial<Filters>
}

/** Ключ аккаунта в ссылке: vk:club123, vk:id1, demo:cofecafe. Импорт не шарится — данные только у вас. */
export function accountKey(a: Account): string | null {
  if (a.platform === 'demo') return `demo:${a.username}`
  if (a.platform === 'vk' && a.sourceId) {
    const [kind, id] = a.sourceId.split(':')
    return `vk:${kind === 'group' ? 'club' : 'id'}${id}`
  }
  return null
}

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

export function shareUrl(a: Account, f: Filters, origin = location.origin): string | null {
  const key = accountKey(a)
  if (!key) return null
  const diff = filtersDiff(f)
  const params = new URLSearchParams({ a: key })
  if (Object.keys(diff).length) params.set('f', toBase64Url(JSON.stringify(diff)))
  return `${origin}/#${params.toString()}`
}

export function parseShare(hash: string): { key: string; filters: Partial<Filters> } | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const key = params.get('a')
  if (!key || !/^(vk|demo):[\w.]+$/.test(key)) return null
  let filters: Partial<Filters> = {}
  const f = params.get('f')
  if (f) {
    try {
      const parsed = JSON.parse(fromBase64Url(f)) as Record<string, unknown>
      // Берём только известные поля фильтров.
      for (const k of Object.keys(parsed)) if (!(k in DEFAULT_FILTERS)) delete parsed[k]
      filters = parsed as Partial<Filters>
    } catch {
      filters = {}
    }
  }
  return { key, filters }
}
