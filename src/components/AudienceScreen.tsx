import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ChevronDown, Database, Download, Eye, EyeOff, Layers, RefreshCw, Search, SlidersHorizontal, Sparkles, Square, Star, X } from 'lucide-react'
import { useAudience } from '../store/useAudience'
import { activeFilterCount, DEVICE_LABEL, RELATION_LABEL, timeAgo } from '../lib/filterUtils'
import { AGE_MAX, AGE_MIN, type Filters, type GalaxyColor, type GalaxyLayout, type SortKey } from '../types'
import { GENDER_META } from '../lib/meta'
import { NAME_BY_ID } from '../data/names'
import { formatCompact, formatNumber, plural } from '../lib/text'
import { FiltersPanel } from './FiltersPanel'
import { FollowerList, ListSkeleton } from './FollowerList'
import { FollowerSheet } from './FollowerSheet'
import { StatsPanel } from './stats/StatsPanel'
import { useMediaQuery } from '../lib/useMediaQuery'
import { call } from '../engine/client'
import { useRow } from '../engine/rows'
import type { FilterResult } from '../engine/store'
import type { GalaxyLabel, LabelAction, Legend } from '../engine/layout'

const Galaxy = lazy(() => import('./three/Galaxy').then((m) => ({ default: m.Galaxy })))

function toggleIn<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v]
}

function labelActive(a: LabelAction | undefined, f: Filters): boolean {
  if (!a) return false
  switch (a.type) {
    case 'gender':
      return f.genders.includes(a.value)
    case 'age':
      return f.ageMin === a.min && f.ageMax === a.max
    case 'city':
      return f.cities.includes(a.value)
    case 'device':
      return f.devices.includes(a.value)
    case 'lastSeen':
      return f.lastSeenWithinDays === a.days
  }
}

function labelPatch(a: LabelAction, f: Filters): Partial<Filters> {
  switch (a.type) {
    case 'gender':
      return { genders: toggleIn(f.genders, a.value) }
    case 'age':
      return labelActive(a, f) ? { ageMin: AGE_MIN, ageMax: AGE_MAX } : { ageMin: a.min, ageMax: a.max }
    case 'city':
      return { cities: toggleIn(f.cities, a.value) }
    case 'device':
      return { devices: toggleIn(f.devices, a.value) }
    case 'lastSeen':
      return { lastSeenWithinDays: labelActive(a, f) ? 0 : a.days }
  }
}

