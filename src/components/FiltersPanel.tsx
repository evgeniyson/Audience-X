import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Ban, Check, ChevronDown, Loader2, Plus, RotateCcw, Search, X } from 'lucide-react'
import { AGE_MAX, AGE_MIN, type Account, type DeviceGroup, type Filters } from '../types'
import type { FilterResult } from '../engine/store'
import { DEVICE_CODES } from '../engine/store'
import { activeFilterCount, DEVICE_LABEL, DEVICES, RELATION_LABEL } from '../lib/filterUtils'
import { GENDERS, GENDER_META } from '../lib/meta'
import { NAME_BY_ID, suggestNames } from '../data/names'
import { fold, formatNumber } from '../lib/text'
import { resolveVk, type VkResolved } from '../data/vk'
import { useAudience } from '../store/useAudience'
import { PresetsBar } from './PresetsBar'

interface Props {
  filters: Filters
  setFilters: (patch: Partial<Filters>) => void
  reset: () => void
  result: FilterResult | null
}

function Section({
  title,
  hint,
  children,
  onClear,
  collapsible,
  active,
  badge,
}: {
  title: string
  hint?: string
  children: React.ReactNode
  onClear?: () => void
  collapsible?: boolean
  active?: boolean
  badge?: string
}) {
  const [open, setOpen] = useState(!collapsible || !!active)
  useEffect(() => {
    if (active) setOpen(true)
  }, [active])
  return (
    <section className="border-b border-line px-4 py-3.5 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => collapsible && setOpen(!open)}
          className={`flex min-h-8 flex-1 items-center gap-2 text-left ${collapsible ? 'cursor-pointer' : 'cursor-default'}`}
          aria-expanded={collapsible ? open : undefined}
        >
          <h3 className="text-[13px] font-bold tracking-wide text-ink uppercase">{title}</h3>
          {active && <span className="h-2 w-2 rounded-full bg-accent" aria-label="фильтр включён" />}
          {badge && !open && <span className="truncate text-xs font-medium text-faint normal-case">{badge}</span>}
          {collapsible && <ChevronDown className={`ml-auto h-4 w-4 text-faint transition-transform ${open ? 'rotate-180' : ''}`} />}
        </button>
        {onClear && (
          <button onClick={onClear} className="text-xs font-medium text-muted hover:text-ink">
            Сбросить
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2.5">
          {hint && <p className="mb-3 text-xs leading-relaxed text-faint">{hint}</p>}
          {children}
        </div>
      )}
    </section>
  )
}

