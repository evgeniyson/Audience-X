import { useState } from 'react'
import { hashString } from '../../lib/text'

interface Props {
  name: string
  seed: string
  size?: number
  hasAvatar?: boolean
  ring?: string
  hue?: number
  /** Настоящее фото (если источник его отдаёт). При ошибке загрузки — градиент с инициалами. */
  src?: string
}

function initials(name: string): string {
  const parts = name
    .replace(/[^\p{L}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!parts.length) return '•'
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase()
}

/** Аватар без загрузки фото: градиент + инициалы. Пустой силуэт — если у профиля нет фото. */
export function Avatar({ name, seed, size = 44, hasAvatar = true, ring, hue, src }: Props) {
  const [failed, setFailed] = useState(false)
  const h = hue ?? hashString(seed) % 360
  const style: React.CSSProperties = {
    width: size,
    height: size,
    fontSize: size * 0.38,
    boxShadow: ring ? `0 0 0 2px var(--color-bg), 0 0 0 4px ${ring}` : undefined,
  }
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="shrink-0 rounded-full bg-[#2a2838] object-cover"
        style={style}
      />
    )
  }
  if (!hasAvatar) {
    return (
      <div className="relative flex shrink-0 items-end justify-center overflow-hidden rounded-full bg-[#2a2838]" style={style} aria-hidden>
        <div className="absolute top-[22%] h-[34%] w-[34%] rounded-full bg-[#4a475c]" />
        <div className="h-[34%] w-[66%] rounded-t-full bg-[#4a475c]" />
      </div>
    )
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full font-bold text-white/95 select-none"
      style={{
        ...style,
        background: `linear-gradient(135deg, hsl(${h} 70% 58%), hsl(${(h + 48) % 360} 65% 40%))`,
      }}
      aria-hidden
    >
      {initials(name)}
    </div>
  )
}
