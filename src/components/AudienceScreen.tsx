import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ChevronDown, Download, Eye, EyeOff, Search, SlidersHorizontal, Sparkles, Star, X } from 'lucide-react'
import { useAudience } from '../store/useAudience'
import { activeFilterCount, applyFilters, displayName, type FilterResult } from '../lib/filter'
import { AGE_MAX, AGE_MIN, type Filters, type SortKey } from '../types'
import { GENDER_META } from '../lib/meta'
import { NAME_BY_ID } from '../data/names'
import { formatCompact, formatNumber, plural } from '../lib/text'
import { FiltersPanel } from './FiltersPanel'
import { FollowerList, ListSkeleton } from './FollowerList'
import { FollowerSheet } from './FollowerSheet'
import { StatsPanel } from './stats/StatsPanel'
import { exportCsv } from '../lib/exportCsv'
import { useMediaQuery } from '../lib/useMediaQuery'

const Galaxy = lazy(() => import('./three/Galaxy').then((m) => ({ default: m.Galaxy })))

const SORTS: Array<[SortKey, string]> = [
  ['relevance', 'Релевантные'],
  ['recent', 'Новые'],
  ['name', 'Имя А–Я'],
  ['age-asc', 'Младше'],
  ['age-desc', 'Старше'],
]

function useChips(filters: Filters, setFilters: (p: Partial<Filters>) => void) {
  const chips: Array<{ key: string; label: string; color?: string; clear: () => void }> = []
  if (filters.query.trim()) chips.push({ key: 'q', label: `«${filters.query.trim()}»`, clear: () => setFilters({ query: '' }) })
  for (const g of filters.genders)
    chips.push({ key: `g-${g}`, label: GENDER_META[g].plural, color: GENDER_META[g].color, clear: () => setFilters({ genders: filters.genders.filter((x) => x !== g) }) })
  if (filters.ageMin > AGE_MIN || filters.ageMax < AGE_MAX)
    chips.push({ key: 'age', label: `${filters.ageMin}${filters.ageMax >= AGE_MAX ? '+' : `–${filters.ageMax}`} лет`, clear: () => setFilters({ ageMin: AGE_MIN, ageMax: AGE_MAX }) })
  if (!filters.includeUnknownAge) chips.push({ key: 'agek', label: 'Возраст известен', clear: () => setFilters({ includeUnknownAge: true }) })
  for (const id of filters.nameIds)
    chips.push({ key: `n-${id}`, label: NAME_BY_ID.get(id)!.canonical, clear: () => setFilters({ nameIds: filters.nameIds.filter((x) => x !== id) }) })
  for (const c of filters.cities) chips.push({ key: `c-${c}`, label: c, clear: () => setFilters({ cities: filters.cities.filter((x) => x !== c) }) })
  if (filters.privacy !== 'all') chips.push({ key: 'p', label: filters.privacy === 'public' ? 'Открытые' : 'Закрытые', clear: () => setFilters({ privacy: 'all' }) })
  if (filters.withAvatarOnly) chips.push({ key: 'av', label: 'С фото', clear: () => setFilters({ withAvatarOnly: false }) })
  if (filters.followedWithinDays)
    chips.push({ key: 'fd', label: `Подписались за ${filters.followedWithinDays} дн.`, clear: () => setFilters({ followedWithinDays: 0 }) })
  return chips
}

