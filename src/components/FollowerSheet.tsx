import { AnimatePresence, motion } from 'motion/react'
import { Copy, ExternalLink, Lock, Star, X, BadgeCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Account, Follower } from '../types'
import { Avatar } from './ui/Avatar'
import { AGE_SOURCE_LABEL, GENDER_META, GENDER_SOURCE_LABEL } from '../lib/meta'
import { formatCompact, plural } from '../lib/text'
import { displayName } from '../lib/filter'

interface Props {
  follower: Follower | null
  account?: Account
  starred: boolean
  onClose: () => void
  onStar: () => void
}

const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 last:border-b-0">
      <div className="text-sm text-muted">{label}</div>
      <div className="text-right text-sm text-ink">{children}</div>
    </div>
  )
}

export function FollowerSheet({ follower, account, starred, onClose, onStar }: Props) {
  const [copied, setCopied] = useState(false)
  useEffect(() => setCopied(false), [follower?.id])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <AnimatePresence>
      {follower && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal
            aria-label={`Профиль ${follower.username}`}
            className="relative max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border border-line bg-panel-solid pb-[max(env(safe-area-inset-bottom),16px)] shadow-2xl sm:max-w-md sm:rounded-3xl"
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, info) => info.offset.y > 120 && onClose()}
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
            <button onClick={onClose} className="absolute top-3 right-3 rounded-full p-2 text-muted hover:bg-white/10 hover:text-ink" aria-label="Закрыть">
              <X className="h-5 w-5" />
            </button>

            <div className="flex flex-col items-center px-6 pt-6 pb-4 text-center">
              <Avatar name={displayName(follower)} seed={follower.username} hasAvatar={follower.hasAvatar} src={follower.photoUrl} size={92} ring={GENDER_META[follower.gender].color} />
              <div className="mt-4 flex items-center gap-1.5 text-xl font-bold text-ink">
                {follower.username}
                {follower.isVerified && <BadgeCheck className="h-5 w-5 text-male" />}
                {follower.isPrivate && <Lock className="h-4 w-4 text-faint" />}
              </div>
              <div className="text-[15px] text-muted">{follower.fullName || 'Имя не указано'}</div>
              {follower.bio && <p className="mt-3 max-w-sm text-sm leading-relaxed whitespace-pre-line text-ink/90">{follower.bio}</p>}
              {(follower.followers !== undefined || follower.following !== undefined) && (
                <div className="mt-4 flex gap-6 text-sm">
                  {follower.followers !== undefined && (
                    <div>
                      <div className="font-bold text-ink tabular-nums">{formatCompact(follower.followers)}</div>
                      <div className="text-xs text-muted">подписчиков</div>
                    </div>
                  )}
                  {follower.following !== undefined && (
                    <div>
                      <div className="font-bold text-ink tabular-nums">{formatCompact(follower.following)}</div>
                      <div className="text-xs text-muted">подписок</div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mx-4 rounded-2xl border border-line bg-white/[0.03] px-4">
              <Row label="Пол">
                <span className="font-semibold" style={{ color: GENDER_META[follower.gender].color }}>
                  {GENDER_META[follower.gender].glyph} {GENDER_META[follower.gender].label}
                </span>
                <div className="text-xs text-faint">
                  {follower.genderSource === 'data' && account?.platform === 'vk' ? 'указан в профиле VK' : GENDER_SOURCE_LABEL[follower.genderSource]}
                  {follower.gender !== 'unknown' && follower.genderSource !== 'data' && ` · уверенность ${Math.round(follower.genderConfidence * 100)}%`}
                </div>
              </Row>
              <Row label="Имя">{follower.firstName ?? <span className="text-faint">не распознано</span>}</Row>
              <Row label="Возраст">
                {follower.age !== undefined ? (
                  <>
                    {follower.age} {plural(follower.age, ['год', 'года', 'лет'])}
                    <div className="text-xs text-faint">{follower.ageSource === 'data' && account?.platform === 'vk' ? 'по дате рождения в профиле' : follower.ageSource && AGE_SOURCE_LABEL[follower.ageSource]}</div>
                  </>
                ) : (
                  <span className="text-faint">не указан</span>
                )}
              </Row>
              {follower.city && <Row label="Город">{follower.city}</Row>}
              {follower.followedAt && <Row label="Подписан(а) с">{dateFmt.format(follower.followedAt)}</Row>}
            </div>

            <div className="grid grid-cols-2 gap-2 px-4 pt-4">
              <button
                onClick={onStar}
                className={`flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-semibold ${starred ? 'border-amber-300/60 bg-amber-300/15 text-amber-200' : 'border-line text-ink hover:bg-white/5'}`}
              >
                <Star className="h-4 w-4" fill={starred ? 'currentColor' : 'none'} />
                {starred ? 'Отмечен' : 'Отметить'}
              </button>
              <button
                onClick={() => {
                  void navigator.clipboard?.writeText(follower.profileUrl ?? follower.username).then(() => setCopied(true))
                }}
                className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold text-ink hover:bg-white/5"
              >
                <Copy className="h-4 w-4" /> {copied ? 'Скопировано' : account?.platform === 'vk' ? 'Копировать ссылку' : 'Копировать ник'}
              </button>
              {account?.isDemo ? (
                <div className="col-span-2 rounded-xl bg-white/[0.04] px-3 py-2.5 text-center text-xs text-faint">
                  Это вымышленный демо-профиль — ссылки нет, чтобы не вести на страницы реальных людей.
                </div>
              ) : (
                <a
                  href={follower.profileUrl ?? `https://instagram.com/${encodeURIComponent(follower.username)}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`col-span-2 flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-bold text-white ${account?.platform === 'vk' ? 'bg-[#0077ff] hover:bg-[#0069e0]' : 'brand-gradient'}`}
                >
                  <ExternalLink className="h-4 w-4" /> {account?.platform === 'vk' ? 'Открыть профиль ВКонтакте' : 'Открыть профиль в Instagram'}
                </a>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
