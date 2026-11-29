import { useEffect, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Lock, Star } from 'lucide-react'
import type { Follower } from '../types'
import { Avatar } from './ui/Avatar'
import { GENDER_META } from '../lib/meta'
import { displayName } from '../lib/filter'
import { plural } from '../lib/text'

interface Props {
  followers: readonly Follower[]
  indices: Int32Array | number[]
  selected: number | null
  starred: Set<string>
  onSelect: (index: number) => void
  onStar: (username: string) => void
  empty?: React.ReactNode
}

function Row({ f, active, starred, onSelect, onStar }: { f: Follower; active: boolean; starred: boolean; onSelect: () => void; onStar: () => void }) {
  const g = GENDER_META[f.gender]
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect())}
      className={`group flex h-full cursor-pointer items-center gap-3 rounded-2xl px-3 transition-colors ${active ? 'bg-white/10' : 'hover:bg-white/[0.05]'}`}
    >
      <Avatar name={displayName(f)} seed={f.username} hasAvatar={f.hasAvatar} src={f.photoUrl} size={46} ring={g.color} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold text-ink">{f.username}</span>
          {f.isPrivate && <Lock className="h-3.5 w-3.5 shrink-0 text-faint" aria-label="Закрытый профиль" />}
        </div>
        <div className="truncate text-[13px] text-muted">{f.fullName || <span className="text-faint">без имени</span>}</div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs whitespace-nowrap text-faint">
          <span className="inline-flex shrink-0 items-center gap-1" style={{ color: g.color }}>
            <span aria-hidden>{g.glyph}</span>
            <span className="text-muted">{f.gender === 'unknown' ? 'пол ?' : g.label.toLowerCase()}</span>
          </span>
          <span>·</span>
          <span className="shrink-0 tabular-nums">{f.age !== undefined ? `${f.age} ${plural(f.age, ['год', 'года', 'лет'])}` : 'возраст ?'}</span>
          {f.city && (
            <>
              <span>·</span>
              <span className="min-w-0 truncate">{f.city}</span>
            </>
          )}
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

export function FollowerList({ followers, indices, selected, starred, onSelect, onStar, empty }: Props) {
  const parent = useRef<HTMLDivElement>(null)
  const v = useVirtualizer({
    count: indices.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 76,
    overscan: 8,
  })

  // При смене фильтра — наверх.
  useEffect(() => {
    parent.current?.scrollTo({ top: 0 })
  }, [indices])

  if (!indices.length) return <div className="flex flex-1 items-center justify-center p-6">{empty}</div>

  return (
    <div ref={parent} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-24 lg:pb-4">
      <div style={{ height: v.getTotalSize(), position: 'relative' }}>
        {v.getVirtualItems().map((item) => {
          const idx = indices[item.index]
          const f = followers[idx]
          return (
            <div key={f.id} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: item.size, transform: `translateY(${item.start}px)` }} className="py-0.5">
              <Row f={f} active={selected === idx} starred={starred.has(f.username)} onSelect={() => onSelect(idx)} onStar={() => onStar(f.username)} />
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
        <div key={i} className="flex h-[72px] items-center gap-3">
          <div className="shimmer h-[46px] w-[46px] rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="shimmer h-3.5 w-2/5 rounded" />
            <div className="shimmer h-3 w-3/5 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}
