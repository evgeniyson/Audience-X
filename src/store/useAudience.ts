import { create } from 'zustand'
import { DEFAULT_FILTERS, type Account, type Filters, type Follower, type RawFollower } from '../types'
import { enrich } from '../lib/enrich'
import { generateFollowers } from '../data/mock'
import { loadVkMembers } from '../data/vk'

export type Screen = 'search' | 'audience'

interface Loading {
  loaded: number
  total: number
  done: boolean
  error?: string
}

interface AudienceState {
  screen: Screen
  account?: Account
  followers: Follower[]
  loading: Loading
  filters: Filters
  selected: number | null
  starred: Set<string>
  filtersOpen: boolean

  openAccount: (account: Account) => void
  openImported: (account: Account, raw: RawFollower[]) => void
  back: () => void
  setFilters: (patch: Partial<Filters>) => void
  resetFilters: () => void
  select: (index: number | null) => void
  toggleStar: (username: string) => void
  setFiltersOpen: (open: boolean) => void
}

let controller: AbortController | null = null

const STAR_KEY = (account: string) => `audiencex:starred:${account}`

function loadStars(account: string): Set<string> {
  try {
    const raw = localStorage.getItem(STAR_KEY(account))
    return new Set(raw ? (JSON.parse(raw) as string[]) : [])
  } catch {
    return new Set()
  }
}

function saveStars(account: string, stars: Set<string>) {
  try {
    localStorage.setItem(STAR_KEY(account), JSON.stringify([...stars]))
  } catch {
    /* приватный режим — просто не сохраняем */
  }
}

async function stream(source: AsyncIterable<RawFollower[]>, total: number, signal: AbortSignal) {
  const now = new Date()
  try {
    for await (const batch of source) {
      if (signal.aborted) return
      const { followers } = useAudience.getState()
      const start = followers.length
      const enriched = batch.map((r, i) => enrich(r, start + i, now))
      useAudience.setState({
        followers: followers.concat(enriched),
        loading: { loaded: start + enriched.length, total, done: false },
      })
    }
    if (!signal.aborted) useAudience.setState((s) => ({ loading: { ...s.loading, done: true } }))
  } catch (e) {
    if (!signal.aborted) useAudience.setState((s) => ({ loading: { ...s.loading, done: true, error: e instanceof Error ? e.message : String(e) } }))
  }
}

async function* chunked(raw: RawFollower[], size = 2500): AsyncGenerator<RawFollower[]> {
  for (let i = 0; i < raw.length; i += size) {
    yield raw.slice(i, i + size)
    await new Promise((r) => setTimeout(r, 0))
  }
}

function begin(account: Account, total: number) {
  controller?.abort()
  controller = new AbortController()
  useAudience.setState({
    screen: 'audience',
    account,
    followers: [],
    loading: { loaded: 0, total, done: false },
    filters: { ...DEFAULT_FILTERS },
    selected: null,
    starred: loadStars(account.username),
  })
  return controller.signal
}

export const useAudience = create<AudienceState>((set, get) => ({
  screen: 'search',
  followers: [],
  loading: { loaded: 0, total: 0, done: true },
  filters: { ...DEFAULT_FILTERS },
  selected: null,
  starred: new Set(),
  filtersOpen: false,

  openAccount(account) {
    const total = Math.min(account.followersCount, account.loadLimit ?? 50_000)
    const signal = begin(account, total)
    const source = account.platform === 'vk' ? loadVkMembers(account, signal) : generateFollowers(account, 2000, signal)
    void stream(source, total, signal)
  },

  openImported(account, raw) {
    const signal = begin(account, raw.length)
    void stream(chunked(raw), raw.length, signal)
  },

  back() {
    controller?.abort()
    set({ screen: 'search', selected: null, filtersOpen: false })
  },

  setFilters(patch) {
    set({ filters: { ...get().filters, ...patch } })
  },

  resetFilters() {
    set({ filters: { ...DEFAULT_FILTERS, sort: get().filters.sort } })
  },

  select(index) {
    set({ selected: index })
  },

  toggleStar(username) {
    const { starred, account } = get()
    const next = new Set(starred)
    if (next.has(username)) next.delete(username)
    else next.add(username)
    if (account) saveStars(account.username, next)
    set({ starred: next })
  },

  setFiltersOpen(open) {
    set({ filtersOpen: open })
  },
}))