export function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: React.ReactNode; color?: string }) {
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

type Tri = 'off' | 'in' | 'out'

/** Чип с тремя состояниями: выбрать → исключить → снять. */
export function TriChip({ state, onClick, children }: { state: Tri; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={state !== 'off'}
      title={state === 'in' ? 'Ещё раз — исключить' : state === 'out' ? 'Исключено. Нажмите, чтобы снять' : 'Нажмите — выбрать, ещё раз — исключить'}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${
        state === 'in'
          ? 'border-white/40 bg-white/14 text-ink'
          : state === 'out'
            ? 'border-[#eb6263]/60 bg-[#eb6263]/12 text-[#f4a5a5]'
            : 'border-line bg-white/[0.03] text-muted hover:border-line-strong hover:text-ink'
      }`}
    >
      {state === 'in' && <Check className="h-3.5 w-3.5 shrink-0" />}
      {state === 'out' && <Ban className="h-3.5 w-3.5 shrink-0" />}
      <span className={`inline-flex items-center gap-1.5 ${state === 'out' ? 'line-through decoration-1' : ''}`}>{children}</span>
    </button>
  )
}

function triOf<T>(inc: T[], exc: T[], v: T): Tri {
  return inc.includes(v) ? 'in' : exc.includes(v) ? 'out' : 'off'
}

/** off → in → out → off */
function cycle<T>(inc: T[], exc: T[], v: T): [T[], T[]] {
  if (inc.includes(v)) return [inc.filter((x) => x !== v), [...exc, v]]
  if (exc.includes(v)) return [inc, exc.filter((x) => x !== v)]
  return [[...inc, v], exc]
}

const TRI_HINT = 'Нажатие — выбрать, второе — исключить («кроме»), третье — снять.'

function Count({ n }: { n: number | undefined }) {
  return <span className="text-xs text-faint tabular-nums">{n === undefined ? '' : formatNumber(n)}</span>
}

function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: Array<[T, string, number?]>; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl border border-line bg-white/[0.03] p-1" role="radiogroup">
      {options.map(([v, label, count]) => (
        <button
          key={String(v)}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`flex min-h-10 flex-1 flex-col items-center justify-center rounded-lg px-1 text-[12.5px] leading-tight font-semibold transition-colors ${value === v ? 'bg-white/14 text-ink shadow' : 'text-muted hover:text-ink'}`}
        >
          {label}
          {count !== undefined && <span className="text-[10.5px] font-medium text-faint tabular-nums">{formatNumber(count)}</span>}
        </button>
      ))}
    </div>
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
      <span className={`absolute top-1 left-1 h-5 w-5 rounded-full shadow transition-transform ${checked ? 'translate-x-5 bg-bg' : 'bg-white'}`} />
    </button>
  )
}

function toggleIn<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v]
}

// ───────────────────────── основные ─────────────────────────

function GenderFilter({ filters, setFilters, result }: Props) {
  return (
    <Section title="Пол" onClear={filters.genders.length ? () => setFilters({ genders: [] }) : undefined}>
      <div className="grid grid-cols-3 gap-2">
        {GENDERS.map((g, k) => {
          const m = GENDER_META[g]
          const active = filters.genders.includes(g)
          return (
            <button
              key={g}
              onClick={() => setFilters({ genders: GENDERS.filter((x) => (x === g ? !active : filters.genders.includes(x))) })}
              aria-pressed={active}
              className={`relative flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-all ${active ? 'bg-white/10' : 'border-line bg-white/[0.03] hover:border-line-strong'}`}
              style={active ? { borderColor: m.color, boxShadow: `0 0 24px -8px ${m.color}` } : undefined}
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: m.color }} aria-hidden>
                {m.glyph}
              </span>
              <span className="text-[13px] leading-tight font-semibold text-ink">{m.plural}</span>
              <span className="text-xs text-muted tabular-nums">{result ? formatNumber(result.facets.gender[k]) : '—'}</span>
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
  const label = filters.ageMin <= AGE_MIN && filters.ageMax >= AGE_MAX ? 'Любой' : `${filters.ageMin}${filters.ageMax >= AGE_MAX ? '+' : `–${filters.ageMax}`}`

  return (
    <Section title="Возраст" onClear={active ? () => setFilters({ ageMin: AGE_MIN, ageMax: AGE_MAX, includeUnknownAge: true }) : undefined}>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="num text-[34px] leading-none text-ink">{label}</span>
        <span className="text-xs text-muted">{hoverAge !== null && hist ? `${hoverAge} лет: ${formatNumber(hist[hoverAge - AGE_MIN])}` : 'лет'}</span>
      </div>
      <div className="flex h-14 items-end gap-px" onMouseLeave={() => setHoverAge(null)} aria-hidden>
        {Array.from({ length: AGE_MAX - AGE_MIN + 1 }, (_, i) => {
          const age = AGE_MIN + i
          const v = hist ? hist[i] : 0
          const inRange = age >= filters.ageMin && age <= filters.ageMax
          return (
            <div key={age} className="flex h-full flex-1 items-end" onMouseEnter={() => setHoverAge(age)} onClick={() => setFilters({ ageMin: age, ageMax: age })}>
              <div
                className="w-full rounded-t-[2px] transition-[height,background-color] duration-300"
                style={{ height: `${Math.max(v ? 4 : 0, (v / max) * 100)}%`, background: inRange ? (hoverAge === age ? '#fff' : 'var(--color-accent)') : 'rgb(255 255 255 / 0.12)' }}
              />
            </div>
          )
        })}
      </div>
      <div className="range-dual mt-1">
        <input type="range" min={AGE_MIN} max={AGE_MAX} value={filters.ageMin} aria-label="Минимальный возраст" onChange={(e) => setFilters({ ageMin: Math.min(Number(e.target.value), filters.ageMax) })} />
        <input type="range" min={AGE_MIN} max={AGE_MAX} value={filters.ageMax} aria-label="Максимальный возраст" onChange={(e) => setFilters({ ageMax: Math.max(Number(e.target.value), filters.ageMin) })} />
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

function NameFilter({ filters, setFilters, result }: Props) {
  const [q, setQ] = useState('')
  const counts = useMemo(() => new Map(result?.facets.names ?? []), [result])
  const suggestions = useMemo(() => suggestNames(q, 8), [q])
  const toggle = (id: number) => setFilters({ nameIds: toggleIn(filters.nameIds, id) })
  const cyc = (id: number) => {
    const [inc, exc] = cycle(filters.nameIds, filters.exclude.nameIds, id)
    setFilters({ nameIds: inc, exclude: { ...filters.exclude, nameIds: exc } })
  }
  const unexclude = (id: number) => setFilters({ exclude: { ...filters.exclude, nameIds: filters.exclude.nameIds.filter((x) => x !== id) } })
  const popular = (result?.facets.names ?? []).filter(([id]) => !filters.nameIds.includes(id) && !filters.exclude.nameIds.includes(id)).slice(0, 14)

  return (
    <Section
      title="Имя"
      hint="Уменьшительные и транслит учитываются: «Катя» = Екатерина = Katya = Kate. Второе нажатие на частое имя — исключить."
      onClear={filters.nameIds.length || filters.exclude.nameIds.length ? () => setFilters({ nameIds: [], exclude: { ...filters.exclude, nameIds: [] } }) : undefined}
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
          {suggestions.map((n) => (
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
              <Count n={counts.get(n.id) ?? 0} />
              {filters.nameIds.includes(n.id) ? <Check className="h-4 w-4 text-accent" /> : <Plus className="h-4 w-4 text-faint" />}
            </button>
          ))}
        </div>
      )}
      {filters.nameIds.length + filters.exclude.nameIds.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {filters.exclude.nameIds.map((id) => (
            <button key={`x${id}`} onClick={() => unexclude(id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#eb6263]/60 bg-[#eb6263]/12 px-3 text-[13px] font-semibold text-[#f4a5a5]">
              <Ban className="h-3.5 w-3.5" />
              <span className="line-through decoration-1">{NAME_BY_ID.get(id)!.canonical}</span>
              <X className="h-3.5 w-3.5" />
            </button>
          ))}
          {filters.nameIds.map((id) => (
            <button key={id} onClick={() => toggle(id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-accent bg-accent/20 px-3 text-[13px] font-semibold text-ink">
              {NAME_BY_ID.get(id)!.canonical}
              <Count n={counts.get(id) ?? 0} />
              <X className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      )}
      {popular.length > 0 && (
        <>
          <div className="mb-2 text-xs text-faint">Частые имена в аудитории</div>
          <div className="flex flex-wrap gap-1.5">
            {popular.map(([id, c]) => {
              const n = NAME_BY_ID.get(id)!
              return (
                <TriChip key={id} state="off" onClick={() => cyc(id)}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: GENDER_META[n.gender].color }} aria-hidden />
                  {n.canonical}
                  <Count n={c} />
                </TriChip>
              )
            })}
          </div>
        </>
      )}
    </Section>
  )
}

// ───────────────────────── активность и о человеке ─────────────────────────

function BirthdayFilter({ filters, setFilters, result }: Props) {
  const b = result?.facets.birthday
  return (
    <Section
      title="День рождения скоро"
      collapsible
      active={!!filters.birthdayWithinDays}
      hint="Удобно для поздравлений и акций: VK отдаёт день и месяц, даже если год скрыт."
      onClear={filters.birthdayWithinDays ? () => setFilters({ birthdayWithinDays: 0 }) : undefined}
    >
      <Segmented
        value={filters.birthdayWithinDays}
        onChange={(v) => setFilters({ birthdayWithinDays: v })}
        options={[
          [0, 'Неважно'],
          [7, 'В 7 дней', b?.d7],
          [30, 'В 30 дней', b?.d30],
        ]}
      />
    </Section>
  )
}

function LastSeenFilter({ filters, setFilters, result }: Props) {
  const l = result?.facets.lastSeen
  return (
    <Section title="Был(а) в сети" collapsible active={!!filters.lastSeenWithinDays} onClear={filters.lastSeenWithinDays ? () => setFilters({ lastSeenWithinDays: 0 }) : undefined}>
      <Segmented
        value={filters.lastSeenWithinDays}
        onChange={(v) => setFilters({ lastSeenWithinDays: v })}
        options={[
          [0, 'Всё равно'],
          [1, 'Сутки', l?.d1],
          [7, 'Неделя', l?.d7],
          [30, 'Месяц', l?.d30],
          [365, 'Год', l?.d365],
        ]}
      />
    </Section>
  )
}

function DeviceFilter({ filters, setFilters, result }: Props) {
  const active = filters.devices.length + filters.exclude.devices.length > 0
  return (
    <Section
      title="Устройство"
      collapsible
      active={active}
      hint={`С чего человек заходил последний раз. ${TRI_HINT}`}
      onClear={active ? () => setFilters({ devices: [], exclude: { ...filters.exclude, devices: [] } }) : undefined}
    >
      <div className="grid grid-cols-2 gap-1.5">
        {DEVICES.map((d: DeviceGroup) => (
          <TriChip
            key={d}
            state={triOf(filters.devices, filters.exclude.devices, d)}
            onClick={() => {
              const [inc, exc] = cycle(filters.devices, filters.exclude.devices, d)
              setFilters({ devices: inc, exclude: { ...filters.exclude, devices: exc } })
            }}
          >
            {DEVICE_LABEL[d]}
            <Count n={result?.facets.devices[DEVICE_CODES.indexOf(d)]} />
          </TriChip>
        ))}
      </div>
    </Section>
  )
}

function ListFilter({
  title,
  values,
  selected,
  excluded,
  onCycle,
  onClear,
  search,
  hint,
}: {
  title: string
  values: Array<[string, number]>
  selected: string[]
  excluded: string[]
  onCycle: (v: string) => void
  onClear: () => void
  search?: boolean
  hint?: string
}) {
  const [all, setAll] = useState(false)
  const [q, setQ] = useState('')
  const pinned = [...selected, ...excluded].filter((c) => !values.some(([x]) => x === c)).map((c) => [c, 0] as [string, number])
  let list = [...pinned, ...values]
  if (q) {
    const k = fold(q)
    list = list.filter(([v]) => fold(v).includes(k))
  }
  const shown = all || q ? list : list.slice(0, 8)
  const active = selected.length + excluded.length > 0
  if (!values.length && !active) return null
  const badge = [...selected, ...excluded.map((x) => `не ${x}`)].join(', ')
  return (
    <Section title={title} hint={hint ? `${hint} ${TRI_HINT}` : TRI_HINT} collapsible active={active} badge={active ? badge : undefined} onClear={active ? onClear : undefined}>
      {search && values.length > 8 && (
        <div className="relative mb-2.5">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти…" className="h-10 w-full rounded-xl border border-line bg-white/[0.04] pr-3 pl-9 text-sm text-ink outline-none placeholder:text-faint focus:border-accent" />
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {shown.map(([v, n]) => (
          <TriChip key={v} state={triOf(selected, excluded, v)} onClick={() => onCycle(v)}>
            {v}
            <Count n={n} />
          </TriChip>
        ))}
        {!q && list.length > 8 && (
          <button onClick={() => setAll(!all)} className="min-h-9 px-2 text-[13px] font-semibold text-accent">
            {all ? 'Свернуть' : `Ещё ${list.length - 8}`}
          </button>
        )}
      </div>
    </Section>
  )
}

function RelationFilter({ filters, setFilters, result }: Props) {
  const active = filters.relations.length + filters.exclude.relations.length > 0
  return (
    <Section
      title="Семейное положение"
      collapsible
      active={active}
      hint={`Только у тех, кто сам указал это в профиле. ${TRI_HINT}`}
      onClear={active ? () => setFilters({ relations: [], exclude: { ...filters.exclude, relations: [] } }) : undefined}
    >
      <div className="flex flex-wrap gap-1.5">
        {[1, 6, 2, 7, 3, 4, 8, 5].map((code) => (
          <TriChip
            key={code}
            state={triOf(filters.relations, filters.exclude.relations, code)}
            onClick={() => {
              const [inc, exc] = cycle(filters.relations, filters.exclude.relations, code)
              setFilters({ relations: inc, exclude: { ...filters.exclude, relations: exc } })
            }}
          >
            {RELATION_LABEL[code]}
            <Count n={result?.facets.relations[code]} />
          </TriChip>
        ))}
      </div>
    </Section>
  )
}

function FollowersFilter({ filters, setFilters, result }: Props) {
  const f = result?.facets.followers
  return (
    <Section title="Популярность" collapsible active={!!filters.minFollowers} hint="Сколько подписчиков у самого человека — так находятся блогеры среди вашей аудитории." onClear={filters.minFollowers ? () => setFilters({ minFollowers: 0 }) : undefined}>
      <Segmented
        value={filters.minFollowers}
        onChange={(v) => setFilters({ minFollowers: v })}
        options={[
          [0, 'Любые'],
          [100, '100+', f?.f100],
          [1000, '1 000+', f?.f1000],
          [10000, '10 000+', f?.f10000],
        ]}
      />
    </Section>
  )
}

// ───────────────────────── пересечение сообществ ─────────────────────────

function OverlapFilter({ filters, result }: Props) {
  const { account, addOverlap, removeOverlap, setOverlapMode, overlapLoading } = useAudience()
  const [q, setQ] = useState('')
  const [state, setState] = useState<{ status: 'idle' | 'loading' } | { status: 'done'; r: VkResolved } | { status: 'error'; error: string }>({ status: 'idle' })
  const [adding, setAdding] = useState<string | null>(null)

  useEffect(() => {
    const s = q.trim()
    if (s.length < 2) {
      setState({ status: 'idle' })
      return
    }
    const ctl = new AbortController()
    const t = setTimeout(async () => {
      setState({ status: 'loading' })
      try {
        setState({ status: 'done', r: await resolveVk(s, ctl.signal) })
      } catch (e) {
        if (!ctl.signal.aborted) setState({ status: 'error', error: e instanceof Error ? e.message : String(e) })
      }
    }, 500)
    return () => {
      clearTimeout(t)
      ctl.abort()
    }
  }, [q])

  if (account?.platform !== 'vk') return null
  const add = async (target: Account) => {
    if (target.sourceId === account.sourceId) return
    setAdding(target.sourceId ?? null)
    setQ('')
    try {
      await addOverlap(target)
    } finally {
      setAdding(null)
    }
  }
  const pendingLoad = adding ? overlapLoading[adding] : undefined

  return (
    <Section title="Пересечение сообществ" collapsible active={filters.overlaps.length > 0 || !!adding} hint="Кто из этой аудитории состоит ещё и в другом сообществе — или, наоборот, не состоит.">
      {filters.overlaps.map((o, j) => {
        const load = overlapLoading[o.sourceId]
        return (
          <div key={o.sourceId} className="mb-2 rounded-xl border border-line bg-white/[0.03] p-3">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-ink">{o.title}</div>
                <div className="text-xs text-muted">
                  {result ? `${formatNumber(result.facets.overlaps[j] ?? 0)} общих` : '…'}
                  {load?.total ? ` · загружено ${formatNumber(load.loaded)} участников` : ''}
                </div>
              </div>
              <button onClick={() => removeOverlap(o.sourceId)} className="rounded-full p-1.5 text-faint hover:bg-white/10 hover:text-ink" aria-label="Убрать сообщество">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2">
              <Segmented
                value={o.mode}
                onChange={(m) => setOverlapMode(o.sourceId, m)}
                options={[
                  ['in', 'Тоже состоят'],
                  ['out', 'Не состоят'],
                ]}
              />
            </div>
          </div>
        )
      })}

      {adding && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-line bg-white/[0.03] p-3 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Загружаю участников для сравнения{pendingLoad?.total ? `: ${formatNumber(pendingLoad.loaded)} из ${formatNumber(pendingLoad.total)}` : '…'}
        </div>
      )}
      {adding && pendingLoad?.error && (
        <div className="mb-2 flex gap-2 rounded-xl border border-unknown/40 bg-unknown/10 p-3 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {pendingLoad.error}
        </div>
      )}

      <div className="relative">
        <Plus className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ссылка на другое сообщество VK"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="url"
          className="h-11 w-full rounded-xl border border-line bg-white/[0.04] pr-3 pl-9 text-[15px] text-ink outline-none placeholder:text-faint focus:border-[#0077ff]"
        />
      </div>
      {state.status === 'loading' && (
        <div className="mt-2 flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Ищу…
        </div>
      )}
      {state.status === 'error' && <div className="mt-2 text-sm text-amber-100">{state.error}</div>}
      {state.status === 'done' && (
        <div className="mt-2 rounded-xl border border-line p-3">
          <div className="truncate text-sm font-semibold text-ink">{state.r.account.fullName}</div>
          <div className="mb-2 text-xs text-muted">
            vk.com/{state.r.account.username} · {formatNumber(state.r.account.followersCount)} участников
          </div>
          {state.r.account.sourceId === account.sourceId ? (
            <div className="text-xs text-faint">Это то же самое сообщество.</div>
          ) : state.r.available ? (
            <button onClick={() => void add(state.r.account)} className="h-10 w-full rounded-lg bg-[#0077ff] text-sm font-bold text-white hover:bg-[#0069e0]">
              Сравнить с этим сообществом
            </button>
          ) : (
            <div className="text-xs text-amber-100">{state.r.reason}</div>
          )}
        </div>
      )}
    </Section>
  )
}

// ───────────────────────── профиль ─────────────────────────

function ProfileFilter({ filters, setFilters, result }: Props) {
  const followedAt = result?.availability.followedAt
  const active = filters.privacy !== 'all' || filters.withAvatarOnly || !!filters.followedWithinDays
  return (
    <Section title="Профиль" collapsible active={active}>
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
      {followedAt && (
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
  const { filters, setFilters, result } = props
  const av = result?.availability
  const count = activeFilterCount(filters)
  const relationsCount = result ? result.facets.relations.slice(1).reduce((a, b) => a + b, 0) : 0
  const account = useAudience((st) => st.account)
  return (
    <div>
      <PresetsBar filters={filters} setFilters={setFilters} result={result} account={account} />
      <GenderFilter {...props} />
      <AgeFilter {...props} />
      <NameFilter {...props} />
      {av?.birthday && <BirthdayFilter {...props} />}
      {av?.lastSeen && <LastSeenFilter {...props} />}
      {av?.device && <DeviceFilter {...props} />}
      {av?.city !== false && (
        <ListFilter
          title="Город"
          values={result?.facets.cities ?? []}
          selected={filters.cities}
          excluded={filters.exclude.cities}
          onCycle={(v) => {
            const [inc, exc] = cycle(filters.cities, filters.exclude.cities, v)
            setFilters({ cities: inc, exclude: { ...filters.exclude, cities: exc } })
          }}
          onClear={() => setFilters({ cities: [], exclude: { ...filters.exclude, cities: [] } })}
          search
        />
      )}
      {av?.country && (result?.facets.countries.length ?? 0) > 1 && (
        <ListFilter
          title="Страна"
          values={result?.facets.countries ?? []}
          selected={filters.countries}
          excluded={filters.exclude.countries}
          onCycle={(v) => {
            const [inc, exc] = cycle(filters.countries, filters.exclude.countries, v)
            setFilters({ countries: inc, exclude: { ...filters.exclude, countries: exc } })
          }}
          onClear={() => setFilters({ countries: [], exclude: { ...filters.exclude, countries: [] } })}
        />
      )}
      {av?.relation && (relationsCount > 0 || filters.relations.length + filters.exclude.relations.length > 0) && <RelationFilter {...props} />}
      {av?.occupation && (
        <ListFilter
          title="Работа и учёба"
          hint="Компания, вуз или школа из профиля."
          values={result?.facets.occupations ?? []}
          selected={filters.occupations}
          excluded={filters.exclude.occupations}
          onCycle={(v) => {
            const [inc, exc] = cycle(filters.occupations, filters.exclude.occupations, v)
            setFilters({ occupations: inc, exclude: { ...filters.exclude, occupations: exc } })
          }}
          onClear={() => setFilters({ occupations: [], exclude: { ...filters.exclude, occupations: [] } })}
          search
        />
      )}
      {av?.followers && <FollowersFilter {...props} />}
      <OverlapFilter {...props} />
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