function TopBar({ onExport, canExport }: { onExport: () => void; canExport: boolean }) {
  const { account, back, loading } = useAudience()
  if (!account) return null
  const progress = loading.total ? loading.loaded / loading.total : 0
  return (
    <header className="relative z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-bg/70 px-3 backdrop-blur-xl sm:px-4">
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
          <span className="truncate text-[15px] font-bold">@{account.username}</span>
          {account.isDemo && <span className="shrink-0 rounded-full border border-unknown/50 bg-unknown/15 px-2 py-px text-[10px] font-bold tracking-wide text-amber-200 uppercase">Демо</span>}
          {account.platform === 'vk' && <span className="shrink-0 rounded-full bg-[#0077ff] px-2 py-px text-[10px] font-bold tracking-wide text-white">VK</span>}
        </div>
        <div className="truncate text-xs text-muted">
          {account.fullName} · {formatCompact(account.followersCount)} {plural(account.followersCount, ['подписчик', 'подписчика', 'подписчиков'])}
          {account.loadLimit && account.followersCount > account.loadLimit ? ` · загружаем первые ${formatCompact(account.loadLimit)}` : ''}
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
      {!loading.done && (
        <div className="absolute right-0 bottom-0 left-0 h-[2px] bg-white/5">
          <div className="brand-gradient h-full transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </header>
  )
}

function GalaxyView({ result, compact }: { result: FilterResult | null; compact?: boolean }) {
  const { followers, selected, select, loading } = useAudience()
  const describe = useCallback(
    (i: number) => {
      const f = followers[i]
      if (!f) return null
      return {
        index: i,
        title: `@${f.username}`,
        subtitle: [f.fullName && f.fullName !== f.username ? f.fullName : null, f.age !== undefined ? `${f.age} ${plural(f.age, ['год', 'года', 'лет'])}` : null, f.city].filter(Boolean).join(' · '),
      }
    },
    [followers],
  )
  return (
    <div className="relative h-full w-full overflow-hidden">
      <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center text-sm text-muted">Загружаем 3D…</div>}>
        <Galaxy className="absolute inset-0" points={followers} mask={result?.mask ?? null} selected={selected} onSelect={select} describe={describe} showGuides={!compact} />
      </Suspense>

      <div className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-4">
        {result && (
          <div className="glass rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-muted">{loading.done ? 'Подходят под фильтры' : 'Загружаем подписчиков…'}</div>
            <div className="text-xl font-extrabold tabular-nums sm:text-2xl">
              {formatNumber(result.count)}
              <span className="text-sm font-semibold text-faint"> / {formatNumber(loading.done ? followers.length : loading.total)}</span>
            </div>
          </div>
        )}
      </div>

      {!compact && (
        <div className="pointer-events-none absolute bottom-4 left-4 hidden max-w-xs sm:block">
          <div className="glass rounded-2xl px-3.5 py-3 text-xs text-muted">
            <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1">
              {(['female', 'male', 'unknown'] as const).map((g) => (
                <span key={g} className="inline-flex items-center gap-1.5 text-ink">
                  <span className="h-2 w-2 rounded-full" style={{ background: GENDER_META[g].color }} />
                  {GENDER_META[g].plural}
                </span>
              ))}
            </div>
            Каждая звезда — подписчик. Рукав — пол, расстояние от центра — возраст (кольца: 20…60 лет), внешнее гало — возраст неизвестен. Тусклые — не подходят под фильтр.
          </div>
        </div>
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
  const { filters, setFilters, resetFilters, followers, loading } = useAudience()
  const chips = useChips(filters, setFilters)
  const count = activeFilterCount(filters)
  return (
    <div className="shrink-0 space-y-3 px-3 pt-3 pb-2 sm:px-4">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
          <input
            value={filters.query}
            onChange={(e) => setFilters({ query: e.target.value })}
            placeholder="Имя, ник, слово из био…"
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
              {c.label}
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
              {SORTS.map(([k, l]) => (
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
          Найдено <span className="font-semibold text-ink tabular-nums">{formatNumber(result.count)}</span> из {formatNumber(loading.done ? followers.length : loading.total)}
          {!loading.done && ' · ещё загружаются'}
          <span className="hidden sm:inline"> · {result.tookMs.toFixed(0)} мс</span>
        </div>
      )}
    </div>
  )
}

function MobileFilters({ open, onClose, result, hasFollowDates }: { open: boolean; onClose: () => void; result: FilterResult | null; hasFollowDates: boolean }) {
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
              <FiltersPanel filters={filters} setFilters={setFilters} reset={resetFilters} result={result} hasFollowDates={hasFollowDates} />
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

export function AudienceScreen() {
  const { account, followers, loading, filters, setFilters, resetFilters, selected, select, starred, toggleStar, filtersOpen, setFiltersOpen } = useAudience()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const deferred = useDeferredValue(filters)
  const result = useMemo(() => (followers.length ? applyFilters(followers, deferred) : null), [followers, deferred])
  const [tab, setTab] = useState<'list' | 'stats' | 'starred'>('list')
  const [galaxyVisible, setGalaxyVisible] = useState(true)

  // У источника может не быть дат подписки (VK их не отдаёт) — тогда фильтр по дате не показываем.
  const hasFollowDates = useMemo(() => followers.some((f) => f.followedAt !== undefined), [followers])

  const starredIndices = useMemo(() => {
    if (!starred.size) return []
    const out: number[] = []
    for (let i = 0; i < followers.length; i++) if (starred.has(followers[i].username)) out.push(i)
    return out
  }, [followers, starred])

  useEffect(() => {
    if (isDesktop) setFiltersOpen(false)
  }, [isDesktop, setFiltersOpen])

  const doExport = () => {
    if (!result || !account) return
    const indices = tab === 'starred' ? starredIndices : result.indices
    exportCsv(followers, indices, `${account.username}_${tab === 'starred' ? 'starred' : 'filtered'}_${indices.length}.csv`)
  }

  const empty = (
    <div className="max-w-xs text-center">
      <Sparkles className="mx-auto mb-3 h-8 w-8 text-faint" />
      <div className="font-semibold text-ink">Никого не нашли</div>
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
      <p className="mt-1 text-sm text-muted">Нажмите ☆ рядом с человеком, чтобы собрать короткий список кандидатов. Он сохранится в этом браузере.</p>
    </div>
  )

  const listBody = (
    <>
      {!result && <ListSkeleton />}
      {result && tab === 'list' && (
        <FollowerList followers={followers} indices={result.indices} selected={selected} starred={starred} onSelect={select} onStar={toggleStar} empty={empty} />
      )}
      {result && tab === 'starred' && (
        <FollowerList followers={followers} indices={starredIndices} selected={selected} starred={starred} onSelect={select} onStar={toggleStar} empty={emptyStarred} />
      )}
      {result && tab === 'stats' && (
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-24 sm:px-4 lg:pb-4">
          <StatsPanel result={result} total={followers.length} />
        </div>
      )}
    </>
  )

  const header = (
    <ResultsHeader result={result} isDesktop={isDesktop} onOpenFilters={() => setFiltersOpen(true)} tab={tab} setTab={setTab} starredCount={starred.size} />
  )

  const sheetFollower = selected !== null ? (followers[selected] ?? null) : null

  return (
    <div className="flex h-dvh flex-col">
      <TopBar onExport={doExport} canExport={!!result?.count} />
      {loading.error && <div className="bg-red-500/20 px-4 py-2 text-sm text-red-200">Ошибка загрузки: {loading.error}</div>}

      {isDesktop ? (
        <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)_420px] xl:grid-cols-[360px_minmax(0,1fr)_460px]">
          <aside className="scroll-thin min-h-0 overflow-y-auto border-r border-line">
            <FiltersPanel filters={filters} setFilters={setFilters} reset={resetFilters} result={result} hasFollowDates={hasFollowDates} />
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
            <div className="relative h-[34dvh] shrink-0">
              <GalaxyView result={result} compact />
              <button
                onClick={() => setGalaxyVisible(false)}
                className="absolute top-3 right-3 flex h-8 items-center gap-1.5 rounded-full bg-black/50 px-3 text-xs font-semibold text-muted backdrop-blur"
              >
                <EyeOff className="h-3.5 w-3.5" /> Скрыть 3D
              </button>
            </div>
          ) : (
            <button
              onClick={() => setGalaxyVisible(true)}
              className="flex h-10 shrink-0 items-center justify-center gap-1.5 border-b border-line text-xs font-semibold text-muted"
            >
              <Eye className="h-3.5 w-3.5" /> Показать 3D-карту аудитории
            </button>
          )}
          <div className={`relative z-10 flex min-h-0 flex-1 flex-col bg-bg/95 backdrop-blur-xl ${galaxyVisible ? '-mt-3 rounded-t-3xl border-t border-line' : ''}`}>
            {header}
            {listBody}
          </div>
          <MobileFilters open={filtersOpen} onClose={() => setFiltersOpen(false)} result={result} hasFollowDates={hasFollowDates} />
        </div>
      )}

      <FollowerSheet
        follower={sheetFollower}
        account={account}
        starred={sheetFollower ? starred.has(sheetFollower.username) : false}
        onClose={() => select(null)}
        onStar={() => sheetFollower && toggleStar(sheetFollower.username)}
      />
      <span className="sr-only" aria-live="polite">
        {result ? `Найдено ${result.count}` : ''}
        {sheetFollower ? `. Открыт профиль ${displayName(sheetFollower)}` : ''}
      </span>
    </div>
  )
}