function useChips(filters: Filters, setFilters: (p: Partial<Filters>) => void) {
  const chips: Array<{ key: string; label: string; color?: string; clear: () => void }> = []
  const f = filters
  if (f.query.trim()) chips.push({ key: 'q', label: `«${f.query.trim()}»`, clear: () => setFilters({ query: '' }) })
  for (const g of f.genders) chips.push({ key: `g-${g}`, label: GENDER_META[g].plural, color: GENDER_META[g].color, clear: () => setFilters({ genders: f.genders.filter((x) => x !== g) }) })
  if (f.ageMin > AGE_MIN || f.ageMax < AGE_MAX) chips.push({ key: 'age', label: `${f.ageMin}${f.ageMax >= AGE_MAX ? '+' : `–${f.ageMax}`} лет`, clear: () => setFilters({ ageMin: AGE_MIN, ageMax: AGE_MAX }) })
  if (!f.includeUnknownAge) chips.push({ key: 'agek', label: 'Возраст известен', clear: () => setFilters({ includeUnknownAge: true }) })
  for (const id of f.nameIds) chips.push({ key: `n-${id}`, label: NAME_BY_ID.get(id)!.canonical, clear: () => setFilters({ nameIds: f.nameIds.filter((x) => x !== id) }) })
  if (f.birthdayWithinDays) chips.push({ key: 'bd', label: `🎂 ДР в ${f.birthdayWithinDays} дн.`, clear: () => setFilters({ birthdayWithinDays: 0 }) })
  if (f.lastSeenWithinDays) chips.push({ key: 'ls', label: `В сети за ${f.lastSeenWithinDays === 1 ? 'сутки' : `${f.lastSeenWithinDays} дн.`}`, clear: () => setFilters({ lastSeenWithinDays: 0 }) })
  for (const d of f.devices) chips.push({ key: `d-${d}`, label: DEVICE_LABEL[d], clear: () => setFilters({ devices: f.devices.filter((x) => x !== d) }) })
  for (const c of f.cities) chips.push({ key: `c-${c}`, label: c, clear: () => setFilters({ cities: f.cities.filter((x) => x !== c) }) })
  for (const c of f.countries) chips.push({ key: `k-${c}`, label: c, clear: () => setFilters({ countries: f.countries.filter((x) => x !== c) }) })
  for (const r of f.relations) chips.push({ key: `r-${r}`, label: RELATION_LABEL[r], clear: () => setFilters({ relations: f.relations.filter((x) => x !== r) }) })
  for (const o of f.occupations) chips.push({ key: `o-${o}`, label: o, clear: () => setFilters({ occupations: f.occupations.filter((x) => x !== o) }) })
  if (f.minFollowers) chips.push({ key: 'mf', label: `${formatNumber(f.minFollowers)}+ подписчиков`, clear: () => setFilters({ minFollowers: 0 }) })
  for (const o of f.overlaps)
    chips.push({ key: `x-${o.sourceId}`, label: `${o.mode === 'in' ? '∩' : '∖'} ${o.title}`, color: '#0077ff', clear: () => useAudience.getState().removeOverlap(o.sourceId) })
  if (f.privacy !== 'all') chips.push({ key: 'p', label: f.privacy === 'public' ? 'Открытые' : 'Закрытые', clear: () => setFilters({ privacy: 'all' }) })
  if (f.withAvatarOnly) chips.push({ key: 'av', label: 'С фото', clear: () => setFilters({ withAvatarOnly: false }) })
  if (f.followedWithinDays) chips.push({ key: 'fd', label: `Подписались за ${f.followedWithinDays} дн.`, clear: () => setFilters({ followedWithinDays: 0 }) })
  return chips
}

