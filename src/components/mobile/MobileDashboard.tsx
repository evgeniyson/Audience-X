import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { ArrowLeft, ArrowUpRight, CircleCheck, Database, Download, Layers, MapPin, Maximize2, RefreshCw, Search, SlidersHorizontal, Sparkles, Square, Star, TriangleAlert, Users, X } from 'lucide-react'
import { useAudience } from '../../store/useAudience'
import type { FilterResult } from '../../engine/store'
import { useRow } from '../../engine/rows'
import { AGE_MAX, AGE_MIN, type DotColor, type SortKey } from '../../types'
import { GENDERS, GENDER_META } from '../../lib/meta'
import { activeFilterCount, DEVICE_LABEL, displayName, timeAgo } from '../../lib/filterUtils'
import { formatNumber, plural } from '../../lib/text'
import { NAME_BY_ID } from '../../data/names'
import { Avatar } from '../ui/Avatar'
import { FollowerList, ListSkeleton } from '../FollowerList'
import { Bubbles, BubblesView, GROUPINGS, MobileFilters, RoundButton, SelectChip, sortOptions, useBubbleOptions, useChips } from '../audience/parts'
import { matches, SCENARIOS, scenarioPatch } from '../PresetsBar'
import { AgeCurve, Count, HatchColumns, Pct, short } from './charts'

export type MobileTab = 'overview' | 'map' | 'people' | 'starred'

const ONLINE_MS = 15 * 60_000
const GENDER_SHORT = {
  female: 'жен.',
  male: 'муж.',
  unknown: 'не опр.',
} as const

// ───────────────────────── шапка и нижняя панель ─────────────────────────

