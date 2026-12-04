import { useEffect, useState } from 'react'
import { ArrowLeft, Database, Download, RefreshCw, Sparkles, Square, Star } from 'lucide-react'
import { useAudience } from '../store/useAudience'
import { timeAgo } from '../lib/filterUtils'
import { AGE_MAX, AGE_MIN, DEFAULT_FILTERS, type Filters, type Follower } from '../types'
import { formatCompact, formatNumber, plural } from '../lib/text'
import { FiltersPanel } from './FiltersPanel'
import { FollowerList, ListSkeleton } from './FollowerList'
import { FollowerSheet } from './FollowerSheet'
import { StatsPanel } from './stats/StatsPanel'
import { useMediaQuery } from '../lib/useMediaQuery'
import { call } from '../engine/client'
import { BubblesView, download, ResultsHeader } from './audience/parts'
import { MobileDashboard, type MobileTab } from './mobile/MobileDashboard'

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
            style={{
              background: `conic-gradient(from 200deg, hsl(${account.hue} 80% 60%), hsl(${(account.hue + 60) % 360} 75% 55%), hsl(${account.hue} 80% 60%))`,
            }}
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
            {account.platform === 'vk' ? `vk.com/${account.username}` : account.fullName} · {formatCompact(account.followersCount)} {plural(account.followersCount, ['подписчик', 'подписчика', 'подписчиков'])}
          </div>
        </div>
        <button onClick={onExport} disabled={!canExport} className="flex h-10 items-center gap-2 rounded-full border border-line px-3 text-sm font-semibold text-ink hover:bg-white/10 disabled:opacity-40" title="Скачать найденных в CSV">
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
                {account.sourceId?.startsWith('group:') ? '· бережный темп, чтобы VK не ограничил доступ · ' : '· '}
                фильтры уже работают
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
          <div className="progress-fill h-full transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </header>
  )
}

export function AudienceScreen() {
  const { account, loading, filters, setFilters, resetFilters, result, selected, select, starred, starredIndices, toggleStar, setFiltersOpen } = useAudience()
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const [tab, setTab] = useState<'list' | 'stats' | 'starred'>('list')
  const [mtab, setMtab] = useState<MobileTab>('overview')

  useEffect(() => {
    if (isDesktop) setFiltersOpen(false)
  }, [isDesktop, setFiltersOpen])

  // «Похожие»: тот же пол, возраст ±3 года и тот же город — остальные фильтры сбрасываются.
  const similar = (f: Follower) => {
    const patch: Partial<Filters> = { ...DEFAULT_FILTERS, sort: filters.sort }
    if (f.gender !== 'unknown') patch.genders = [f.gender]
    if (f.age !== undefined)
      Object.assign(patch, {
        ageMin: Math.max(AGE_MIN, f.age - 3),
        ageMax: Math.min(AGE_MAX, f.age + 3),
        includeUnknownAge: false,
      })
    if (f.city) patch.cities = [f.city]
    setFilters(patch)
    select(null)
    setTab('list')
    setMtab('people')
  }

  const doExport = async (onlyStarred: boolean) => {
    if (!result || !account) return
    const indices = onlyStarred ? starredIndices : result.indices
    const csv = await call('csv', { indices: Array.from(indices) })
    download(csv, `${account.username}_${onlyStarred ? 'starred' : 'filtered'}_${indices.length}.csv`)
  }

  const sheet = <FollowerSheet index={selected} account={account} starred={starred} onClose={() => select(null)} onStar={toggleStar} onSimilar={similar} />

  if (!isDesktop)
    return (
      <div className="flex h-dvh flex-col">
        <MobileDashboard tab={mtab} setTab={setMtab} onExport={() => void doExport(mtab === 'starred')} />
        {sheet}
      </div>
    )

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
      <p className="mt-1 text-sm text-muted">Нажмите ☆ рядом с человеком, чтобы собрать короткий список кандидатов. Отмеченные горят золотом на карте.</p>
    </div>
  )

  return (
    <div className="flex h-dvh flex-col">
      <TopBar onExport={() => void doExport(tab === 'starred')} canExport={!!result?.count} />
      {loading.error && <div className="bg-red-500/20 px-4 py-2 text-sm text-red-200">Ошибка загрузки: {loading.error}. Уже загруженные данные можно фильтровать.</div>}
      <div className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)_420px] xl:grid-cols-[360px_minmax(0,1fr)_460px]">
        <aside className="scroll-thin min-h-0 overflow-y-auto border-r border-line">
          <FiltersPanel filters={filters} setFilters={setFilters} reset={resetFilters} result={result} />
        </aside>
        <main className="relative min-h-0">
          <BubblesView result={result} />
        </main>
        <section className="flex min-h-0 flex-col border-l border-line bg-bg/60">
          <ResultsHeader result={result} isDesktop onOpenFilters={() => setFiltersOpen(true)} tab={tab} setTab={setTab} starredCount={starred.size} />
          {!result && <ListSkeleton />}
          {result && tab === 'list' && <FollowerList indices={result.indices} selected={selected} starred={starred} onSelect={select} onStar={toggleStar} empty={empty} />}
          {result && tab === 'starred' && <FollowerList indices={starredIndices} selected={selected} starred={starred} onSelect={select} onStar={toggleStar} empty={emptyStarred} />}
          {result && tab === 'stats' && (
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              <StatsPanel result={result} total={result.total} />
            </div>
          )}
        </section>
      </div>
      {sheet}
    </div>
  )
}
