import { useMemo, useState } from 'react'
import { Check, Plus, RotateCcw, Search, X } from 'lucide-react'
import { AGE_MAX, AGE_MIN, type Filters, type Gender } from '../types'
import type { FilterResult } from '../lib/filter'
import { activeFilterCount } from '../lib/filter'
import { GENDERS, GENDER_META } from '../lib/meta'
import { NAME_BY_ID, suggestNames } from '../data/names'
import { formatNumber } from '../lib/text'

interface Props {
  filters: Filters
  setFilters: (patch: Partial<Filters>) => void
  reset: () => void
  result: FilterResult | null
  /** Есть ли у источника даты подписки. */
  hasFollowDates?: boolean
}

function Section({ title, hint, children, onClear }: { title: string; hint?: string; children: React.ReactNode; onClear?: () => void }) {
  return (
    <section className="border-b border-line px-4 py-4 last:border-b-0">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-bold tracking-wide text-ink uppercase">{title}</h3>
        {onClear && (
          <button onClick={onClear} className="text-xs font-medium text-muted hover:text-ink">
            Сбросить
          </button>
        )}
      </div>
      {hint && <p className="-mt-2 mb-3 text-xs leading-relaxed text-faint">{hint}</p>}
      {children}
    </section>
  )
}

function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: React.ReactNode; color?: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${
        active ? 'border-white/40 bg-white/14 text-ink' : 'border-line bg-white/[0.03] text-muted hover:border-line-strong hover:text-ink'
      }`}
      style={active && color ? { borderColor: color, background: `${color}26` } : undefined}
    >
      {children}
    </button>
  )
}

function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl border border-line bg-white/[0.03] p-1" role="radiogroup">
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`min-h-9 flex-1 rounded-lg px-2 text-[13px] font-semibold transition-colors ${value === v ? 'bg-white/14 text-ink shadow' : 'text-muted hover:text-ink'}`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function GenderFilter({ filters, setFilters, result }: Props) {
  const toggle = (g: Gender) => {
    const set = new Set(filters.genders)
    if (set.has(g)) set.delete(g)
    else set.add(g)
    setFilters({ genders: GENDERS.filter((x) => set.has(x)) })
  }
  return (
    <Section title="Пол" hint="Определяется по имени и нику. Можно выбрать несколько." onClear={filters.genders.length ? () => setFilters({ genders: [] }) : undefined}>
      <div className="grid grid-cols-3 gap-2">
        {GENDERS.map((g) => {
          const m = GENDER_META[g]
          const active = filters.genders.includes(g)
          return (
            <button
              key={g}
              onClick={() => toggle(g)}
              aria-pressed={active}
              className={`relative flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-all ${active ? 'bg-white/10' : 'border-line bg-white/[0.03] hover:border-line-strong'}`}
              style={active ? { borderColor: m.color, boxShadow: `0 0 24px -8px ${m.color}` } : undefined}
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: m.color }} aria-hidden>
                {m.glyph}
              </span>
              <span className="text-[13px] leading-tight font-semibold text-ink">{m.plural}</span>
              <span className="text-xs text-muted tabular-nums">{result ? formatNumber(result.facets.gender[g]) : '—'}</span>
              {active && <Check className="absolute top-2.5 right-2.5 h-4 w-4" style={{ color: m.color }} />}
            </button>
          )
        })}
      </div>
    </Section>
  )
}

const AGE_PRESETS: Array<[number, number, string]> = [
  [18, 24, '18–24'],
  [25, 34, '25–34'],
  [35, 44, '35–44'],
  [45, AGE_MAX, '45+'],
]

function AgeFilter({ filters, setFilters, result }: Props) {
  const hist = result?.facets.age
  const max = hist ? Math.max(1, ...hist) : 1
  const active = filters.ageMin > AGE_MIN || filters.ageMax < AGE_MAX || !filters.includeUnknownAge
  const [hoverAge, setHoverAge] = useState<number | null>(null)
  const label =
    filters.ageMin <= AGE_MIN && filters.ageMax >= AGE_MAX ? 'Любой' : `${filters.ageMin}${filters.ageMax >= AGE_MAX ? '+' : `–${filters.ageMax}`}`

  return (
    <Section
      title="Возраст"
      hint="Известен, если он есть в данных источника или человек указал его в био («23 y.o.», «2001 г.р.»)."
      onClear={active ? () => setFilters({ ageMin: AGE_MIN, ageMax: AGE_MAX, includeUnknownAge: true }) : undefined}
    >
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-2xl font-bold tabular-nums">{label}</span>
        <span className="text-xs text-muted">{hoverAge !== null && hist ? `${hoverAge} лет: ${formatNumber(hist[hoverAge - AGE_MIN])}` : 'лет'}</span>
      </div>

      <div className="flex h-14 items-end gap-px" onMouseLeave={() => setHoverAge(null)} aria-hidden>
        {Array.from({ length: AGE_MAX - AGE_MIN + 1 }, (_, i) => {
          const age = AGE_MIN + i
          const v = hist ? hist[i] : 0
          const inRange = age >= filters.ageMin && age <= filters.ageMax
          return (
            <div
              key={age}
              className="flex h-full flex-1 items-end"
              onMouseEnter={() => setHoverAge(age)}
              onClick={() => setFilters({ ageMin: age, ageMax: age })}
            >
              <div
                className="w-full rounded-t-[2px] transition-[height,background-color] duration-300"
                style={{
                  height: `${Math.max(v ? 4 : 0, (v / max) * 100)}%`,
                  background: inRange ? (hoverAge === age ? '#fff' : 'var(--color-accent)') : 'rgb(255 255 255 / 0.12)',
                }}
              />
            </div>
          )
        })}
      </div>

      <div className="range-dual mt-1">
        <input
          type="range"
          min={AGE_MIN}
          max={AGE_MAX}
          value={filters.ageMin}
          aria-label="Минимальный возраст"
          onChange={(e) => setFilters({ ageMin: Math.min(Number(e.target.value), filters.ageMax) })}
        />
        <input
          type="range"
          min={AGE_MIN}
          max={AGE_MAX}
          value={filters.ageMax}
          aria-label="Максимальный возраст"
          onChange={(e) => setFilters({ ageMax: Math.max(Number(e.target.value), filters.ageMin) })}
        />
      </div>
      <div className="mb-3 flex justify-between text-[11px] text-faint tabular-nums">
        <span>{AGE_MIN}</span>
        <span>30</span>
        <span>45</span>
        <span>{AGE_MAX}+</span>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {AGE_PRESETS.map(([lo, hi, l]) => (
          <Chip key={l} active={filters.ageMin === lo && filters.ageMax === hi} onClick={() => setFilters({ ageMin: lo, ageMax: hi })}>
            {l}
          </Chip>
        ))}
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-white/[0.03] px-3 py-2.5">
        <span className="text-[13px] text-ink">
          Показывать без возраста
          <span className="block text-xs text-muted">{result ? `${formatNumber(result.facets.ageUnknown)} чел. не указали возраст` : ''}</span>
        </span>
        <Toggle checked={filters.includeUnknownAge} onChange={(v) => setFilters({ includeUnknownAge: v })} />
      </label>
    </Section>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.preventDefault()
        onChange(!checked)
      }}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-white/15'}`}
    >
      <span className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  )
}

