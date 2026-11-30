import { AnimatePresence, motion } from 'motion/react'
import { BadgeCheck, Copy, ExternalLink, Loader2, Lock, Star, Users, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Account, Follower } from '../types'
import { Avatar } from './ui/Avatar'
import { AGE_SOURCE_LABEL, GENDER_META, GENDER_SOURCE_LABEL } from '../lib/meta'
import { formatCompact, plural } from '../lib/text'
import { DEVICE_LABEL, displayName, formatBirthday, RELATION_LABEL, timeAgo } from '../lib/filterUtils'
import { useRow } from '../engine/rows'

interface Props {
  index: number | null
  account?: Account
  starred: Set<string>
  onClose: () => void
  onStar: (username: string) => void
  onSimilar?: (f: Follower) => void
}

const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
const OCC_LABEL = { work: 'Работа', school: 'Школа', university: 'Учёба' } as const

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 last:border-b-0">
      <div className="shrink-0 text-sm text-muted">{label}</div>
      <div className="min-w-0 text-right text-sm text-ink">{children}</div>
    </div>
  )
}

export function FollowerSheet({ index, account, starred, onClose, onStar, onSimilar }: Props) {
  const follower = useRow(index)
  const [copied, setCopied] = useState(false)
  useEffect(() => setCopied(false), [index])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const isVk = account?.platform === 'vk'
  const isStarred = follower ? starred.has(follower.username) : false

  return (
    <AnimatePresence>
      {index !== null && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/40 lg:bg-transparent" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal
            aria-label={follower ? `Профиль ${follower.username}` : 'Профиль'}
            className="relative max-h-[64dvh] w-full overflow-y-auto rounded-t-3xl border border-line bg-panel-solid pb-[max(env(safe-area-inset-bottom),16px)] shadow-2xl sm:max-w-lg lg:max-h-none lg:w-[460px] lg:max-w-none lg:rounded-none lg:border-y-0 lg:border-r-0 xl:w-[480px]"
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
            <button onClick={onClose} className="absolute top-3 right-3 z-10 rounded-full p-2 text-muted hover:bg-white/10 hover:text-ink" aria-label="Закрыть">
              <X className="h-5 w-5" />
            </button>

            {!follower ? (
              <div className="flex h-64 items-center justify-center text-muted">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : (
              <>
                <div className="flex flex-col items-center px-6 pt-6 pb-4 text-center">
                  <Avatar name={displayName(follower)} seed={follower.username} hasAvatar={follower.hasAvatar} src={follower.photoUrl} size={92} ring={GENDER_META[follower.gender].color} />
                  <div className="mt-4 flex items-center gap-1.5 text-xl font-bold text-ink">
                    {follower.fullName || follower.username}
                    {follower.isVerified && <BadgeCheck className="h-5 w-5 text-male" />}
                    {follower.isPrivate && <Lock className="h-4 w-4 text-faint" />}
                  </div>
                  <div className="text-[15px] text-muted">@{follower.username}</div>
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
                      {follower.genderSource === 'data' && isVk ? 'указан в профиле VK' : GENDER_SOURCE_LABEL[follower.genderSource]}
                      {follower.gender !== 'unknown' && follower.genderSource !== 'data' && ` · уверенность ${Math.round(follower.genderConfidence * 100)}%`}
                    </div>
                  </Row>
                  <Row label="Имя">{follower.firstName ?? <span className="text-faint">не распознано</span>}</Row>
                  <Row label="Возраст">
                    {follower.age !== undefined ? (
                      <>
                        {follower.age} {plural(follower.age, ['год', 'года', 'лет'])}
                        <div className="text-xs text-faint">{follower.ageSource === 'data' && isVk ? 'по дате рождения в профиле' : follower.ageSource && AGE_SOURCE_LABEL[follower.ageSource]}</div>
                      </>
                    ) : (
                      <span className="text-faint">не указан</span>
                    )}
                  </Row>
                  {follower.birthMonth && follower.birthDay && <Row label="День рождения">{formatBirthday(follower.birthDay, follower.birthMonth)}</Row>}
                  {(follower.city || follower.country) && <Row label="Город">{[follower.city, follower.country].filter(Boolean).join(', ')}</Row>}
                  {follower.lastSeen !== undefined && (
                    <Row label="Был(а) в сети">
                      {Date.now() - follower.lastSeen < 15 * 60_000 ? <span className="font-semibold text-emerald-300">в сети</span> : timeAgo(follower.lastSeen)}
                      {follower.device && <div className="text-xs text-faint">{DEVICE_LABEL[follower.device]}</div>}
                    </Row>
                  )}
                  {follower.relation && <Row label="Семейное положение">{RELATION_LABEL[follower.relation]}</Row>}
                  {follower.occupation && <Row label={follower.occupationType ? OCC_LABEL[follower.occupationType] : 'Работа / учёба'}>{follower.occupation}</Row>}
                  {follower.followedAt && <Row label="Подписан(а) с">{dateFmt.format(follower.followedAt)}</Row>}
                </div>

                <div className="grid grid-cols-2 gap-2 px-4 pt-4">
                  <button
                    onClick={() => onStar(follower.username)}
                    className={`flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-semibold ${isStarred ? 'border-amber-300/60 bg-amber-300/15 text-amber-200' : 'border-line text-ink hover:bg-white/5'}`}
                  >
                    <Star className="h-4 w-4" fill={isStarred ? 'currentColor' : 'none'} />
                    {isStarred ? 'Отмечен' : 'Отметить'}
                  </button>
                  <button
                    onClick={() => void navigator.clipboard?.writeText(follower.profileUrl ?? follower.username).then(() => setCopied(true))}
                    className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold text-ink hover:bg-white/5"
                  >
                    <Copy className="h-4 w-4" /> {copied ? 'Скопировано' : isVk ? 'Копировать ссылку' : 'Копировать ник'}
                  </button>
                  {onSimilar && (
                    <button
                      onClick={() => onSimilar(follower)}
                      className="col-span-2 flex h-12 items-center justify-center gap-2 rounded-xl border border-accent/50 bg-accent/10 text-sm font-semibold text-ink hover:bg-accent/20"
                      title="Тот же пол, возраст ±3 года и тот же город"
                    >
                      <Users className="h-4 w-4" /> Показать похожих людей
                    </button>
                  )}
                  {account?.isDemo ? (
                    <div className="col-span-2 rounded-xl bg-white/[0.04] px-3 py-2.5 text-center text-xs text-faint">
                      Это вымышленный демо-профиль — ссылки нет, чтобы не вести на страницы реальных людей.
                    </div>
                  ) : (
                    <a
                      href={follower.profileUrl ?? `https://instagram.com/${encodeURIComponent(follower.username)}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      className={`col-span-2 flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-bold text-white ${isVk ? 'bg-[#0077ff] hover:bg-[#0069e0]' : 'brand-gradient'}`}
                    >
                      <ExternalLink className="h-4 w-4" /> {isVk ? 'Открыть профиль ВКонтакте' : 'Открыть профиль в Instagram'}
                    </a>
                  )}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