function Header({ tab, setTab, onExport }: { tab: MobileTab; setTab: (t: MobileTab) => void; onExport: () => void }) {
  const { back, starred, loading, result } = useAudience()
  const tabs: Array<[MobileTab, React.ReactNode, string]> = [
    ['overview', 'Обзор', 'Обзор'],
    ['map', 'Карта', 'Карта'],
    ['people', 'Люди', 'Люди'],
    [
      'starred',
      <span key="s" className="flex items-center gap-1">
        <Star className="h-3.5 w-3.5" fill={starred.size ? 'currentColor' : 'none'} />
        {starred.size}
      </span>,
      `Отмеченные: ${starred.size}`,
    ],
  ]
  const progress = loading.total ? Math.min(1, loading.loaded / loading.total) : 0
  return (
    <header className="relative z-20 shrink-0 bg-bg/85 px-3 pt-[max(env(safe-area-inset-top),10px)] pb-2.5 backdrop-blur-xl">
      <div className="flex items-center gap-2">
        <button onClick={back} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.03] text-ink" aria-label="Назад к поиску">
          <ArrowLeft className="h-[18px] w-[18px]" />
        </button>
        <nav className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto" role="tablist" aria-label="Разделы">
          {tabs.map(([k, label, aria]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              aria-label={aria}
              onClick={() => setTab(k)}
              className={`h-10 shrink-0 rounded-full px-3.5 text-[14px] transition-colors ${tab === k ? 'bg-white/[0.11] font-medium text-ink' : 'text-muted active:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </nav>
        <button onClick={onExport} disabled={!result?.count} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-white/[0.03] text-ink disabled:opacity-35" aria-label="Скачать найденных в CSV">
          <Download className="h-[18px] w-[18px]" />
        </button>
      </div>
      {!loading.done && (
        <div className="absolute right-0 bottom-0 left-0 h-[2px] bg-white/5">
          <div className="progress-fill h-full transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </header>
  )
}

function Dock({ tab, setTab, onFilters }: { tab: MobileTab; setTab: (t: MobileTab) => void; onFilters: () => void }) {
  const { filters, result } = useAudience()
  const count = activeFilterCount(filters)
  const list = tab === 'people' || tab === 'starred'
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-bg via-bg/75 to-transparent px-3 pt-8 pb-[max(env(safe-area-inset-bottom),12px)]">
      <div className={`mx-auto flex max-w-lg gap-2 ${list ? 'justify-end' : ''}`}>
        <button onClick={onFilters} aria-label={count ? `Фильтры, активно: ${count}` : 'Фильтры'} className="glass pointer-events-auto flex h-[52px] items-center gap-2 rounded-full px-5 text-[15px] font-medium text-ink shadow-2xl">
          <SlidersHorizontal className="h-[18px] w-[18px]" />
          Фильтры
          {count > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-bg">{count}</span>}
        </button>
        {!list && (
          <button onClick={() => setTab('people')} className="btn-primary pointer-events-auto flex h-[52px] flex-1 items-center justify-center gap-2 rounded-full text-[15px] font-semibold">
            <Users className="h-[18px] w-[18px]" />
            {result ? `Показать ${formatNumber(result.count)}` : 'Список'}
          </button>
        )}
      </div>
    </div>
  )
}

// ───────────────────────── общие элементы ─────────────────────────

function SearchField() {
  const { filters, setFilters } = useAudience()
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 text-faint" />
      <input
        value={filters.query}
        onChange={(e) => setFilters({ query: e.target.value })}
        placeholder="Имя, ник, город, работа…"
        enterKeyHint="search"
        className="h-12 w-full rounded-full border border-line bg-card pr-11 pl-11 text-base text-ink outline-none placeholder:text-faint focus:border-white/30"
        aria-label="Поиск по подписчикам"
      />
      {filters.query && (
        <button onClick={() => setFilters({ query: '' })} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-2 text-faint" aria-label="Очистить поиск">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

function ActiveChips() {
  const { filters, setFilters, resetFilters } = useAudience()
  const chips = useChips(filters, setFilters)
  if (!chips.length) return null
  return (
    <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3">
      {chips.map((c) => (
        <button key={c.key} onClick={c.clear} className="pill inline-flex h-9 shrink-0 items-center gap-1.5 pr-2.5 pl-3 text-[13px] text-ink" style={c.color ? { borderColor: `${c.color}99` } : undefined}>
          {c.color && <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.color }} />}
          <span className="max-w-[180px] truncate">{c.label}</span>
          <X className="h-3.5 w-3.5 text-muted" />
        </button>
      ))}
      {chips.length > 1 && (
        <button onClick={resetFilters} className="h-9 shrink-0 px-2 text-[13px] font-medium text-muted underline-offset-4 active:text-ink">
          Сбросить всё
        </button>
      )}
    </div>
  )
}

function CardTitle({ title, hint, onOpen, openLabel }: { title: string; hint?: string; onOpen?: () => void; openLabel?: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-[15px] text-ink">{title}</h3>
        {hint && <div className="mt-0.5 text-[11px] text-faint">{hint}</div>}
      </div>
      {onOpen && (
        <button onClick={onOpen} className="-mt-1 -mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted active:bg-white/10" aria-label={openLabel ?? title}>
          <ArrowUpRight className="h-[18px] w-[18px]" />
        </button>
      )}
    </div>
  )
}

// ───────────────────────── обзор ─────────────────────────

function TitleBlock() {
  const { account, loading, openAccount } = useAudience()
  if (!account) return null
  const isVk = account.platform === 'vk'
  const limited = account.followersCount > loading.limit && loading.limit > 0
  return (
    <div className="px-1 pt-1">
      <div className="flex items-center gap-2 text-[12px] text-muted">
        {account.photoUrl ? (
          <img src={account.photoUrl} alt="" referrerPolicy="no-referrer" className="h-6 w-6 rounded-full object-cover" />
        ) : (
          <span
            className="h-6 w-6 rounded-full"
            style={{
              background: `conic-gradient(from 200deg, hsl(${account.hue} 70% 60%), hsl(${(account.hue + 60) % 360} 65% 55%), hsl(${account.hue} 70% 60%))`,
            }}
            aria-hidden
          />
        )}
        <span className="truncate">{isVk ? `vk.com/${account.username}` : account.fullName}</span>
        {account.isDemo && <span className="shrink-0 rounded-full border border-unknown/50 px-2 py-px text-[10px] font-semibold tracking-wide text-amber-200 uppercase">Демо</span>}
        {isVk && <span className="shrink-0 rounded-full bg-[#0077ff] px-2 py-px text-[10px] font-bold text-white">VK</span>}
      </div>
      <h1 className="mt-2 line-clamp-2 font-display text-[38px] leading-[1.02] font-light tracking-tight text-ink">{isVk ? account.fullName : `@${account.username}`}</h1>
      <div className="mt-3 flex flex-wrap gap-2">
        <span className="pill inline-flex h-9 items-center gap-1.5 px-3 text-[13px] text-ink">
          <Users className="h-3.5 w-3.5 text-muted" />
          {formatNumber(account.followersCount)} {plural(account.followersCount, ['подписчик', 'подписчика', 'подписчиков'])}
        </span>
        {loading.done && loading.fromCache && (
          <span className="pill inline-flex h-9 items-center gap-1.5 px-3 text-[13px] text-muted">
            <Database className="h-3.5 w-3.5" /> из кеша
            {loading.cachedAt ? ` · ${timeAgo(loading.cachedAt)}` : ''}
          </span>
        )}
        {loading.done && isVk && (
          <button onClick={() => openAccount(account, { refresh: true })} className="pill inline-flex h-9 items-center gap-1.5 px-3 text-[13px] text-ink active:bg-white/10">
            <RefreshCw className="h-3.5 w-3.5 text-muted" /> Обновить
          </button>
        )}
      </div>
      {loading.done && (loading.stopped || limited) && (
        <div className="mt-2 text-[12px] text-faint">{loading.stopped ? `Загрузка остановлена на ${formatNumber(loading.loaded)}` : `Загружены первые ${formatNumber(loading.loaded)} — лимит для этого устройства`}</div>
      )}
    </div>
  )
}

function LoadingCard() {
  const { loading, account, stopLoading } = useAudience()
  if (loading.done) return null
  const progress = loading.total ? Math.min(1, loading.loaded / loading.total) : 0
  return (
    <section className="card p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-muted">Загружаем подписчиков</span>
        <button onClick={stopLoading} className="pill flex h-8 items-center gap-1.5 px-3 text-[12px] font-medium text-ink active:bg-white/10">
          <Square className="h-3 w-3" fill="currentColor" /> Стоп
        </button>
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <Count n={loading.loaded} className="text-[34px] leading-none text-ink" />
        <span className="text-[13px] text-faint">из {formatNumber(loading.total)}</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        <div className="progress-fill h-full rounded-full transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-faint">
        {account?.sourceId?.startsWith('group:') ? 'Бережный темп, чтобы VK не ограничил доступ. ' : ''}
        Фильтры и графики работают уже сейчас.
      </p>
    </section>
  )
}

function GenderPills({ result }: { result: FilterResult }) {
  const { filters, setFilters } = useAudience()
  return (
    <div className="grid grid-cols-3 gap-2">
      {GENDERS.map((g, k) => {
        const on = filters.genders.includes(g)
        return (
          <button
            key={g}
            onClick={() =>
              setFilters({
                genders: on ? filters.genders.filter((x) => x !== g) : [...filters.genders, g],
              })
            }
            aria-pressed={on}
            aria-label={`${GENDER_META[g].plural}: ${formatNumber(result.facets.gender[k])}`}
            className="pill flex h-12 min-w-0 items-center justify-center gap-1.5 px-2"
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: GENDER_META[g].color }} aria-hidden />
            <span className="num text-[19px] leading-none text-ink">{short(result.facets.gender[k])}</span>
            <span className="truncate text-[12px] text-muted">{GENDER_SHORT[g]}</span>
          </button>
        )
      })}
    </div>
  )
}

function Kpi({ icon, label, value, active, onClick, hint }: { icon: React.ReactNode; label: string; value: number; active: boolean; onClick: () => void; hint: string }) {
  return (
    <button onClick={onClick} aria-pressed={active} title={hint} className={`card flex h-[118px] min-w-0 flex-col justify-between p-4 text-left transition-colors ${active ? 'border-white/25 bg-white/[0.06]' : ''}`}>
      {icon}
      <div className="flex items-end justify-between gap-2">
        <span className="text-[13px] leading-tight text-ink/85">{label}</span>
        <Count n={value} className="shrink-0 text-[34px] leading-none text-ink" />
      </div>
    </button>
  )
}

function KpiPair({ result }: { result: FilterResult }) {
  const { filters, setFilters } = useAudience()
  const av = result.availability
  const okIcon = <CircleCheck className="h-7 w-7" fill="var(--color-ok)" stroke="var(--color-bg)" strokeWidth={2.2} aria-hidden />
  const badIcon = <TriangleAlert className="h-7 w-7" fill="var(--color-bad)" stroke="var(--color-bg)" strokeWidth={2.2} aria-hidden />
  const onlineOn = filters.lastSeenWithinDays === 1
  const openOn = filters.privacy === 'public'
  const closedOn = filters.privacy === 'private'
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {av.lastSeen ? (
        <Kpi icon={okIcon} label="В сети за сутки" value={result.facets.lastSeen.d1} active={onlineOn} onClick={() => setFilters({ lastSeenWithinDays: onlineOn ? 0 : 1 })} hint="Нажмите — показать только их" />
      ) : (
        <Kpi icon={okIcon} label="Открытые профили" value={result.count - result.stats.privateCount} active={openOn} onClick={() => setFilters({ privacy: openOn ? 'all' : 'public' })} hint="Нажмите — показать только их" />
      )}
      <Kpi icon={badIcon} label="Закрытые профили" value={result.stats.privateCount} active={closedOn} onClick={() => setFilters({ privacy: closedOn ? 'all' : 'private' })} hint="Нажмите — показать только их" />
    </div>
  )
}

function MatchCard({ result, onOpen }: { result: FilterResult; onOpen: () => void }) {
  const { filters, setFilters, loading } = useAudience()
  const ageSet = filters.ageMin > AGE_MIN || filters.ageMax < AGE_MAX
  return (
    <section className="card p-4">
      <CardTitle title={loading.done ? 'Подходят под фильтры' : 'Подходят из загруженных'} onOpen={onOpen} openLabel="Открыть список" />
      <div className="mt-2">
        <Pct value={result.total ? result.count / result.total : 0} className="text-[66px] leading-[0.95] text-ink" />
      </div>
      <div className="mt-1 text-[12px] text-muted">
        {formatNumber(result.count)} из {formatNumber(result.total)} {plural(result.total, ['человека', 'человек', 'человек'])}
      </div>
      <div className="mt-5 mb-1 flex items-center justify-between gap-2 text-[11px] text-faint">
        <span>Возраст</span>
        {ageSet ? (
          <button
            onClick={() =>
              setFilters({
                ageMin: AGE_MIN,
                ageMax: AGE_MAX,
                includeUnknownAge: true,
              })
            }
            className="rounded-full border border-line px-2 py-0.5 text-ink active:bg-white/10"
          >
            {filters.ageMin}–{filters.ageMax}
            {filters.ageMax >= AGE_MAX ? '+' : ''} · сбросить
          </button>
        ) : (
          <span>проведите пальцем, чтобы выбрать</span>
        )}
      </div>
      <div className="mt-6">
        <AgeCurve result={result} ageMin={filters.ageMin} ageMax={filters.ageMax} onRange={(ageMin, ageMax) => setFilters({ ageMin, ageMax, includeUnknownAge: false })} />
      </div>
    </section>
  )
}

function MapPreview({ result, onOpen }: { result: FilterResult; onOpen: () => void }) {
  const { bubbles, filters, bubbleLevels, dotColor, setBubbleLevels, setDotColor } = useAudience()
  const { groupings, current, colors } = useBubbleOptions(result.availability)
  const viewKey = useMemo(() => {
    const { sort: _sort, ...rest } = filters
    return JSON.stringify(rest) + '|' + bubbleLevels.join()
  }, [filters, bubbleLevels])
  // Крупнейший сегмент на верхнем уровне, где пузырей больше одного.
  const top = useMemo(() => {
    if (!bubbles) return null
    const byDepth = new Map<number, typeof bubbles.nodes>()
    for (const nd of bubbles.nodes) if (nd.depth > 0) byDepth.set(nd.depth, [...(byDepth.get(nd.depth) ?? []), nd])
    for (const d of [...byDepth.keys()].sort((a, b) => a - b)) {
      const list = byDepth.get(d)!
      if (list.length > 1) return list.reduce((a, b) => (b.count > a.count ? b : a))
    }
    return null
  }, [bubbles])
  return (
    <section className="card relative h-[480px] overflow-hidden">
      <div className="map-grid absolute inset-0" />
      {bubbles && (
        <Suspense fallback={null}>
          {/* рельеф пологий и широкий — ставим его между заголовком и нижней карточкой, чтобы она не закрывала горы */}
          <Bubbles className="absolute inset-x-0 top-[100px] bottom-[124px]" data={bubbles} interactive={false} compact viewKey={viewKey} />
        </Suspense>
      )}
      <button className="absolute inset-0" onClick={onOpen} aria-label="Открыть карту аудитории на весь экран" />
      <div className="pointer-events-none absolute top-4 right-4 left-4 flex flex-col items-start gap-2.5">
        <h2 className="font-display text-[28px] leading-none font-light tracking-tight text-ink">Карта аудитории</h2>
        <div className="no-scrollbar pointer-events-auto flex max-w-full gap-2 overflow-x-auto">
          <div className="shrink-0">
            <SelectChip
              label="Группировка пузырей"
              value={current.id}
              options={groupings.map((g) => [g.id, g.label] as [string, string])}
              onChange={(id) => {
                const g = GROUPINGS.find((x) => x.id === id)
                if (g) setBubbleLevels(g.levels)
              }}
              icon={<Layers className="h-3.5 w-3.5 shrink-0 text-muted" />}
            />
          </div>
          <div className="shrink-0">
            <SelectChip label="Цвет точек" value={dotColor} options={colors.map(([k, l]) => [k, `Точки: ${l.toLowerCase()}`] as [DotColor, string])} onChange={setDotColor} />
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute right-4 bottom-4 left-4 flex items-end justify-between gap-3">
        <RoundButton onClick={onOpen} label="Развернуть карту">
          <Maximize2 className="h-4 w-4" />
        </RoundButton>
        {top && (
          <div className="glass min-w-0 max-w-[60%] rounded-[22px] px-3.5 py-3">
            <div className="flex items-center justify-between gap-3 text-[12px] text-ink">
              <span>{top.depth > 1 ? 'Крупнейший сегмент' : 'Крупнейшая группа'}</span>
              <ArrowUpRight className="h-3.5 w-3.5 text-muted" />
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: top.color }} />
              <span className="truncate">{top.label}</span>
            </div>
            <Pct value={top.share} className="mt-1.5 block text-[36px] leading-none text-ink" />
          </div>
        )}
      </div>
    </section>
  )
}

function Scenarios({ result }: { result: FilterResult }) {
  const { filters, setFilters } = useAudience()
  const av = result.availability
  const list = SCENARIOS.filter((s) => !s.needs || av[s.needs])
  return (
    <section>
      <h3 className="mb-2.5 px-1 font-display text-[22px] font-light text-ink">Быстрые подборки</h3>
      <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3">
        {list.map((s) => (
          <button key={s.id} onClick={() => setFilters(scenarioPatch(filters, s))} aria-pressed={matches(filters, s.patch)} className="pill h-10 shrink-0 px-3.5 text-[13px] text-muted">
            {s.label}
          </button>
        ))}
      </div>
    </section>
  )
}

function AgeTrack({ age }: { age: number }) {
  const p = ((Math.min(age, AGE_MAX) - AGE_MIN) / (AGE_MAX - AGE_MIN)) * 100
  return (
    <div className="mt-2.5 flex items-center gap-1.5 text-[9px] text-faint tabular-nums" aria-hidden>
      <span>{AGE_MIN}</span>
      <div className="relative h-3 flex-1">
        <div className="ticks absolute inset-0 text-white/[0.12]" />
        <div className="ticks absolute inset-y-0 left-0 text-white/40" style={{ width: `${p}%` }} />
        <span className="absolute top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink shadow-[0_0_8px_rgba(255,255,255,0.6)]" style={{ left: `${p}%` }} />
      </div>
      <span>{AGE_MAX}+</span>
    </div>
  )
}

function PersonCard({ index, hi }: { index: number; hi: boolean }) {
  const f = useRow(index)
  const select = useAudience((s) => s.select)
  if (!f) return <div className="card shimmer h-[226px]" />
  const g = GENDER_META[f.gender]
  const online = f.lastSeen !== undefined && Date.now() - f.lastSeen < ONLINE_MS
  const sub = online ? 'в сети сейчас' : f.lastSeen !== undefined ? `был(а) ${timeAgo(f.lastSeen)}` : f.fullName ? `@${f.username}` : ''
  return (
    <button onClick={() => select(index)} className={`${hi ? 'card-hi' : 'card'} flex h-[226px] min-w-0 flex-col p-3.5 text-left`} aria-label={`Профиль: ${displayName(f)}`}>
      <div className="flex w-full items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-display text-[17px] leading-tight text-ink">{displayName(f)}</div>
          <div className="mt-0.5 truncate text-[11px] text-muted">{sub}</div>
        </div>
        <ArrowUpRight className="h-4 w-4 shrink-0 text-muted" />
      </div>
      <div className="my-auto flex w-full justify-center py-2">
        <Avatar name={displayName(f)} seed={f.username} hasAvatar={f.hasAvatar} src={f.photoUrl} size={66} ring={g.color} />
      </div>
      <div className="flex w-full min-w-0 items-center gap-1.5 text-[11px]">
        {online ? (
          <span className="shrink-0 rounded-full border border-ok/60 px-2 py-0.5 text-ok">в сети</span>
        ) : f.age !== undefined ? (
          <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-ink/90">
            {f.age} {plural(f.age, ['год', 'года', 'лет'])}
          </span>
        ) : (
          <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-faint">возраст ?</span>
        )}
        {f.city ? (
          <span className="flex min-w-0 items-center gap-0.5 text-muted">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{f.city}</span>
          </span>
        ) : (
          f.device && <span className="truncate text-muted">{DEVICE_LABEL[f.device]}</span>
        )}
      </div>
      {f.age !== undefined ? <AgeTrack age={f.age} /> : <div className="mt-2.5 h-3" />}
    </button>
  )
}

function PeoplePreview({ result, onOpen }: { result: FilterResult; onOpen: () => void }) {
  const { resetFilters, loading } = useAudience()
  const first = Array.from(result.indices.slice(0, 6))
  return (
    <section>
      <div className="mb-2.5 flex items-center justify-between gap-3 px-1">
        <h3 className="font-display text-[22px] font-light text-ink">Люди</h3>
        {result.count > 0 && (
          <button onClick={onOpen} className="pill flex h-9 items-center gap-1 px-3 text-[13px] text-ink active:bg-white/10">
            Все {formatNumber(result.count)} <ArrowUpRight className="h-3.5 w-3.5 text-muted" />
          </button>
        )}
      </div>
      {first.length ? (
        <div className="grid grid-cols-2 gap-2.5">
          {first.map((idx, k) => (
            <PersonCard key={idx} index={idx} hi={k === 0} />
          ))}
        </div>
      ) : (
        <div className="card flex flex-col items-center p-6 text-center">
          <Sparkles className="mb-2 h-7 w-7 text-faint" />
          <div className="text-[15px] text-ink">{loading.done ? 'Никого не нашли' : 'Пока никого — данные ещё загружаются'}</div>
          <p className="mt-1 text-[13px] text-muted">Ослабьте фильтры: расширьте возраст или уберите условие.</p>
          <button onClick={resetFilters} className="pill mt-4 h-10 px-4 text-[13px] text-ink">
            Сбросить фильтры
          </button>
        </div>
      )}
    </section>
  )
}

function CitiesCard({ result }: { result: FilterResult }) {
  const { filters, setFilters } = useAudience()
  const rows = result.facets.cities.slice(0, 6)
  if (!result.availability.city || !rows.length) return null
  const max = rows[0][1]
  const base = filters.cities.length ? 0 : result.count
  const toggle = (c: string) =>
    setFilters({
      cities: filters.cities.includes(c) ? filters.cities.filter((x) => x !== c) : [...filters.cities, c],
    })
  return (
    <section className="card p-4">
      <CardTitle title="Города" hint="нажмите на город, чтобы выбрать" />
      {base > 0 && (
        <div className="mt-2 flex items-end gap-3">
          <Pct value={rows[0][1] / base} className="text-[54px] leading-[0.95] text-ink" />
          <span className="pb-1.5 text-[12px] leading-snug text-muted">
            живут в городе
            <br />
            {rows[0][0]}
          </span>
        </div>
      )}
      <div className="mt-4 space-y-0.5">
        {rows.map(([city, n], k) => {
          const on = filters.cities.includes(city)
          return (
            <button key={city} onClick={() => toggle(city)} aria-pressed={on} className={`flex w-full items-center gap-2.5 rounded-2xl px-2 py-2 text-left transition-colors ${on ? 'bg-white/[0.07]' : 'active:bg-white/5'}`}>
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full border border-white/12 text-[11px] text-muted tabular-nums">{k + 1}</span>
              <span className="w-[96px] shrink-0 truncate text-[13px] text-ink">{city}</span>
              <span className="relative h-3 flex-1">
                <span className="ticks absolute inset-0 text-white/[0.07]" />
                <span
                  className="ticks absolute inset-y-0 left-0"
                  style={{
                    width: `${(n / max) * 100}%`,
                    color: on ? 'var(--color-hot)' : 'rgba(255,255,255,0.62)',
                  }}
                />
              </span>
              <span className="w-12 shrink-0 text-right text-[12px] text-muted tabular-nums">{short(n)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function ActivityCard({ result }: { result: FilterResult }) {
  const { filters, setFilters } = useAudience()
  if (!result.availability.lastSeen) return null
  const f = result.facets.lastSeen
  const off = !filters.lastSeenWithinDays
  const pick = (days: number) => () =>
    setFilters({
      lastSeenWithinDays: filters.lastSeenWithinDays === days ? 0 : days,
    })
  const cols = [
    {
      label: 'Сутки',
      value: f.d1,
      active: filters.lastSeenWithinDays === 1,
      onClick: pick(1),
    },
    {
      label: 'Неделя',
      value: f.d7 - f.d1,
      active: filters.lastSeenWithinDays === 7,
      onClick: pick(7),
    },
    {
      label: 'Месяц',
      value: f.d30 - f.d7,
      active: filters.lastSeenWithinDays === 30,
      onClick: pick(30),
    },
    {
      label: 'Год',
      value: f.d365 - f.d30,
      active: filters.lastSeenWithinDays === 365,
      onClick: pick(365),
    },
    ...(off ? [{ label: 'Давно', value: Math.max(0, result.count - f.d365) }] : []),
  ]
  const base = off ? result.count : 0
  return (
    <section className="card p-4">
      <CardTitle title="Активность" hint="когда последний раз заходили на свою страницу" />
      <div className="mt-2 flex items-end gap-3">
        <Count n={f.d7} className="text-[54px] leading-[0.95] text-ink" />
        <span className="pb-1.5 text-[12px] leading-snug text-muted">
          заходили
          <br />
          за неделю
        </span>
      </div>
      <div className="mt-4">
        <HatchColumns columns={cols} base={base} highlight={0} />
      </div>
    </section>
  )
}

function NamesCard({ result }: { result: FilterResult }) {
  const { filters, setFilters } = useAudience()
  const names = result.facets.names.slice(0, 12)
  if (!names.length) return null
  return (
    <section className="card p-4">
      <CardTitle title="Частые имена" hint="нажмите — найти всех с этим именем" />
      <div className="mt-3 flex flex-wrap gap-1.5">
        {names.map(([id, c]) => {
          const nm = NAME_BY_ID.get(id)
          if (!nm) return null
          const on = filters.nameIds.includes(id)
          return (
            <button
              key={id}
              onClick={() =>
                setFilters({
                  nameIds: on ? filters.nameIds.filter((x) => x !== id) : [...filters.nameIds, id],
                })
              }
              aria-pressed={on}
              className="pill inline-flex h-9 items-center gap-1.5 px-3 text-[13px] text-ink"
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: GENDER_META[nm.gender].color }} aria-hidden />
              {nm.canonical}
              <span className="text-faint tabular-nums">{short(c)}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function OverviewSkeleton() {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="shimmer h-12 rounded-full" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="shimmer h-[118px] rounded-[26px]" />
        <div className="shimmer h-[118px] rounded-[26px]" />
      </div>
      <div className="shimmer h-[330px] rounded-[26px]" />
    </div>
  )
}

const scrollMemo = { overview: 0 }

function Overview({ setTab }: { setTab: (t: MobileTab) => void }) {
  const result = useAudience((s) => s.result)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (el) el.scrollTop = scrollMemo.overview
    return () => {
      if (el) scrollMemo.overview = el.scrollTop
    }
  }, [])
  const toPeople = () => setTab('people')
  return (
    <div ref={ref} className="scroll-thin h-full overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-lg space-y-3 px-3 pt-1 pb-32">
        <TitleBlock />
        <LoadingCard />
        <SearchField />
        <ActiveChips />
        {!result ? (
          <OverviewSkeleton />
        ) : (
          <>
            <GenderPills result={result} />
            <KpiPair result={result} />
            <MatchCard result={result} onOpen={toPeople} />
            <MapPreview result={result} onOpen={() => setTab('map')} />
            <PeoplePreview result={result} onOpen={toPeople} />
            <Scenarios result={result} />
            <ActivityCard result={result} />
            <CitiesCard result={result} />
            <NamesCard result={result} />
          </>
        )}
      </div>
    </div>
  )
}

// ───────────────────────── список и отмеченные ─────────────────────────

function People({ starredMode }: { starredMode: boolean }) {
  const { result, selected, select, starred, starredIndices, toggleStar, filters, setFilters, loading, resetFilters } = useAudience()
  const sorts = sortOptions(result?.availability)
  const empty = (
    <div className="max-w-xs text-center">
      <Sparkles className="mx-auto mb-3 h-8 w-8 text-faint" />
      <div className="text-ink">{loading.done ? 'Никого не нашли' : 'Пока никого — данные ещё загружаются'}</div>
      <p className="mt-1 text-sm text-muted">Попробуйте ослабить фильтры: расширить возраст или включить людей без указанного возраста.</p>
      <button onClick={resetFilters} className="pill mt-4 h-10 px-4 text-sm text-ink">
        Сбросить фильтры
      </button>
    </div>
  )
  const emptyStarred = (
    <div className="max-w-xs text-center">
      <Star className="mx-auto mb-3 h-8 w-8 text-faint" />
      <div className="text-ink">Пока никого не отметили</div>
      <p className="mt-1 text-sm text-muted">Нажмите ☆ рядом с человеком, чтобы собрать короткий список. Отмеченные горят золотом на карте.</p>
    </div>
  )
  return (
    <div className="mx-auto flex h-full max-w-lg flex-col">
      <div className="shrink-0 space-y-2.5 px-3 pt-1 pb-2">
        {starredMode ? (
          <div className="px-1">
            <h2 className="font-display text-[30px] leading-none font-light text-ink">Отмеченные</h2>
            <div className="mt-1.5 text-[12px] text-muted">
              {formatNumber(starred.size)} {plural(starred.size, ['человек', 'человека', 'человек'])} · сохраняются на этом устройстве
            </div>
          </div>
        ) : (
          <>
            <SearchField />
            <ActiveChips />
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0 text-[12px] text-muted">
                {result ? (
                  <>
                    <span className="num text-[22px] text-ink">{formatNumber(result.count)}</span> из {formatNumber(result.total)}
                    {!loading.done && ' · загружаются'}
                  </>
                ) : (
                  'Считаем…'
                )}
              </div>
              <label className="pill relative flex h-9 shrink-0 items-center pr-8 pl-3 text-[13px] text-ink">
                <span className="sr-only">Сортировка</span>
                {sorts.find((s) => s[0] === filters.sort)?.[1] ?? 'Сортировка'}
                <select value={filters.sort} onChange={(e) => setFilters({ sort: e.target.value as SortKey })} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Сортировка">
                  {sorts.map(([k, l]) => (
                    <option key={k} value={k} className="bg-panel-solid">
                      {l}
                    </option>
                  ))}
                </select>
                <ArrowUpRight className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 rotate-90 text-faint" />
              </label>
            </div>
          </>
        )}
      </div>
      {!result ? (
        <ListSkeleton />
      ) : starredMode ? (
        <FollowerList indices={starredIndices} selected={selected} starred={starred} onSelect={select} onStar={toggleStar} empty={emptyStarred} />
      ) : (
        <FollowerList indices={result.indices} selected={selected} starred={starred} onSelect={select} onStar={toggleStar} empty={empty} />
      )}
    </div>
  )
}

// ───────────────────────── экран целиком ─────────────────────────

export function MobileDashboard({ tab, setTab, onExport }: { tab: MobileTab; setTab: (t: MobileTab) => void; onExport: () => void }) {
  const { result, filtersOpen, setFiltersOpen, loading } = useAudience()
  // Новый аккаунт — обзор с начала.
  const session = useAudience((s) => s.session)
  useEffect(() => {
    scrollMemo.overview = 0
  }, [session])
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Header tab={tab} setTab={setTab} onExport={onExport} />
      {loading.error && <div className="mx-3 mb-2 rounded-2xl border border-bad/40 bg-bad/10 px-4 py-2.5 text-[13px] text-red-100">Ошибка загрузки: {loading.error}. Уже загруженные данные можно фильтровать.</div>}
      <main className="relative min-h-0 flex-1">
        {tab === 'overview' && <Overview setTab={setTab} />}
        {tab === 'map' && (
          <div className="h-full px-3 pt-1 pb-[calc(max(env(safe-area-inset-bottom),12px)+76px)]">
            <div className="card relative h-full overflow-hidden">
              <BubblesView result={result} compact />
            </div>
          </div>
        )}
        {(tab === 'people' || tab === 'starred') && <People starredMode={tab === 'starred'} />}
      </main>
      <Dock tab={tab} setTab={setTab} onFilters={() => setFiltersOpen(true)} />
      <MobileFilters open={filtersOpen} onClose={() => setFiltersOpen(false)} result={result} />
    </div>
  )
}
