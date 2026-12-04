import { useEffect, useState } from 'react'
import { Bookmark, Check, Link2, Plus, X } from 'lucide-react'
import { DEFAULT_FILTERS, type Account, type Filters } from '../types'
import type { FilterResult } from '../engine/store'
import { activeFilterCount } from '../lib/filterUtils'
import { filtersDiff, shareUrl } from '../lib/share'

interface Props {
  filters: Filters
  setFilters: (patch: Partial<Filters>) => void
  result: FilterResult | null
  account?: Account
}

export interface Scenario {
  id: string
  label: string
  patch: Partial<Filters>
  needs?: 'birthday' | 'lastSeen' | 'followers' | 'followedAt'
}

/** Готовые сценарии в одно касание. */
export const SCENARIOS: Scenario[] = [
  { id: 'bday', label: '🎂 ДР на этой неделе', patch: { birthdayWithinDays: 7 }, needs: 'birthday' },
  { id: 'online', label: '🟢 В сети сегодня', patch: { lastSeenWithinDays: 1 }, needs: 'lastSeen' },
  { id: 'active', label: '⚡ Активные за неделю', patch: { lastSeenWithinDays: 7 }, needs: 'lastSeen' },
  { id: 'bloggers', label: '⭐ Блогеры 1 000+', patch: { minFollowers: 1000 }, needs: 'followers' },
  { id: 'new', label: '🆕 Новые за месяц', patch: { followedWithinDays: 30 }, needs: 'followedAt' },
  { id: 'open', label: '📷 Открытые с фото', patch: { privacy: 'public', withAvatarOnly: true } },
]

interface Saved {
  name: string
  filters: Partial<Filters>
}

const key = (a?: Account) => (a ? `audiencex:presets:${a.platform}:${a.username}` : '')

/** Патч фильтров при нажатии на сценарий: повторное нажатие выключает его. */
export function scenarioPatch(filters: Filters, s: Scenario): Partial<Filters> {
  if (!matches(filters, s.patch)) return s.patch
  const reset: Record<string, unknown> = {}
  for (const k of Object.keys(s.patch)) reset[k] = DEFAULT_FILTERS[k as keyof Filters]
  return reset as Partial<Filters>
}

function loadSaved(a?: Account): Saved[] {
  try {
    return JSON.parse(localStorage.getItem(key(a)) ?? '[]') as Saved[]
  } catch {
    return []
  }
}

function storeSaved(a: Account | undefined, list: Saved[]) {
  try {
    localStorage.setItem(key(a), JSON.stringify(list))
  } catch {
    /* приватный режим */
  }
}

export function matches(f: Filters, patch: Partial<Filters>): boolean {
  return Object.entries(patch).every(([k, v]) => JSON.stringify(f[k as keyof Filters]) === JSON.stringify(v))
}

export function PresetsBar({ filters, setFilters, result, account }: Props) {
  const [saved, setSaved] = useState<Saved[]>(() => loadSaved(account))
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => setSaved(loadSaved(account)), [account])
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])

  const av = result?.availability
  const scenarios = SCENARIOS.filter((s) => !s.needs || av?.[s.needs])
  const hasFilters = activeFilterCount(filters) > 0
  const url = account ? shareUrl(account, filters) : null

  const toggleScenario = (s: Scenario) => setFilters(scenarioPatch(filters, s))

  const save = () => {
    const n = name.trim() || `Подборка ${saved.length + 1}`
    const next = [{ name: n, filters: filtersDiff(filters) }, ...saved.filter((x) => x.name !== n)].slice(0, 12)
    setSaved(next)
    storeSaved(account, next)
    setNaming(false)
    setName('')
  }

  const remove = (n: string) => {
    const next = saved.filter((x) => x.name !== n)
    setSaved(next)
    storeSaved(account, next)
  }

  return (
    <section className="border-b border-line px-4 py-3.5">
      <h3 className="mb-2.5 text-[13px] font-bold tracking-wide text-ink uppercase">Быстрые подборки</h3>
      <div className="flex flex-wrap gap-1.5">
        {scenarios.map((s) => {
          const on = matches(filters, s.patch)
          return (
            <button
              key={s.id}
              onClick={() => toggleScenario(s)}
              aria-pressed={on}
              className={`min-h-9 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${on ? 'border-accent bg-accent/20 text-ink' : 'border-line bg-white/[0.03] text-muted hover:border-line-strong hover:text-ink'}`}
            >
              {s.label}
            </button>
          )
        })}
      </div>

      {(saved.length > 0 || hasFilters) && (
        <div className="mt-3">
          <div className="mb-2 text-xs text-faint">Мои подборки</div>
          <div className="flex flex-wrap gap-1.5">
            {saved.map((p) => {
              const on = matches(filters, { ...DEFAULT_FILTERS, sort: filters.sort, ...p.filters })
              return (
                <span key={p.name} className={`inline-flex min-h-9 items-center rounded-full border text-[13px] font-medium ${on ? 'border-accent bg-accent/20 text-ink' : 'border-line bg-white/[0.03] text-muted'}`}>
                  <button onClick={() => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort, ...p.filters })} className="flex items-center gap-1.5 py-1.5 pl-3 hover:text-ink">
                    <Bookmark className="h-3.5 w-3.5" /> {p.name}
                  </button>
                  <button onClick={() => remove(p.name)} className="rounded-full p-1.5 pr-2 text-faint hover:text-ink" aria-label={`Удалить подборку ${p.name}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              )
            })}
            {hasFilters && !naming && (
              <button onClick={() => setNaming(true)} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-dashed border-line-strong px-3 text-[13px] font-semibold text-accent">
                <Plus className="h-3.5 w-3.5" /> Сохранить текущие
              </button>
            )}
          </div>
          {naming && (
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                save()
              }}
            >
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Название, например «Москва 25–34»"
                maxLength={40}
                className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-white/[0.04] px-3 text-sm text-ink outline-none placeholder:text-faint focus:border-accent"
              />
              <button type="submit" className="h-10 rounded-xl bg-accent px-3 text-sm font-bold text-bg">
                Сохранить
              </button>
              <button type="button" onClick={() => setNaming(false)} className="h-10 rounded-xl border border-line px-2.5 text-muted" aria-label="Отмена">
                <X className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      )}

      {url && hasFilters && (
        <button
          onClick={() => void navigator.clipboard?.writeText(url).then(() => setCopied(true))}
          className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-semibold text-ink hover:bg-white/5"
          title="Ссылка откроет это сообщество с этими же фильтрами"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Link2 className="h-3.5 w-3.5" />}
          {copied ? 'Ссылка скопирована' : 'Поделиться ссылкой на подборку'}
        </button>
      )}
    </section>
  )
}