function NameFilter({ filters, setFilters, result }: Props) {
  const [q, setQ] = useState('')
  const counts = useMemo(() => new Map(result?.facets.names ?? []), [result])
  const suggestions = useMemo(() => suggestNames(q, 8), [q])
  const toggle = (id: number) => {
    const set = new Set(filters.nameIds)
    if (set.has(id)) set.delete(id)
    else set.add(id)
    setFilters({ nameIds: [...set] })
  }
  const popular = (result?.facets.names ?? []).filter(([id]) => !filters.nameIds.includes(id)).slice(0, 14)

  return (
    <Section
      title="Имя"
      hint="Уменьшительные и транслит учитываются: «Катя» = Екатерина = Katya = Kate."
      onClear={filters.nameIds.length ? () => setFilters({ nameIds: [] }) : undefined}
    >
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Начните вводить имя…"
          className="h-11 w-full rounded-xl border border-line bg-white/[0.04] pr-9 pl-9 text-[15px] text-ink outline-none placeholder:text-faint focus:border-accent"
        />
        {q && (
          <button onClick={() => setQ('')} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-faint hover:text-ink" aria-label="Очистить">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {q && (
        <div className="mb-3 overflow-hidden rounded-xl border border-line">
          {suggestions.length === 0 && <div className="px-3 py-3 text-sm text-muted">Такого имени нет в словаре — попробуйте общий поиск сверху, он ищет по любому тексту.</div>}
          {suggestions.map((n) => {
            const selected = filters.nameIds.includes(n.id)
            return (
              <button
                key={n.id}
                onClick={() => {
                  toggle(n.id)
                  setQ('')
                }}
                className="flex w-full items-center gap-3 border-b border-line px-3 py-2.5 text-left last:border-b-0 hover:bg-white/5"
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: GENDER_META[n.gender].color }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{n.canonical}</span>
                  <span className="block truncate text-xs text-muted">{n.forms.slice(0, 5).join(', ')}</span>
                </span>
                <span className="text-xs text-muted tabular-nums">{formatNumber(counts.get(n.id) ?? 0)}</span>
                {selected ? <Check className="h-4 w-4 text-accent" /> : <Plus className="h-4 w-4 text-faint" />}
              </button>
            )
          })}
        </div>
      )}

      {filters.nameIds.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {filters.nameIds.map((id) => {
            const n = NAME_BY_ID.get(id)!
            return (
              <button
                key={id}
                onClick={() => toggle(id)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-accent bg-accent/20 px-3 text-[13px] font-semibold text-ink"
              >
                {n.canonical}
                <span className="text-xs font-normal text-muted tabular-nums">{formatNumber(counts.get(id) ?? 0)}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            )
          })}
        </div>
      )}

      {popular.length > 0 && (
        <>
          <div className="mb-2 text-xs text-faint">Частые имена в аудитории</div>
          <div className="flex flex-wrap gap-1.5">
            {popular.map(([id, c]) => {
              const n = NAME_BY_ID.get(id)!
              return (
                <Chip key={id} active={false} onClick={() => toggle(id)}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: GENDER_META[n.gender].color }} aria-hidden />
                  {n.canonical}
                  <span className="text-xs text-faint tabular-nums">{formatNumber(c)}</span>
                </Chip>
              )
            })}
          </div>
        </>
      )}
    </Section>
  )
}

