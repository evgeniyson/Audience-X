import { create } from 'zustand'
import { DEFAULT_FILTERS, type Account, type Filters, type GalaxyColor, type GalaxyLayout, type Overlap, type RawFollower } from '../types'
import { call, onEngineEvent } from '../engine/client'
import { clearRows } from '../engine/rows'
import type { FilterResult } from '../engine/store'
import type { GalaxyColorData, GalaxyLayoutData } from '../engine/layout'

export type Screen = 'search' | 'audience'

export interface Loading {
  loaded: number
  total: number
  done: boolean
  error?: string
  fromCache?: boolean
  cachedAt?: number
  stopped?: boolean
  /** Лимит загрузки для этого устройства. */
  limit: number
}

export interface OverlapState {
  loaded: number
  total: number
  done: boolean
  error?: string
}

interface AudienceState {
  screen: Screen
  account?: Account
  session: number
  loading: Loading
  filters: Filters
  result: FilterResult | null
  selected: number | null
  starred: Set<string>
  starredIndices: Int32Array
  filtersOpen: boolean
  galaxyLayout: GalaxyLayout
  galaxyColor: GalaxyColor
  galaxy: { layout: GalaxyLayoutData; colors: GalaxyColorData } | null
  overlapLoading: Record<string, OverlapState>

  openAccount: (account: Account, opts?: { refresh?: boolean }) => void
  openImported: (account: Account, raw: RawFollower[]) => void
  back: () => void
  stopLoading: () => void
  setFilters: (patch: Partial<Filters>) => void
  resetFilters: () => void
  select: (index: number | null) => void
  toggleStar: (username: string) => void
  setFiltersOpen: (open: boolean) => void
  setGalaxyLayout: (l: GalaxyLayout) => void
  setGalaxyColor: (c: GalaxyColor) => void
  addOverlap: (target: Account) => Promise<void>
  removeOverlap: (sourceId: string) => void
  setOverlapMode: (sourceId: string, mode: Overlap['mode']) => void
}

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

/** Сколько подписчиков грузить на этом устройстве: телефону — меньше. */
export function deviceLoadLimit(): number {
  try {
    const coarse = window.matchMedia('(pointer: coarse)').matches
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    if (coarse || (mem !== undefined && mem <= 4)) return 120_000
  } catch {
    /* ignore */
  }
  return 250_000
}

// ───────────────────────── планировщики запросов к воркеру ─────────────────────────

let filterSeq = 0
let filterTimer: ReturnType<typeof setTimeout> | undefined
let lastFilterAt = 0

function scheduleFilter(urgent = false) {
  const { loading } = useAudience.getState()
  // Во время загрузки пересчитываем не чаще ~3 раз в секунду, при действиях пользователя — сразу.
  const wait = urgent ? 30 : loading.done ? 60 : Math.max(60, 350 - (Date.now() - lastFilterAt))
  clearTimeout(filterTimer)
  filterTimer = setTimeout(runFilter, wait)
}

async function runFilter() {
  const { filters, session } = useAudience.getState()
  const my = ++filterSeq
  lastFilterAt = Date.now()
  try {
    const result = await call('filter', { filters, now: Date.now() })
    if (my !== filterSeq || session !== useAudience.getState().session) return
    useAudience.setState({ result })
    void refreshStarred()
  } catch {
    /* следующая попытка придёт со следующим изменением */
  }
}

let galaxySeq = 0
let galaxyTimer: ReturnType<typeof setTimeout> | undefined
let lastGalaxyAt = 0

function scheduleGalaxy(urgent = false) {
  const { loading } = useAudience.getState()
  const wait = urgent ? 0 : loading.done ? 50 : Math.max(200, 1400 - (Date.now() - lastGalaxyAt))
  clearTimeout(galaxyTimer)
  galaxyTimer = setTimeout(runGalaxy, wait)
}

async function runGalaxy() {
  const { galaxyLayout, galaxyColor, session } = useAudience.getState()
  const my = ++galaxySeq
  lastGalaxyAt = Date.now()
  try {
    const galaxy = await call('galaxy', { layout: galaxyLayout, color: galaxyColor, now: Date.now() })
    if (my !== galaxySeq || session !== useAudience.getState().session) return
    useAudience.setState({ galaxy })
  } catch {
    /* ignore */
  }
}

