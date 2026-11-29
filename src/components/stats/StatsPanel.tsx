import { useState } from 'react'
import type { FilterResult } from '../../engine/store'
import { DEVICE_CODES } from '../../engine/store'
import { AGE_GROUPS, DEVICE_LABEL, RELATION_LABEL } from '../../lib/filterUtils'
import { GENDERS, GENDER_META, SINGLE_SERIES } from '../../lib/meta'
import { NAME_BY_ID } from '../../data/names'
import { formatNumber, plural } from '../../lib/text'

interface Props {
  result: FilterResult
  total: number
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white/[0.03] p-3.5">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-bold tracking-tight text-ink tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-faint">{sub}</div>}
    </div>
  )
}

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white/[0.03] p-4">
      <h4 className="mb-3 text-sm font-bold text-ink">{title}</h4>
      {children}
      {note && <p className="mt-3 text-xs text-faint">{note}</p>}
    </div>
  )
}

function GenderBar({ result }: { result: FilterResult }) {
  const g = result.stats.gender
  const sum = g.female + g.male + g.unknown
  return (
    <Card title="Пол">
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={GENDERS.map((k) => `${GENDER_META[k].plural}: ${pct(g[k], sum)}%`).join(', ')}>
        {GENDERS.map((k) =>
          g[k] ? <div key={k} title={`${GENDER_META[k].plural}: ${formatNumber(g[k])}`} style={{ flexGrow: g[k], background: GENDER_META[k].color }} className="first:rounded-l-full last:rounded-r-full" /> : null,
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {GENDERS.map((k) => (
          <div key={k}>
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: GENDER_META[k].color }} aria-hidden />
              {GENDER_META[k].plural}
            </div>
            <div className="text-lg font-bold text-ink tabular-nums">{pct(g[k], sum)}%</div>
            <div className="text-xs text-faint tabular-nums">{formatNumber(g[k])}</div>
          </div>
        ))}
      </div>
    </Card>
  )
}

function AgeChart({ result }: { result: FilterResult }) {
  const groups = result.stats.ageGroups
  const max = Math.max(1, ...groups)
  const known = groups.reduce((a, b) => a + b, 0)
  const [hover, setHover] = useState<number | null>(null)
  return (
    <Card title="Возраст" note={`Возраст известен у ${formatNumber(known)} из ${formatNumber(known + result.stats.ageUnknown)} найденных.`}>
      <div className="relative">
        <div className="flex h-36 items-end gap-2 border-b border-line" onMouseLeave={() => setHover(null)}>
          {groups.map((v, i) => (
            <div
              key={i}
              className="relative flex h-full flex-1 cursor-default items-end"
              onMouseEnter={() => setHover(i)}
              onTouchStart={() => setHover(i)}
              aria-label={`${AGE_GROUPS[i][2]}: ${formatNumber(v)}`}
            >
              <div
                className="w-full rounded-t transition-[height] duration-500"
                style={{ height: `${(v / max) * 100}%`, minHeight: v ? 3 : 0, background: SINGLE_SERIES, opacity: hover === null || hover === i ? 1 : 0.45 }}
              />
              {hover === i && (
                <div className="absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-lg border border-line bg-panel-solid px-2.5 py-1.5 text-xs whitespace-nowrap shadow-xl">
                  <div className="font-semibold text-ink">{AGE_GROUPS[i][2]}</div>
                  <div className="text-muted tabular-nums">
                    {formatNumber(v)} · {pct(v, known)}%
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-2">
          {AGE_GROUPS.map(([, , l]) => (
            <div key={l} className="flex-1 text-center text-[11px] text-muted">
              {l}
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

function BarList({ title, rows }: { title: string; rows: Array<[string, number, string?]> }) {
  const max = Math.max(1, ...rows.map((r) => r[1]))
  if (!rows.length) return null
  return (
    <Card title={title}>
      <div className="space-y-2">
        {rows.map(([label, v, dot]) => (
          <div key={label} className="flex items-center gap-3" title={`${label}: ${formatNumber(v)}`}>
            <div className="flex w-28 shrink-0 items-center gap-1.5 truncate text-[13px] text-ink">
              {dot && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dot }} aria-hidden />}
              <span className="truncate">{label}</span>
            </div>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
              <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${(v / max) * 100}%`, background: SINGLE_SERIES }} />
            </div>
            <div className="w-12 shrink-0 text-right text-xs text-muted tabular-nums">{formatNumber(v)}</div>
          </div>
        ))}
      </div>
    </Card>
  )
}

export function StatsPanel({ result, total }: Props) {
  const s = result.stats
  const known = s.ageGroups.reduce((a, b) => a + b, 0)
  const avg = known ? Math.round(s.ageSum / known) : undefined
  const av = result.availability
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Tile label="Найдено" value={formatNumber(result.count)} sub={`${pct(result.count, total)}% аудитории`} />
        <Tile label="Средний возраст" value={avg !== undefined ? `${avg}` : '—'} sub={avg !== undefined ? plural(avg, ['год', 'года', 'лет']) : 'нет данных'} />
        <Tile label="Женщин" value={`${pct(s.gender.female, result.count)}%`} sub={`мужчин ${pct(s.gender.male, result.count)}%`} />
        <Tile label="Закрытых профилей" value={`${pct(s.privateCount, result.count)}%`} sub={formatNumber(s.privateCount)} />
        {av.lastSeen && <Tile label="Были в сети за сутки" value={formatNumber(s.lastSeen[0])} sub={`${pct(s.lastSeen[0], result.count)}% найденных`} />}
        {av.birthday && <Tile label="ДР на этой неделе" value={formatNumber(s.birthdaysWeek)} sub="повод поздравить" />}
      </div>
      <GenderBar result={result} />
      <AgeChart result={result} />
 {av.lastSeen && (
        <BarList
          title="Последний визит"
          rows={(['Сегодня', 'За неделю', 'За месяц', 'За год', 'Давно', 'Неизвестно'] as const).map((l, k) => [l, s.lastSeen[k]] as [string, number]).filter(([, v]) => v > 0)}
        />
      )}
      {av.device && (
        <BarList
          title="Устройства"
          rows={DEVICE_CODES.slice(1)
            .map((d, k) => [DEVICE_LABEL[d!], s.devices[k + 1]] as [string, number])
            .filter(([, v]) => v > 0)
            .sort((a, b) => b[1] - a[1])}
        />
      )}
      {av.relation && s.relations.slice(1).some(Boolean) && (
        <BarList
          title="Семейное положение"
          rows={s.relations
            .map((v, code) => [RELATION_LABEL[code], v] as [string, number])
            .slice(1)
            .filter(([, v]) => v > 0)
            .sort((a, b) => b[1] - a[1])}
        />
      )}
      {av.occupation && <BarList title="Работа и учёба" rows={s.occupations} />}
      <BarList title="Частые имена" rows={s.names.map(([id, c]) => [NAME_BY_ID.get(id)!.canonical, c, GENDER_META[NAME_BY_ID.get(id)!.gender].color])} />
      <BarList title="Города" rows={s.cities.map(([c, n]) => [c, n])} />
    </div>
  )
}