function CityFilter({ filters, setFilters, result }: Props) {
  const [all, setAll] = useState(false)
  const cities = result?.facets.cities ?? []
  const selectedMissing = filters.cities.filter((c) => !cities.some(([x]) => x === c)).map((c) => [c, 0] as [string, number])
  const list = [...selectedMissing, ...cities]
  const shown = all ? list : list.slice(0, 8)
  const toggle = (c: string) => {
    const set = new Set(filters.cities)
    if (set.has(c)) set.delete(c)
    else set.add(c)
    setFilters({ cities: [...set] })
  }
  if (!list.length) return null
  return (
    <Section title="Город" onClear={filters.cities.length ? () => setFilters({ cities: [] }) : undefined}>
      <div className="flex flex-wrap gap-1.5">
        {shown.map(([c, n]) => (
          <Chip key={c} active={filters.cities.includes(c)} onClick={() => toggle(c)}>
            {c}
            <span className="text-xs text-faint tabular-nums">{formatNumber(n)}</span>
          </Chip>
        ))}
        {list.length > 8 && (
          <button onClick={() => setAll(!all)} className="min-h-9 px-2 text-[13px] font-semibold text-accent">
            {all ? 'Свернуть' : `Ещё ${list.length - 8}`}
          </button>
        )}
      </div>
    </Section>
  )
}

function ProfileFilter({ filters, setFilters, hasFollowDates = true }: Props) {
  return (
    <Section title="Профиль">
      <Segmented
        value={filters.privacy}
        onChange={(v) => setFilters({ privacy: v })}
        options={[
          ['all', 'Все'],
          ['public', 'Открытые'],
          ['private', 'Закрытые'],
        ]}
      />
      <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-white/[0.03] px-3 py-2.5">
        <span className="text-[13px] text-ink">Только с фото профиля</span>
        <Toggle checked={filters.withAvatarOnly} onChange={(v) => setFilters({ withAvatarOnly: v })} />
      </label>
      {hasFollowDates && (
        <>
          <div className="mt-4 mb-2 text-xs text-faint">Подписались</div>
          <Segmented
            value={filters.followedWithinDays}
            onChange={(v) => setFilters({ followedWithinDays: v })}
            options={[
              [0, 'Всё время'],
              [7, '7 дн.'],
              [30, '30 дн.'],
              [365, 'Год'],
            ]}
          />
        </>
      )}
    </Section>
  )
}

export function FiltersPanel(props: Props) {
  const count = activeFilterCount(props.filters)
  return (
    <div>
      <GenderFilter {...props} />
      <AgeFilter {...props} />
      <NameFilter {...props} />
      <CityFilter {...props} />
      <ProfileFilter {...props} />
      {count > 0 && (
        <div className="px-4 pt-1 pb-5">
          <button
            onClick={props.reset}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold text-muted hover:border-line-strong hover:text-ink"
          >
            <RotateCcw className="h-4 w-4" /> Сбросить все фильтры ({count})
          </button>
        </div>
      )}
    </div>
  )
}
