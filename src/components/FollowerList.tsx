import { useEffect, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Lock, Star } from 'lucide-react'
import type { Follower } from '../types'
import { Avatar } from './ui/Avatar'
import { GENDER_META } from '../lib/meta'
import { displayName, timeAgo } from '../lib/filterUtils'
import { plural } from '../lib/text'
import { getRow, requestRows, useRowsVersion } from '../engine/rows'

interface Props {
  indices: Int32Array | number[]
  selected: number | null
  starred: Set<string>
  onSelect: (index: number) => void
  onStar: (username: string) => void
  empty?: React.ReactNode
}

const ONLINE_MS = 15 * 60_000

function Row({ f, active, starred, onSelect, onStar }: { f: Follower; active: boolean; starred: boolean; onSelect: () => void; onStar: () => void }) {
  const g = GENDER_META[f.gender]
  const online = f.lastSeen !== undefined && Date.now() - f.lastSeen < ONLINE_MS
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect())}
      className={`group flex h-full cursor-pointer items-center gap-3 rounded-2xl px-3 transition-colors ${active ? 'bg-white/10' : 'hover:bg-white/[0.05]'}`}
    >
      <div className="relative">
        <Avatar name={displayName(f)} seed={f.username} hasAvatar={f.hasAvatar} src={f.photoUrl} size={46} ring={g.color} />
        {online && <span className="absolute right-0 bottom-0 h-3.5 w-3.5 rounded-full border-2 border-bg bg-emerald-400" aria-label="в сети" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold text-ink">{f.fullName || f.username}</span>
          {f.isPrivate && <Lock className="h-3.5 w-3.5 shrink-0 text-faint" aria-label="Закрытый профиль" />}
        </div>
        <div className="truncate text-[13px] text-muted">
          {f.fullName ? `@${f.username}` : <span className="text-faint">без имени</span>}
          {f.occupation ? ` · ${f.occupation}` : ''}
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs whitespace-nowrap text-faint">
          <span className="inline-flex shrink-0 items-center gap-1" style={{ color: g.color }}>
            <span aria-hidden>{g.glyph}</span>
          </span>
          <span className="shrink-0 tabular-nums">{f.age !== undefined ? `${f.age} ${plural(f.age, ['год', 'года', 'лет'])}` : 'возраст ?'}</span>
          {f.city && (
            <>
              <span>·</span>
              <span className="min-w-0 truncate">{f.city}</span>
            </>
          )}
          {f.lastSeen !== undefined && !online && (
            <>
              <span>·</span>
              <span className="shrink-0">{timeAgo(f.lastSeen)}</span>
            </>
          )}
          {online && <span className="shrink-0 text-emerald-300">· в сети</span>}
        </div>
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation()
          onStar()
        }}
        aria-label={starred ? 'Убрать из отмеченных' : 'Отметить'}
        aria-pressed={starred}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${starred ? 'text-amber-300' : 'text-faint opacity-60 group-hover:opacity-100 hover:text-ink'}`}
      >
        <Star className="h-5 w-5" fill={starred ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
}

function RowSkeleton() {
  return (
    <div className="flex h-full items-center gap-3 px-3">
      <div className="shimmer h-[46px] w-[46px] rounded-full" />
      <div className="flex-1 space-y-2">
        <div className="shimmer h-3.5 w-2/5 rounded" />
        <div className="shimmer h-3 w-3/5 rounded" />
      </div>
    </div>
  )
}

export function FollowerList({ indices, selected, starred, onSelect, onStar, empty }: Props) {
  const parent = useRef<HTMLDivElement>(null)
  useRowsVersion()
  const v = useVirtualizer({
    count: indices.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 76,
    overscan: 10,
  })

  // При смене фильтра — наверх.
  const first = indices.length ? indices[0] : -1
  useEffect(() => {
    parent.current?.scrollTo({ top: 0 })
  }, [first, indices.length])

  const items = v.getVirtualItems()
  // Подгружаем строки, которых ещё нет в кеше (с запасом вперёд).
  useEffect(() => {
    if (!items.length) return
    const from = items[0].index
    const to = Math.min(indices.length, items[items.length - 1].index + 30)
    const need: number[] = []
    for (let k = from; k < to; k++) if (!getRow(indices[k])) need.push(indices[k])
    if (need.length) requestRows(need)
  })

  if (!indices.length) return <div className="flex flex-1 items-center justify-center p-6">{empty}</div>

  return (
    <div ref={parent} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-24 lg:pb-4">
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {items.map((item) => {
          const idx = indices[item.index]
          const f = getRow(idx)
          return (
            <div key={idx} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: item.size, transform: `translateY(${item.start}px)` }} className="py-0.5">
              {f ? <Row f={f} active={selected === idx} starred={starred.has(f.username)} onSelect={() => onSelect(idx)} onStar={() => onStar(f.username)} /> : <RowSkeleton />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ListSkeleton() {
  return (
    <div className="space-y-1 px-3 pt-2">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="h-[72px]">
          <RowSkeleton />
        </div>
      ))}
    </div>
  )
}
