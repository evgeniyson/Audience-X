import { lazy, Suspense, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, ChevronRight, Layers, LocateFixed, Minus, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import { useAudience } from '../../store/useAudience'
import { activeFilterCount, DEVICE_LABEL, RELATION_LABEL, timeAgo } from '../../lib/filterUtils'
import { AGE_MAX, AGE_MIN, type BubbleDim, type DotColor, type Filters, type SortKey } from '../../types'
import { GENDER_META } from '../../lib/meta'
import { NAME_BY_ID } from '../../data/names'
import { formatNumber, plural } from '../../lib/text'
import { FiltersPanel } from '../FiltersPanel'
import { useRow } from '../../engine/rows'
import type { Availability, FilterResult } from '../../engine/store'
import type { Legend } from '../../engine/colors'
import type { BubbleAction, BubbleNode } from '../../engine/bubbles'

export const Bubbles = lazy(() => import('../three/Bubbles').then((m) => ({ default: m.Bubbles })))

/** Нажатие на пузырь → фильтр этого сегмента. */
export function bubblePatch(a: BubbleAction): Partial<Filters> {
  switch (a.dim) {
    case 'gender':
      return { genders: [a.value] }
    case 'age':
      return { ageMin: a.min, ageMax: a.max, includeUnknownAge: false }
    case 'city':
      return { cities: [a.value] }
    case 'country':
      return { countries: [a.value] }
    case 'occupation':
      return { occupations: [a.value] }
    case 'device':
      return { devices: [a.value] }
    case 'relation':
      return { relations: [a.value] }
    case 'activity':
      return { lastSeenWithinDays: a.days }
  }
}

/** Фильтр по измерению группировки — для хлебных крошек. */
export function dimCrumb(dim: BubbleDim, f: Filters): { label: string; clear: Partial<Filters> } | null {
  switch (dim) {
    case 'gender':
      return f.genders.length
        ? {
            label: f.genders.map((g) => GENDER_META[g].plural).join(', '),
            clear: { genders: [] },
          }
        : null
    case 'age':
      return f.ageMin > AGE_MIN || f.ageMax < AGE_MAX
        ? {
            label: `${f.ageMin}${f.ageMax >= AGE_MAX ? '+' : `–${f.ageMax}`} лет`,
            clear: {
              ageMin: AGE_MIN,
              ageMax: AGE_MAX,
              includeUnknownAge: true,
            },
          }
        : null
    case 'city':
      return f.cities.length ? { label: f.cities.join(', '), clear: { cities: [] } } : null
    case 'country':
      return f.countries.length ? { label: f.countries.join(', '), clear: { countries: [] } } : null
    case 'occupation':
      return f.occupations.length ? { label: f.occupations.join(', '), clear: { occupations: [] } } : null
    case 'device':
      return f.devices.length
        ? {
            label: f.devices.map((d) => DEVICE_LABEL[d]).join(', '),
            clear: { devices: [] },
          }
        : null
    case 'relation':
      return f.relations.length
        ? {
            label: f.relations.map((r) => RELATION_LABEL[r]).join(', '),
            clear: { relations: [] },
          }
        : null
    case 'activity':
      return f.lastSeenWithinDays
        ? {
            label: `в сети за ${f.lastSeenWithinDays === 1 ? 'сутки' : `${f.lastSeenWithinDays} дн.`}`,
            clear: { lastSeenWithinDays: 0 },
          }
        : null
  }
}

export function useChips(filters: Filters, setFilters: (p: Partial<Filters>) => void) {
  const chips: Array<{
    key: string
    label: string
    color?: string
    clear: () => void
  }> = []
  const f = filters
  if (f.query.trim())
    chips.push({
      key: 'q',
      label: `«${f.query.trim()}»`,
      clear: () => setFilters({ query: '' }),
    })
  for (const g of f.genders)
    chips.push({
      key: `g-${g}`,
      label: GENDER_META[g].plural,
      color: GENDER_META[g].color,
      clear: () => setFilters({ genders: f.genders.filter((x) => x !== g) }),
    })
  if (f.ageMin > AGE_MIN || f.ageMax < AGE_MAX)
    chips.push({
      key: 'age',
      label: `${f.ageMin}${f.ageMax >= AGE_MAX ? '+' : `–${f.ageMax}`} лет`,
      clear: () => setFilters({ ageMin: AGE_MIN, ageMax: AGE_MAX }),
    })
  if (!f.includeUnknownAge)
    chips.push({
      key: 'agek',
      label: 'Возраст известен',
      clear: () => setFilters({ includeUnknownAge: true }),
    })
  for (const id of f.nameIds)
    chips.push({
      key: `n-${id}`,
      label: NAME_BY_ID.get(id)!.canonical,
      clear: () => setFilters({ nameIds: f.nameIds.filter((x) => x !== id) }),
    })
  if (f.birthdayWithinDays)
    chips.push({
      key: 'bd',
      label: `🎂 ДР в ${f.birthdayWithinDays} дн.`,
      clear: () => setFilters({ birthdayWithinDays: 0 }),
    })
  if (f.lastSeenWithinDays)
    chips.push({
      key: 'ls',
      label: `В сети за ${f.lastSeenWithinDays === 1 ? 'сутки' : `${f.lastSeenWithinDays} дн.`}`,
      clear: () => setFilters({ lastSeenWithinDays: 0 }),
    })
  for (const d of f.devices)
    chips.push({
      key: `d-${d}`,
      label: DEVICE_LABEL[d],
      clear: () => setFilters({ devices: f.devices.filter((x) => x !== d) }),
    })
  for (const c of f.cities)
    chips.push({
      key: `c-${c}`,
      label: c,
      clear: () => setFilters({ cities: f.cities.filter((x) => x !== c) }),
    })
  for (const c of f.countries)
    chips.push({
      key: `k-${c}`,
      label: c,
      clear: () => setFilters({ countries: f.countries.filter((x) => x !== c) }),
    })
  for (const r of f.relations)
    chips.push({
      key: `r-${r}`,
      label: RELATION_LABEL[r],
      clear: () => setFilters({ relations: f.relations.filter((x) => x !== r) }),
    })
  for (const o of f.occupations)
    chips.push({
      key: `o-${o}`,
      label: o,
      clear: () => setFilters({ occupations: f.occupations.filter((x) => x !== o) }),
    })
  if (f.minFollowers)
    chips.push({
      key: 'mf',
      label: `${formatNumber(f.minFollowers)}+ подписчиков`,
      clear: () => setFilters({ minFollowers: 0 }),
    })
  for (const o of f.overlaps)
    chips.push({
      key: `x-${o.sourceId}`,
      label: `${o.mode === 'in' ? '∩' : '∖'} ${o.title}`,
      color: '#0077ff',
      clear: () => useAudience.getState().removeOverlap(o.sourceId),
    })
  const ex = f.exclude
  const EXC = '#eb6263'
  for (const id of ex.nameIds)
    chips.push({
      key: `xn-${id}`,
      label: `не ${NAME_BY_ID.get(id)!.canonical}`,
      color: EXC,
      clear: () =>
        setFilters({
          exclude: { ...ex, nameIds: ex.nameIds.filter((x) => x !== id) },
        }),
    })
  for (const c of ex.cities)
    chips.push({
      key: `xc-${c}`,
      label: `не ${c}`,
      color: EXC,
      clear: () =>
        setFilters({
          exclude: { ...ex, cities: ex.cities.filter((x) => x !== c) },
        }),
    })
  for (const c of ex.countries)
    chips.push({
      key: `xk-${c}`,
      label: `не ${c}`,
      color: EXC,
      clear: () =>
        setFilters({
          exclude: { ...ex, countries: ex.countries.filter((x) => x !== c) },
        }),
    })
  for (const r of ex.relations)
    chips.push({
      key: `xr-${r}`,
      label: `не «${RELATION_LABEL[r]}»`,
      color: EXC,
      clear: () =>
        setFilters({
          exclude: { ...ex, relations: ex.relations.filter((x) => x !== r) },
        }),
    })
  for (const d of ex.devices)
    chips.push({
      key: `xd-${d}`,
      label: `не ${DEVICE_LABEL[d]}`,
      color: EXC,
      clear: () =>
        setFilters({
          exclude: { ...ex, devices: ex.devices.filter((x) => x !== d) },
        }),
    })
  for (const o of ex.occupations)
    chips.push({
      key: `xo-${o}`,
      label: `не ${o}`,
      color: EXC,
      clear: () =>
        setFilters({
          exclude: {
            ...ex,
            occupations: ex.occupations.filter((x) => x !== o),
          },
        }),
    })
  if (f.privacy !== 'all')
    chips.push({
      key: 'p',
      label: f.privacy === 'public' ? 'Открытые' : 'Закрытые',
      clear: () => setFilters({ privacy: 'all' }),
    })
  if (f.withAvatarOnly)
    chips.push({
      key: 'av',
      label: 'С фото',
      clear: () => setFilters({ withAvatarOnly: false }),
    })
  if (f.followedWithinDays)
    chips.push({
      key: 'fd',
      label: `Подписались за ${f.followedWithinDays} дн.`,
      clear: () => setFilters({ followedWithinDays: 0 }),
    })
  return chips
}

export const GROUPINGS: Array<{
  id: string
  label: string
  levels: BubbleDim[]
  needs?: 'lastSeen' | 'relation' | 'occupation' | 'country' | 'city'
}> = [
  {
    id: 'gac',
    label: 'Пол → Возраст → Город',
    levels: ['gender', 'age', 'city'],
  },
  {
    id: 'cga',
    label: 'Город → Пол → Возраст',
    levels: ['city', 'gender', 'age'],
    needs: 'city',
  },
  { id: 'ag', label: 'Возраст → Пол', levels: ['age', 'gender'] },
  {
    id: 'ad',
    label: 'Активность → Устройство',
    levels: ['activity', 'device'],
    needs: 'lastSeen',
  },
  {
    id: 'rg',
    label: 'Семейное положение → Пол',
    levels: ['relation', 'gender'],
    needs: 'relation',
  },
  {
    id: 'og',
    label: 'Работа и учёба → Пол',
    levels: ['occupation', 'gender'],
    needs: 'occupation',
  },
  {
    id: 'kc',
    label: 'Страна → Город',
    levels: ['country', 'city'],
    needs: 'country',
  },
]
export const COLORS: Array<[DotColor, string]> = [
  ['mono', 'Белые'],
  ['gender', 'Пол'],
  ['age', 'Возраст'],
  ['city', 'Город'],
  ['activity', 'Активность'],
]
export const DOT_HINT: Record<DotColor, string> = {
  mono: 'чем больше людей в группе, тем выше её гора',
  gender: 'точки сгруппированы по полу, внутри — по возрасту',
  age: 'в центре пузыря — младше, у края — старше',
  city: 'точки сгруппированы по городам',
  activity: 'в центре — недавно были в сети',
}

export function LegendView({ legend, compact }: { legend: Legend; compact?: boolean }) {
  if (legend.kind === 'categorical')
    return (
      <div className={`flex flex-wrap gap-y-1 ${compact ? 'gap-x-2' : 'gap-x-3'}`}>
        {(compact ? legend.items.slice(0, 4) : legend.items).map((it) => (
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
      <div
        className="h-2 w-full rounded-full"
        style={{
          background: `linear-gradient(90deg, ${legend.from}, ${legend.to})`,
        }}
      />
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

export function PersonTip({ index }: { index: number }) {
  const f = useRow(index)
  if (!f) return <span className="text-muted">…</span>
  return (
    <>
      <div className="font-semibold text-ink">{f.fullName || `@${f.username}`}</div>
      <div className="text-muted">{[f.age !== undefined ? `${f.age} ${plural(f.age, ['год', 'года', 'лет'])}` : null, f.city, f.lastSeen ? timeAgo(f.lastSeen) : null].filter(Boolean).join(' · ') || `@${f.username}`}</div>
    </>
  )
}

export function Breadcrumbs({ compact }: { compact?: boolean }) {
  const { filters, setFilters, bubbleLevels } = useAudience()
  const crumbs: Array<{ label: string; clear: Partial<Filters> }> = []
  for (const d of bubbleLevels) {
    const c = dimCrumb(d, filters)
    if (c) crumbs.push(c)
  }
  if (!crumbs.length) return null
  const clearFrom = (k: number) => setFilters(Object.assign({}, ...crumbs.slice(k).map((c) => c.clear)))
  return (
    <nav
      className={`no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-white/10 bg-black/45 px-1.5 py-1 font-semibold shadow-lg backdrop-blur-md ${compact ? 'text-xs' : 'text-[13px]'}`}
      aria-label="Путь по пузырям"
    >
      <button onClick={() => clearFrom(0)} className="shrink-0 rounded-full px-2 py-0.5 text-accent hover:bg-white/10">
        Все
      </button>
      {crumbs.map((c, k) => (
        <span key={k} className="flex shrink-0 items-center">
          <ChevronRight className="h-3.5 w-3.5 text-faint" />
          <button onClick={() => clearFrom(k + 1)} disabled={k === crumbs.length - 1} className={`rounded-full px-2 py-0.5 ${k === crumbs.length - 1 ? 'text-ink' : 'text-accent hover:bg-white/10'}`}>
            {c.label}
          </button>
        </span>
      ))}
    </nav>
  )
}

/** Круглая стеклянная кнопка поверх карты («+», «◎», «−»). */
export function RoundButton({ onClick, label, children, size = 44 }: { onClick: () => void; label: string; children: React.ReactNode; size?: number }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{ width: size, height: size }}
      className="pointer-events-auto flex items-center justify-center rounded-full border border-white/10 bg-black/45 text-ink shadow-lg backdrop-blur-md transition-colors hover:bg-white/10 active:bg-white/15"
    >
      {children}
    </button>
  )
}

/** Чип-переключатель с нативным списком (на телефоне открывается системный выбор). */
export function SelectChip<T extends string>({ value, options, onChange, icon, label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; icon?: React.ReactNode; label: string }) {
  return (
    <label className="pointer-events-auto relative flex h-9 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-white/10 bg-black/45 pr-8 pl-3 text-[13px] font-medium text-ink backdrop-blur-md">
      {icon}
      <span className="truncate">{options.find((o) => o[0] === value)?.[1]}</span>
      <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-faint" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)} className="absolute inset-0 cursor-pointer opacity-0">
        {options.map(([v, l]) => (
          <option key={v} value={v} className="bg-panel-solid text-ink">
            {l}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Доступные группировки и цвета точек для текущих данных. */
export function useBubbleOptions(av?: Availability) {
  const { bubbleLevels } = useAudience()
  const groupings = GROUPINGS.filter((g) => !g.needs || av?.[g.needs])
  const current = GROUPINGS.find((g) => g.levels.join() === bubbleLevels.join()) ?? GROUPINGS[0]
  const colors = COLORS.filter(([k]) => (k === 'activity' ? av?.lastSeen : k === 'city' ? av?.city : true))
  return { groupings, current, colors }
}

export function BubblesView({ result, compact }: { result: FilterResult | null; compact?: boolean }) {
  const { bubbles, selected, select, loading, filters, setFilters, starredIndices, bubbleLevels, dotColor, setBubbleLevels, setDotColor } = useAudience()
  const [reset, setReset] = useState(0)
  const [zoom, setZoom] = useState({ n: 0, factor: 1 })
  const { groupings, current, colors } = useBubbleOptions(result?.availability)
  const viewKey = useMemo(() => {
    const { sort: _sort, ...rest } = filters
    return JSON.stringify(rest) + '|' + bubbleLevels.join() + '|' + reset
  }, [filters, bubbleLevels, reset])
  const onBubble = (n: BubbleNode) => n.action && setFilters(bubblePatch(n.action))
  const zoomBy = (factor: number) => setZoom((z) => ({ n: z.n + 1, factor }))
  const setGrouping = (id: string) => {
    const g = GROUPINGS.find((x) => x.id === id)
    if (g) setBubbleLevels(g.levels)
  }

  const zoomPad = (
    <div className="flex gap-2">
      <RoundButton onClick={() => zoomBy(1.7)} label="Приблизить">
        <Plus className="h-4 w-4" />
      </RoundButton>
      <RoundButton onClick={() => setReset((x) => x + 1)} label="Общий вид">
        <LocateFixed className="h-4 w-4" />
      </RoundButton>
      <RoundButton onClick={() => zoomBy(1 / 1.7)} label="Отдалить">
        <Minus className="h-4 w-4" />
      </RoundButton>
    </div>
  )

  return (
    <div className="map-grid relative h-full w-full overflow-hidden">
      {bubbles ? (
        <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center text-sm text-muted">Загружаем 3D…</div>}>
          <Bubbles className="absolute inset-0" data={bubbles} selected={selected} starred={starredIndices} onBubble={onBubble} onSelect={select} personTip={(i) => <PersonTip index={i} />} viewKey={viewKey} compact={compact} zoomCmd={zoom} />
        </Suspense>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="h-40 w-40 animate-pulse rounded-full border border-white/10 bg-[radial-gradient(circle,rgba(255,255,255,0.1),transparent_70%)]" />
        </div>
      )}

      {compact ? (
        <>
          <div className="pointer-events-none absolute top-4 right-4 left-4 flex flex-col items-start gap-2.5">
            <h2 className="font-display text-[28px] leading-none font-light tracking-tight text-ink">Карта аудитории</h2>
            <div className="flex max-w-full flex-wrap gap-2">
              <SelectChip label="Группировка пузырей" value={current.id} options={groupings.map((g) => [g.id, g.label] as [string, string])} onChange={setGrouping} icon={<Layers className="h-3.5 w-3.5 shrink-0 text-muted" />} />
              <SelectChip label="Цвет точек" value={dotColor} options={colors.map(([k, l]) => [k, `Точки: ${l.toLowerCase()}`] as [DotColor, string])} onChange={setDotColor} />
            </div>
            <div className="pointer-events-auto max-w-full">
              <Breadcrumbs compact />
            </div>
          </div>
          <div className="pointer-events-none absolute right-4 bottom-4 left-4 flex items-end justify-between gap-3">
            {zoomPad}
            {result && (
              <div className="glass max-w-[52%] rounded-[20px] px-3.5 py-2.5">
                <div className="text-[11px] text-muted">{loading.done ? 'Подходят' : 'Загружаем…'}</div>
                <div className="num text-[26px] leading-tight text-ink">{formatNumber(result.count)}</div>
                {bubbles && (
                  <div className="mt-1 text-[11px] text-muted">
                    <LegendView legend={bubbles.legend} compact />
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="pointer-events-none absolute top-4 right-4 left-4 flex items-start gap-2">
            {result && (
              <div className="glass shrink-0 rounded-2xl px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-muted">{loading.done ? 'Подходят под фильтры' : 'Загружаем подписчиков…'}</div>
                <div className="num text-[30px] leading-tight">
                  {formatNumber(result.count)}
                  <span className="text-base text-faint"> / {formatNumber(result.total)}</span>
                </div>
              </div>
            )}
            <div className="pointer-events-auto min-w-0">
              <Breadcrumbs />
            </div>
          </div>
          <div className="pointer-events-none absolute right-4 bottom-4 flex flex-col items-end gap-2">
            {zoomPad}
            <SelectChip label="Группировка пузырей" value={current.id} options={groupings.map((g) => [g.id, g.label] as [string, string])} onChange={setGrouping} icon={<Layers className="h-3.5 w-3.5 shrink-0 text-muted" />} />
            <SelectChip label="Цвет точек" value={dotColor} options={colors.map(([k, l]) => [k, `Точки: ${l.toLowerCase()}`] as [DotColor, string])} onChange={setDotColor} />
          </div>
          {bubbles && (
            <div className="pointer-events-none absolute bottom-4 left-4 max-w-[min(260px,calc(100%-260px))]">
              <div className="glass rounded-2xl px-3.5 py-3 text-xs text-muted">
                <div className="mb-2">
                  <LegendView legend={bubbles.legend} />
                </div>
                Размер круга и высота горы — сколько людей. Точки — люди: {DOT_HINT[dotColor]}. Нажмите на пузырь, чтобы провалиться внутрь и отфильтровать. Колесо — приблизить, клик по точке — профиль.
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** Варианты сортировки для доступных данных. */
export function sortOptions(av?: Availability): Array<[SortKey, string]> {
  return [
    ['relevance', 'Релевантные'],
    ...(av?.lastSeen ? ([['online', 'Недавно в сети']] as Array<[SortKey, string]>) : []),
    ...(av?.followedAt ? ([['recent', 'Новые']] as Array<[SortKey, string]>) : []),
    ['name', 'Имя А–Я'],
    ['age-asc', 'Младше'],
    ['age-desc', 'Старше'],
    ...(av?.followers ? ([['popular', 'Популярные']] as Array<[SortKey, string]>) : []),
  ]
}

export function ResultsHeader({
  result,
  onOpenFilters,
  isDesktop,
  tab,
  setTab,
  starredCount,
}: {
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
  const sorts = sortOptions(av)
  return (
    <div className="shrink-0 space-y-3 px-3 pt-3 pb-2 sm:px-4">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
          <input
            value={filters.query}
            onChange={(e) => setFilters({ query: e.target.value })}
            placeholder="Имя, ник, работа… «-слово» исключает"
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
            {count > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-bg">{count}</span>}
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

export function MobileFilters({ open, onClose, result }: { open: boolean; onClose: () => void; result: FilterResult | null }) {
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
              <h2 className="font-display text-[26px] font-light tracking-tight">Фильтры</h2>
              <button onClick={onClose} className="rounded-full p-2 text-muted hover:bg-white/10" aria-label="Закрыть">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
              <FiltersPanel filters={filters} setFilters={setFilters} reset={resetFilters} result={result} />
            </div>
            <div className="border-t border-line p-3 pb-[max(env(safe-area-inset-bottom),12px)]">
              <button onClick={onClose} className="btn-primary h-12 w-full rounded-full text-[15px] font-bold">
                Показать {result ? formatNumber(result.count) : ''}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export function download(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