function TopBar({ onExport, canExport }: { onExport: () => void; canExport: boolean }) {
  const { account, back, loading, stopLoading, openAccount } = useAudience()
  if (!account) return null
  const progress = loading.total ? Math.min(1, loading.loaded / loading.total) : 0
  const limited = account.followersCount > loading.limit && loading.limit > 0
  return (
    <header className="relative z-20 shrink-0 border-b border-line bg-bg/70 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-3 sm:px-4">
        <button onClick={back} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10" aria-label="Назад к поиску">
          <ArrowLeft className="h-5 w-5" />
        </button>
        {account.photoUrl ? (
          <img src={account.photoUrl} alt="" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-full object-cover" />
        ) : (
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg"
            style={{ background: `conic-gradient(from 200deg, hsl(${account.hue} 80% 60%), hsl(${(account.hue + 60) % 360} 75% 55%), hsl(${account.hue} 80% 60%))` }}
            aria-hidden
          >
            <div className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-bg text-sm font-bold">{account.username.slice(0, 1).toUpperCase()}</div>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[15px] font-bold">{account.platform === 'vk' ? account.fullName : `@${account.username}`}</span>
            {account.isDemo && <span className="shrink-0 rounded-full border border-unknown/50 bg-unknown/15 px-2 py-px text-[10px] font-bold tracking-wide text-amber-200 uppercase">Демо</span>}
            {account.platform === 'vk' && <span className="shrink-0 rounded-full bg-[#0077ff] px-2 py-px text-[10px] font-bold tracking-wide text-white">VK</span>}
          </div>
          <div className="truncate text-xs text-muted">
            {account.platform === 'vk' ? `vk.com/${account.username}` : account.fullName} · {formatCompact(account.followersCount)}{' '}
            {plural(account.followersCount, ['подписчик', 'подписчика', 'подписчиков'])}
          </div>
        </div>
        <button
          onClick={onExport}
          disabled={!canExport}
          className="flex h-10 items-center gap-2 rounded-full border border-line px-3 text-sm font-semibold text-ink hover:bg-white/10 disabled:opacity-40"
          title="Скачать найденных в CSV"
        >
          <Download className="h-4 w-4" />
          <span className="hidden sm:inline">CSV</span>
        </button>
      </div>

      {(!loading.done || loading.fromCache || loading.stopped || limited) && (
        <div className="flex min-h-8 items-center gap-2 border-t border-line px-4 py-1.5 text-xs text-muted">
          {!loading.done ? (
            <>
              <span className="tabular-nums">
                Загружено {formatNumber(loading.loaded)} из {formatNumber(loading.total)}
              </span>
              <span className="hidden text-faint sm:inline">
                {account.sourceId?.startsWith('group:') ? '· бережный темп, чтобы VK не ограничил доступ · ' : '· '}фильтры уже работают
              </span>
              <button onClick={stopLoading} className="ml-auto flex items-center gap-1 rounded-full border border-line px-2.5 py-0.5 font-semibold text-ink hover:bg-white/10">
                <Square className="h-3 w-3" fill="currentColor" /> Стоп
              </button>
            </>
          ) : (
            <>
              {loading.fromCache && (
                <span className="flex items-center gap-1">
                  <Database className="h-3.5 w-3.5" /> Из кеша · {loading.cachedAt ? timeAgo(loading.cachedAt) : ''}
                </span>
              )}
              {loading.stopped && <span>· загружено {formatNumber(loading.loaded)} — остановлено</span>}
              {!loading.fromCache && !loading.stopped && limited && <span>Загружены первые {formatNumber(loading.loaded)} — лимит для этого устройства</span>}
              {account.platform === 'vk' && (
                <button onClick={() => openAccount(account, { refresh: true })} className="ml-auto flex items-center gap-1 rounded-full border border-line px-2.5 py-0.5 font-semibold text-ink hover:bg-white/10">
                  <RefreshCw className="h-3 w-3" /> Обновить
                </button>
              )}
            </>
          )}
        </div>
      )}
      {!loading.done && (
        <div className="absolute right-0 bottom-0 left-0 h-[2px] bg-white/5">
          <div className="brand-gradient h-full transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </header>
  )
}

const LAYOUTS: Array<[GalaxyLayout, string]> = [
  ['galaxy', 'Галактика'],
  ['cities', 'Города'],
  ['age', 'Возраст'],
  ['activity', 'Активность'],
]
const COLORS: Array<[GalaxyColor, string]> = [
  ['gender', 'Пол'],
  ['age', 'Возраст'],
  ['city', 'Город'],
  ['activity', 'Активность'],
]
const HINT: Record<GalaxyLayout, string> = {
  galaxy: 'Каждая звезда — человек. Рукав — пол, расстояние от центра — возраст, внешнее гало — возраст неизвестен.',
  cities: 'Каждое скопление — город, его размер — сколько там людей. В центре — остальные города.',
  age: 'Столбики — сколько людей каждого возраста, дорожки — пол. Справа — без возраста.',
  activity: 'Ближе к центру — недавно были в сети. Рукав — устройство, гало — нет данных.',
}

function LegendView({ legend }: { legend: Legend }) {
  if (legend.kind === 'categorical')
    return (
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {legend.items.map((it) => (
          <span key={it.label} className="inline-flex items-center gap-1.5 text-ink">
            <span className="h-2 w-2 rounded-full" style={{ background: it.color }} />
            {it.label}
          </span>
        ))}
      </div>
    )
  return (
    <div>
      <div className="mb-1 text-ink">{legend.title}</div>
      <div className="h-2 w-full rounded-full" style={{ background: `linear-gradient(90deg, ${legend.from}, ${legend.to})` }} />
      <div className="mt-1 flex justify-between text-[10px] text-faint">
        {legend.stops.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
      <div className="mt-1 flex items-center gap-1.5 text-[10px] text-faint">
        <span className="h-2 w-2 rounded-full" style={{ background: legend.unknown }} /> {legend.unknownLabel}
      </div>
    </div>
  )
}

function ModeSwitch<T extends string>({ value, options, onChange, label, nowrap }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string; nowrap?: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-11 shrink-0 text-[10px] font-bold tracking-wider text-faint uppercase">{label}</span>
      <div className={`flex gap-1 ${nowrap ? 'no-scrollbar overflow-x-auto' : 'flex-wrap'}`}>
        {options.map(([v, l]) => (
          <button
            key={v}
            onClick={() => onChange(v)}
            aria-pressed={value === v}
            className={`h-7 shrink-0 rounded-full px-2.5 text-xs font-semibold transition-colors ${value === v ? 'bg-white text-bg' : 'bg-white/[0.06] text-muted hover:text-ink'}`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}

function HoverCard({ index }: { index: number }) {
  const f = useRow(index)
  if (!f) return <span className="text-muted">…</span>
  return (
    <>
      <div className="font-semibold text-ink">{f.fullName || `@${f.username}`}</div>
      <div className="text-muted">{[f.age !== undefined ? `${f.age} ${plural(f.age, ['год', 'года', 'лет'])}` : null, f.city, f.lastSeen ? timeAgo(f.lastSeen) : null].filter(Boolean).join(' · ') || `@${f.username}`}</div>
    </>
  )
}

function GalaxyView({ result, compact }: { result: FilterResult | null; compact?: boolean }) {
  const { galaxy, selected, select, loading, filters, setFilters, starredIndices, galaxyLayout, galaxyColor, setGalaxyLayout, setGalaxyColor } = useAudience()
  const [hovered, setHovered] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)
  const av = result?.availability
  const layouts = LAYOUTS.filter(([k]) => (k === 'activity' ? av?.lastSeen : k === 'cities' ? av?.city : true))
  const colors = COLORS.filter(([k]) => (k === 'activity' ? av?.lastSeen : k === 'city' ? av?.city : true))
  const activeLabels = useMemo(() => new Set((galaxy?.layout.labels ?? []).filter((l) => labelActive(l.action, filters)).map((l) => l.id)), [galaxy, filters])
  const mask = result && galaxy && result.mask.length === galaxy.layout.n ? result.mask : null

  const onLabel = (l: GalaxyLabel) => l.action && setFilters(labelPatch(l.action, filters))

  return (
    <div className="relative h-full w-full overflow-hidden">
      {galaxy && galaxy.layout.n > 0 ? (
        <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center text-sm text-muted">Загружаем 3D…</div>}>
          <Galaxy
            className="absolute inset-0"
            positions={galaxy.layout.positions}
            colors={galaxy.colors.colors}
            labels={galaxy.layout.labels}
            rings={galaxy.layout.rings}
            activeLabels={activeLabels}
            onLabel={onLabel}
            mask={mask}
            selected={selected}
            starred={starredIndices}
            onSelect={select}
            onHover={setHovered}
            hovered={hovered}
            hoverContent={hovered !== null ? <HoverCard index={hovered} /> : null}
            layout={galaxyLayout}
            compact={compact}
          />
        </Suspense>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="h-24 w-24 animate-pulse rounded-full bg-[radial-gradient(circle,rgba(255,150,200,0.35),transparent_70%)]" />
        </div>
      )}

      <div className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-4">
        {result && (
          <div className="glass rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-muted">{loading.done ? 'Подходят под фильтры' : 'Загружаем подписчиков…'}</div>
            <div className="text-xl font-extrabold tabular-nums sm:text-2xl">
              {formatNumber(result.count)}
              <span className="text-sm font-semibold text-faint"> / {formatNumber(result.total)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Переключатели режимов */}
      {compact ? (
        <div className="absolute bottom-5 left-3">
          <button onClick={() => setMenu(!menu)} className="flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-semibold text-ink backdrop-blur" aria-expanded={menu}>
            <Layers className="h-3.5 w-3.5" /> {LAYOUTS.find(([k]) => k === galaxyLayout)?.[1]} · {COLORS.find(([k]) => k === galaxyColor)?.[1].toLowerCase()}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${menu ? 'rotate-180' : ''}`} />
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
              <div className="absolute bottom-10 left-0 z-20 w-[min(calc(100vw-24px),360px)] space-y-2 rounded-2xl border border-line bg-panel-solid/95 p-2.5 shadow-2xl backdrop-blur">
                <ModeSwitch
                  nowrap
                  label="Вид"
                  value={galaxyLayout}
                  options={layouts}
                  onChange={(v) => {
                    setGalaxyLayout(v)
                    setMenu(false)
                  }}
                />
                <ModeSwitch
                  nowrap
                  label="Цвет"
                  value={galaxyColor}
                  options={colors}
                  onChange={(v) => {
                    setGalaxyColor(v)
                    setMenu(false)
                  }}
                />
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="glass absolute top-4 right-4 space-y-1.5 rounded-2xl p-2.5">
            <ModeSwitch label="Вид" value={galaxyLayout} options={layouts} onChange={setGalaxyLayout} />
            <ModeSwitch label="Цвет" value={galaxyColor} options={colors} onChange={setGalaxyColor} />
          </div>
          {galaxy && (
            <div className="pointer-events-none absolute bottom-4 left-4 max-w-xs">
              <div className="glass rounded-2xl px-3.5 py-3 text-xs text-muted">
                <div className="mb-2">
                  <LegendView legend={galaxy.colors.legend} />
                </div>
                {HINT[galaxyLayout]} Подписи можно нажимать — это фильтры. Тусклые точки не подходят под фильтры.
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function ResultsHeader({ result, onOpenFilters, isDesktop, tab, setTab, starredCount }: {
  result: FilterResult | null
  onOpenFilters: () => void
  isDesktop: boolean
  tab: 'list' | 'stats' | 'starred'
  setTab: (t: 'list' | 'stats' | 'starred') => void
  starredCount: number
}) {
  const { filters, setFilters, resetFilters, loading } = useAudience()
  const chips = useChips(filters, setFilters)
  const count = activeFilterCount(filters)
  const av = result?.availability
  const sorts: Array<[SortKey, string]> = [
    ['relevance', 'Релевантные'],
    ...(av?.lastSeen ? ([['online', 'Недавно в сети']] as Array<[SortKey, string]>) : []),
    ...(av?.followedAt ? ([['recent', 'Новые']] as Array<[SortKey, string]>) : []),
    ['name', 'Имя А–Я'],
    ['age-asc', 'Младше'],
    ['age-desc', 'Старше'],
    ...(av?.followers ? ([['popular', 'Популярные']] as Array<[SortKey, string]>) : []),
  ]
  return (
    <div className="shrink-0 space-y-3 px-3 pt-3 pb-2 sm:px-4">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
          <input
            value={filters.query}
            onChange={(e) => setFilters({ query: e.target.value })}
            placeholder="Имя, ник, работа, слово из статуса…"
            enterKeyHint="search"
            className="h-12 w-full rounded-2xl border border-line bg-white/[0.05] pr-10 pl-10 text-base text-ink outline-none placeholder:text-faint focus:border-accent"
            aria-label="Поиск по подписчикам"
          />
          {filters.query && (
            <button onClick={() => setFilters({ query: '' })} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1.5 text-faint hover:text-ink" aria-label="Очистить поиск">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {!isDesktop && (
          <button
            onClick={onOpenFilters}
            aria-label={count ? `Фильтры, активно: ${count}` : 'Фильтры'}
            className={`relative flex h-12 items-center gap-2 rounded-2xl border px-4 text-sm font-semibold ${count ? 'border-accent bg-accent/15 text-ink' : 'border-line bg-white/[0.05] text-ink'}`}
          >
            <SlidersHorizontal className="h-[18px] w-[18px]" />
            <span className="hidden min-[400px]:inline">Фильтры</span>
            {count > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">{count}</span>}
          </button>
        )}
      </div>

      {chips.length > 0 && (
        <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 sm:-mx-4 sm:px-4">
          {chips.map((c) => (
            <button
              key={c.key}
              onClick={c.clear}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-white/[0.06] pr-2 pl-3 text-[13px] font-medium text-ink"
              style={c.color ? { borderColor: c.color } : undefined}
            >
              {c.color && <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />}
              <span className="max-w-[180px] truncate">{c.label}</span>
              <X className="h-3.5 w-3.5 text-muted" />
            </button>
          ))}
          {chips.length > 1 && (
            <button onClick={resetFilters} className="h-8 shrink-0 px-2 text-[13px] font-semibold text-accent">
              Сбросить всё
            </button>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex shrink-0 rounded-xl border border-line bg-white/[0.03] p-0.5 text-[13px] font-semibold whitespace-nowrap" role="tablist">
          {(
            [
              ['list', 'Список'],
              ['stats', 'Аналитика'],
              ['starred', `★ ${starredCount}`],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`h-8 rounded-[10px] px-2.5 transition-colors sm:px-3 ${tab === k ? 'bg-white/14 text-ink' : 'text-muted hover:text-ink'}`}
              title={k === 'starred' ? 'Отмеченные' : undefined}
              aria-label={k === 'starred' ? `Отмеченные: ${starredCount}` : undefined}
            >
              {l}
            </button>
          ))}
        </div>
        {tab === 'list' && (
          <label className="relative flex min-w-0 items-center">
            <span className="sr-only">Сортировка</span>
            <select
              value={filters.sort}
              onChange={(e) => setFilters({ sort: e.target.value as SortKey })}
              className="h-9 max-w-full appearance-none truncate rounded-xl border border-line bg-white/[0.03] pr-8 pl-3 text-[13px] font-medium text-ink outline-none"
            >
              {sorts.map(([k, l]) => (
                <option key={k} value={k} className="bg-panel-solid">
                  {l}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 h-4 w-4 text-faint" />
          </label>
        )}
      </div>
      {result && tab === 'list' && (
        <div className="text-xs text-faint">
          Найдено <span className="font-semibold text-ink tabular-nums">{formatNumber(result.count)}</span> из {formatNumber(result.total)}
          {!loading.done && ' · ещё загружаются'}
          <span className="hidden sm:inline"> · {result.tookMs.toFixed(0)} мс</span>
        </div>
      )}
    </div>
  )
}

function MobileFilters({ open, onClose, result }: { open: boolean; onClose: () => void; result: FilterResult | null }) {
  const { filters, setFilters, resetFilters } = useAudience()
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-40 flex flex-col justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/60" onClick={onClose} />
          <motion.div
            className="relative flex max-h-[92dvh] flex-col rounded-t-3xl border-t border-line bg-panel-solid"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            role="dialog"
            aria-modal
            aria-label="Фильтры"
          >
            <div className="flex items-center justify-between px-4 pt-4 pb-2">
              <h2 className="text-lg font-bold">Фильтры</h2>
              <button onClick={onClose} className="rounded-full p-2 text-muted hover:bg-white/10" aria-label="Закрыть">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
              <FiltersPanel filters={filters} setFilters={setFilters} reset={resetFilters} result={result} />
            </div>
            <div className="border-t border-line p-3 pb-[max(env(safe-area-inset-bottom),12px)]">
              <button onClick={onClose} className="brand-gradient h-12 w-full rounded-2xl text-[15px] font-bold text-white shadow-lg">
                Показать {result ? formatNumber(result.count) : ''}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function download(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function AudienceScreen() {
  const { account, loading, filters, setFilters, resetFilters, result, selected, select, starred, starredIndices, toggleStar, filtersOpen, setFiltersOpen } = useAudience()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const [tab, setTab] = useState<'list' | 'stats' | 'starred'>('list')
  const [galaxyVisible, setGalaxyVisible] = useState(true)

  useEffect(() => {
    if (isDesktop) setFiltersOpen(false)
  }, [isDesktop, setFiltersOpen])

  const doExport = async () => {
    if (!result || !account) return
    const indices = tab === 'starred' ? starredIndices : result.indices
    const csv = await call('csv', { indices: Array.from(indices) })
    download(csv, `${account.username}_${tab === 'starred' ? 'starred' : 'filtered'}_${indices.length}.csv`)
  }

  const empty = (
    <div className="max-w-xs text-center">
      <Sparkles className="mx-auto mb-3 h-8 w-8 text-faint" />
      <div className="font-semibold text-ink">{loading.done ? 'Никого не нашли' : 'Пока никого — данные ещё загружаются'}</div>
      <p className="mt-1 text-sm text-muted">Попробуйте ослабить фильтры: расширить возраст или включить людей без указанного возраста.</p>
      <button onClick={resetFilters} className="mt-4 rounded-xl border border-line px-4 py-2 text-sm font-semibold hover:bg-white/5">
        Сбросить фильтры
      </button>
    </div>
  )

  const emptyStarred = (
    <div className="max-w-xs text-center">
      <Star className="mx-auto mb-3 h-8 w-8 text-faint" />
      <div className="font-semibold text-ink">Пока никого не отметили</div>
      <p className="mt-1 text-sm text-muted">Нажмите ☆ рядом с человеком, чтобы собрать короткий список кандидатов. Отмеченные горят золотом в 3D.</p>
    </div>
  )

  const listBody = (
    <>
      {!result && <ListSkeleton />}
      {result && tab === 'list' && <FollowerList indices={result.indices} selected={selected} starred={starred} onSelect={select} onStar={toggleStar} empty={empty} />}
      {result && tab === 'starred' && <FollowerList indices={starredIndices} selected={selected} starred={starred} onSelect={select} onStar={toggleStar} empty={emptyStarred} />}
      {result && tab === 'stats' && (
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-24 sm:px-4 lg:pb-4">
          <StatsPanel result={result} total={result.total} />
        </div>
      )}
    </>
  )

  const header = <ResultsHeader result={result} isDesktop={isDesktop} onOpenFilters={() => setFiltersOpen(true)} tab={tab} setTab={setTab} starredCount={starred.size} />

  return (
    <div className="flex h-dvh flex-col">
      <TopBar onExport={() => void doExport()} canExport={!!result?.count} />
      {loading.error && <div className="bg-red-500/20 px-4 py-2 text-sm text-red-200">Ошибка загрузки: {loading.error}. Уже загруженные данные можно фильтровать.</div>}

      {isDesktop ? (
        <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)_420px] xl:grid-cols-[360px_minmax(0,1fr)_460px]">
          <aside className="scroll-thin min-h-0 overflow-y-auto border-r border-line">
            <FiltersPanel filters={filters} setFilters={setFilters} reset={resetFilters} result={result} />
          </aside>
          <main className="relative min-h-0">
            <GalaxyView result={result} />
          </main>
          <section className="flex min-h-0 flex-col border-l border-line bg-bg/60">
            {header}
            {listBody}
          </section>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {galaxyVisible ? (
            <div className="relative h-[36dvh] shrink-0">
              <GalaxyView result={result} compact />
              <button
                onClick={() => setGalaxyVisible(false)}
                className="absolute top-3 right-3 flex h-8 items-center gap-1.5 rounded-full bg-black/50 px-3 text-xs font-semibold text-muted backdrop-blur"
              >
                <EyeOff className="h-3.5 w-3.5" /> Скрыть 3D
              </button>
            </div>
          ) : (
            <button onClick={() => setGalaxyVisible(true)} className="flex h-10 shrink-0 items-center justify-center gap-1.5 border-b border-line text-xs font-semibold text-muted">
              <Eye className="h-3.5 w-3.5" /> Показать 3D-карту аудитории
            </button>
          )}
          <div className={`relative z-10 flex min-h-0 flex-1 flex-col bg-bg/95 backdrop-blur-xl ${galaxyVisible ? '-mt-3 rounded-t-3xl border-t border-line' : ''}`}>
            {header}
            {listBody}
          </div>
          <MobileFilters open={filtersOpen} onClose={() => setFiltersOpen(false)} result={result} />
        </div>
      )}

      <FollowerSheet index={selected} account={account} starred={starred} onClose={() => select(null)} onStar={toggleStar} />
    </div>
  )
}
