import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { AGE_MAX, AGE_MIN } from '../../types'
import type { FilterResult } from '../../engine/store'
import { HIGHLIGHT } from '../../lib/meta'
import { formatNumber, plural } from '../../lib/text'

const SEP = /[\s  ]/

/** «142 580»: старшие разряды ярко, остальное приглушено — как на референсе. */
export function Count({ n, className = '' }: { n: number; className?: string }) {
  const s = formatNumber(n)
  const k = s.search(SEP)
  return (
    <span className={`num ${className}`}>
      {k < 0 ? s : s.slice(0, k)}
      {k >= 0 && <span className="text-white/35">{s.slice(k)}</span>}
    </span>
  )
}

/** «20,7 %»: дробная часть и знак процента приглушены. */
export function Pct({ value, className = '' }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(1, value)) * 100
  const txt = v >= 99.95 ? '100' : v.toFixed(1)
  const [int, dec] = txt.split('.')
  return (
    <span className={`num whitespace-nowrap ${className}`}>
      {int}
      {dec !== undefined && <span className="text-white/35">,{dec}</span>}
      <span className="ml-[0.08em] align-[0.6em] text-[0.38em] text-white/45">%</span>
    </span>
  )
}

/** Короткая запись для тесных мест: 9 876 · 12,3K · 1,2M. */
export function short(n: number): string {
  if (n < 10_000) return formatNumber(n)
  if (n < 1_000_000)
    return `${(n / 1000)
      .toFixed(n < 100_000 ? 1 : 0)
      .replace(/\.0$/, '')
      .replace('.', ',')}K`
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}M`
}

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function niceCeil(m: number): number {
  if (m <= 4) return 4
  const p = 10 ** Math.floor(Math.log10(m))
  for (const f of [1, 2, 4, 5, 6, 8, 10]) if (f * p >= m) return f * p
  return 10 * p
}

function tick(n: number): string {
  if (n < 10_000) return formatNumber(n)
  return `${Math.round(n / 1000)}K`
}

const years = (a: number) => `${a}${a >= AGE_MAX ? '+' : ''} ${plural(a, ['год', 'года', 'лет'])}`

/**
 * Кривая «люди по годам возраста» (данные без учёта фильтра возраста, чтобы было видно, что вокруг выбора).
 * Выбранный диапазон подсвечен; провести пальцем/мышью по графику — выбрать новый диапазон.
 */
export function AgeCurve({ result, ageMin, ageMax, onRange, height = 156 }: { result: FilterResult; ageMin: number; ageMax: number; onRange: (min: number, max: number) => void; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const clip = useId().replace(/:/g, '')
  const data = result.facets.age
  const n = data.length
  const [hover, setHover] = useState<number | null>(null)
  const [drag, setDrag] = useState<[number, number] | null>(null)
  const start = useRef<{ i: number; x: number; moved: boolean } | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(hideTimer.current), [])

  const H = height
  const PT = 22
  const PB = 22
  const PR = 38
  const pw = Math.max(1, w - PR)
  const max = Math.max(1, ...data)
  const top = niceCeil(max)
  const x = (i: number) => (i / (n - 1)) * pw
  const y = (v: number) => PT + (1 - v / top) * (H - PT - PB)
  const at = (px: number) => Math.max(0, Math.min(n - 1, Math.round((px / pw) * (n - 1))))

  const known = data.reduce((a, b) => a + b, 0)
  const lo = drag ? drag[0] : ageMin - AGE_MIN
  const hi = drag ? drag[1] : Math.min(ageMax, AGE_MAX) - AGE_MIN
  const ranged = !!drag || ageMin > AGE_MIN || ageMax < AGE_MAX
  const peak = data.indexOf(max)
  // Средний возраст выбранных — оранжевая метка.
  const s = result.stats
  const sKnown = s.ageGroups.reduce((a, b) => a + b, 0)
  const mean = sKnown ? Math.round(s.ageSum / sKnown) - AGE_MIN : null

  const path = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const area = `${path}L${x(n - 1).toFixed(1)},${y(0)}L0,${y(0)}Z`
  const ticks = [0, top / 2, top]
  const xLabels = [14, 20, 30, 40, 50, 60, AGE_MAX].filter((a) => a >= AGE_MIN && a <= AGE_MAX)

  const px = (e: React.PointerEvent<HTMLDivElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    clearTimeout(hideTimer.current)
    const i = at(px(e))
    start.current = { i, x: e.clientX, moved: false }
    setHover(i)
  }
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const i = at(px(e))
    setHover(i)
    const st = start.current
    if (!st) return
    if (!st.moved && Math.abs(e.clientX - st.x) > 8) {
      st.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    if (st.moved) setDrag([Math.min(st.i, i), Math.max(st.i, i)])
  }
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = start.current
    start.current = null
    if (st?.moved && drag) onRange(drag[0] + AGE_MIN, drag[1] + AGE_MIN)
    setDrag(null)
    if (e.pointerType !== 'mouse') hideTimer.current = setTimeout(() => setHover(null), 2200)
  }

  if (!known)
    return (
      <div className="flex items-center justify-center rounded-2xl border border-dashed border-line text-[13px] text-faint" style={{ height: H }}>
        Возраст у найденных не указан
      </div>
    )

  const hv = hover !== null ? data[hover] : 0
  const tipLeft = hover !== null ? Math.max(0, Math.min(pw - 128, x(hover) - 64)) : 0

  return (
    <div ref={ref} className="relative select-none" style={{ height: H }}>
      {w > 0 && (
        <svg width={w} height={H} className="absolute inset-0 overflow-visible" role="img" aria-label={`Распределение по возрасту, пик — ${years(peak + AGE_MIN)}`}>
          <defs>
            <clipPath id={clip}>
              <rect x={x(lo) - 1} y={0} width={Math.max(2, x(hi) - x(lo) + 2)} height={H} />
            </clipPath>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={0} x2={pw} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.06)" />
              <text x={w} y={y(t) + 3.5} textAnchor="end" fontSize={10} fill="var(--color-faint)" className="tabular-nums">
                {tick(t)}
              </text>
            </g>
          ))}
          {ranged && <rect x={x(lo) - 4} y={PT - 10} width={Math.max(8, x(hi) - x(lo) + 8)} height={H - PT - PB + 10} rx={8} fill="rgba(255,255,255,0.055)" />}
          <path d={area} fill="rgba(255,255,255,0.06)" clipPath={ranged ? `url(#${clip})` : undefined} />
          <path d={path} fill="none" stroke={ranged ? '#4d4f55' : '#e8e9eb'} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
          {ranged && <path d={path} fill="none" stroke="#f1f1f2" strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${clip})`} />}

          {mean !== null && mean >= 0 && mean < n && (
            <g>
              <line x1={x(mean)} x2={x(mean)} y1={PT - 8} y2={H - PB} stroke={HIGHLIGHT} strokeOpacity={0.7} strokeDasharray="3 3" />
              <circle cx={x(mean)} cy={y(data[mean])} r={4.5} fill={HIGHLIGHT} stroke="var(--color-card)" strokeWidth={2} />
              <text x={Math.min(pw - 4, Math.max(4, x(mean)))} y={PT - 12} textAnchor="middle" fontSize={10} fill="var(--color-muted)">
                ср. {mean + AGE_MIN}
              </text>
            </g>
          )}
          {Math.abs(peak - (mean ?? -99)) > 3 && (
            <g>
              <circle cx={x(peak)} cy={y(max)} r={4.5} fill="#f1f1f2" stroke="var(--color-card)" strokeWidth={2} />
              <text x={Math.min(pw - 14, Math.max(14, x(peak)))} y={y(max) - 9} textAnchor="middle" fontSize={10} fill="var(--color-muted)">
                пик {peak + AGE_MIN}
              </text>
            </g>
          )}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PT - 6} y2={H - PB} stroke="rgba(255,255,255,0.35)" />
              <circle cx={x(hover)} cy={y(hv)} r={5} fill="#fff" stroke="var(--color-card)" strokeWidth={2} />
            </g>
          )}
          {xLabels.map((a) => (
            <text key={a} x={x(a - AGE_MIN)} y={H - 5} textAnchor={a === AGE_MIN ? 'start' : a === AGE_MAX ? 'end' : 'middle'} fontSize={10} fill="var(--color-faint)">
              {a}
              {a === AGE_MAX ? '+' : ''}
            </text>
          ))}
        </svg>
      )}
      {hover !== null && (
        <div className="pointer-events-none absolute top-0 z-10 w-32 rounded-xl border border-white/10 bg-panel-solid/95 px-2.5 py-1.5 text-[11px] shadow-xl backdrop-blur" style={{ left: tipLeft, transform: 'translateY(-100%)' }}>
          {drag ? (
            <>
              <div className="font-semibold text-ink">
                {drag[0] + AGE_MIN}–{drag[1] + AGE_MIN}
                {drag[1] + AGE_MIN >= AGE_MAX ? '+' : ''} лет
              </div>
              <div className="text-muted tabular-nums">{formatNumber(data.slice(drag[0], drag[1] + 1).reduce((a, b) => a + b, 0))} чел.</div>
            </>
          ) : (
            <>
              <div className="font-semibold text-ink">{years(hover + AGE_MIN)}</div>
              <div className="text-muted tabular-nums">{formatNumber(hv)} чел.</div>
            </>
          )}
        </div>
      )}
      <div
        className="absolute top-0 left-0 cursor-crosshair"
        style={{ width: pw, height: H, touchAction: 'pan-y' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          start.current = null
          setDrag(null)
          setHover(null)
        }}
        onPointerLeave={(e) => e.pointerType === 'mouse' && !start.current && setHover(null)}
      />
    </div>
  )
}

export interface Column {
  label: string
  value: number
  active?: boolean
  onClick?: () => void
}

/** Столбцы со штриховкой, как «Live Passenger Volume» на референсе; выделенный — оранжевый. */
export function HatchColumns({ columns, base, height = 128, highlight }: { columns: Column[]; base: number; height?: number; highlight: number }) {
  const max = Math.max(1, ...columns.map((c) => c.value))
  return (
    <div className="flex items-stretch gap-2">
      {columns.map((c, k) => {
        const hot = c.active || (!columns.some((x) => x.active) && k === highlight)
        return (
          <button
            key={c.label}
            onClick={c.onClick}
            disabled={!c.onClick}
            aria-pressed={c.onClick ? !!c.active : undefined}
            aria-label={`${c.label}: ${formatNumber(c.value)}`}
            className={`flex min-w-0 flex-1 flex-col rounded-2xl px-1 pt-1.5 pb-1 text-left transition-colors ${c.active ? 'bg-white/[0.07]' : ''} ${c.onClick ? 'active:bg-white/10' : 'cursor-default'}`}
          >
            <div className="num text-[17px] leading-none text-ink">{short(c.value)}</div>
            <div className={`mt-1 text-[10px] tabular-nums ${hot ? 'text-ink/80' : 'text-faint'}`}>{base ? `${Math.round((c.value / base) * 100)}%` : ' '}</div>
            <div className="mt-2 flex items-end" style={{ height }}>
              <div
                className="relative w-full max-w-[52px]"
                style={{
                  height: `${Math.max(c.value ? 4 : 0, (c.value / max) * 100)}%`,
                }}
              >
                <div className="ticks absolute inset-0 rounded-t-[4px]" style={{ color: hot ? HIGHLIGHT : 'rgba(255,255,255,0.22)' }} />
                <div
                  className="absolute inset-x-0 top-0 h-[2px] rounded-full"
                  style={{
                    background: hot ? HIGHLIGHT : 'rgba(255,255,255,0.7)',
                  }}
                />
              </div>
            </div>
            <div className="mt-1.5 truncate text-[11px] text-muted">{c.label}</div>
          </button>
        )
      })}
    </div>
  )
}