async function refreshStarred() {
  const { starred, session } = useAudience.getState()
  if (!starred.size) {
    useAudience.setState({ starredIndices: new Int32Array(0) })
    return
  }
  const idx = await call('lookup', { usernames: [...starred] })
  if (session === useAudience.getState().session) useAudience.setState({ starredIndices: idx })
}

onEngineEvent((e) => {
  const s = useAudience.getState()
  if (e.t === 'progress') {
    if (e.session !== s.session) return
    useAudience.setState({
      loading: { ...s.loading, loaded: e.loaded, total: Math.max(e.total, e.loaded), done: e.done, error: e.error, fromCache: e.fromCache, cachedAt: e.cachedAt, stopped: e.stopped },
    })
    scheduleFilter()
    scheduleGalaxy(e.done)
  } else if (e.t === 'overlap-progress') {
    useAudience.setState({ overlapLoading: { ...s.overlapLoading, [e.sourceId]: { loaded: e.loaded, total: e.total, done: e.done, error: e.error } } })
  }
})

const EMPTY = new Int32Array(0)

function begin(account: Account, total: number, limit: number) {
  clearRows()
  useAudience.setState((s) => ({
    screen: 'audience',
    account,
    session: s.session + 1,
    loading: { loaded: 0, total, done: false, limit },
    filters: { ...DEFAULT_FILTERS },
    result: null,
    galaxy: null,
    selected: null,
    starred: loadStars(account.username),
    starredIndices: EMPTY,
    overlapLoading: {},
  }))
}

export const useAudience = create<AudienceState>((set, get) => ({
  screen: 'search',
  session: 0,
  loading: { loaded: 0, total: 0, done: true, limit: 0 },
  filters: { ...DEFAULT_FILTERS },
  result: null,
  selected: null,
  starred: new Set(),
  starredIndices: EMPTY,
  filtersOpen: false,
  galaxyLayout: 'galaxy',
  galaxyColor: 'gender',
  galaxy: null,
  overlapLoading: {},

  openAccount(account, opts) {
    const limit = Math.min(account.loadLimit ?? 300_000, deviceLoadLimit())
    const total = Math.min(account.followersCount, limit)
    begin(account, total, limit)
    void call('open', { account, limit, refresh: opts?.refresh }).then(({ session }) => {
      // Сессия воркера и стора совпадают по порядку открытия; сохраняем её номер.
      if (get().account === account) set({ session })
    })
  },

  openImported(account, raw) {
    begin(account, raw.length, raw.length)
    void call('open', { account, limit: raw.length }).then(async ({ session }) => {
      set({ session })
      await call('append', { raws: raw })
    })
  },

  back() {
    void call('stop', {})
    set({ screen: 'search', selected: null, filtersOpen: false })
  },

  stopLoading() {
    void call('stop', {})
  },

  setFilters(patch) {
    set({ filters: { ...get().filters, ...patch } })
    scheduleFilter(true)
  },

  resetFilters() {
    set({ filters: { ...DEFAULT_FILTERS, sort: get().filters.sort, overlaps: [] } })
    scheduleFilter(true)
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
    void refreshStarred()
  },

  setFiltersOpen(open) {
    set({ filtersOpen: open })
  },

  setGalaxyLayout(galaxyLayout) {
    set({ galaxyLayout })
    scheduleGalaxy(true)
  },

  setGalaxyColor(galaxyColor) {
    set({ galaxyColor })
    scheduleGalaxy(true)
  },

  async addOverlap(target) {
    const sourceId = target.sourceId
    if (!sourceId || get().filters.overlaps.some((o) => o.sourceId === sourceId)) return
    set({ overlapLoading: { ...get().overlapLoading, [sourceId]: { loaded: 0, total: target.followersCount, done: false } } })
    await call('overlap', { sourceId })
    const overlap: Overlap = { sourceId, title: target.fullName, mode: 'in' }
    get().setFilters({ overlaps: [...get().filters.overlaps, overlap] })
  },

  removeOverlap(sourceId) {
    void call('removeOverlap', { sourceId })
    get().setFilters({ overlaps: get().filters.overlaps.filter((o) => o.sourceId !== sourceId) })
  },

  setOverlapMode(sourceId, mode) {
    get().setFilters({ overlaps: get().filters.overlaps.map((o) => (o.sourceId === sourceId ? { ...o, mode } : o)) })
  },
}))
