import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRight, BadgeCheck, Clock, Loader2, Search, Users, X } from 'lucide-react'
import type { Account } from '../types'
import { resolveVk, vkAvailable, type VkResolved } from '../data/vk'
import { useAudience } from '../store/useAudience'
import { formatCompact, formatNumber, plural } from '../lib/text'

const RECENT_KEY = 'audiencex:vk:recent'

function loadRecent(): Account[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as Account[]
  } catch {
    return []
  }
}

function saveRecent(a: Account) {
  try {
    const next = [a, ...loadRecent().filter((x) => x.sourceId !== a.sourceId)].slice(0, 5)
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    /* не критично */
  }
}

export function VkLogo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center justify-center rounded-lg bg-[#0077ff] font-extrabold text-white ${className}`} aria-hidden>
      VK
    </span>
  )
}

function CommunityPhoto({ a, size = 56 }: { a: Account; size?: number }) {
  if (a.photoUrl) return <img src={a.photoUrl} alt="" referrerPolicy="no-referrer" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  return (
    <div className="flex shrink-0 items-center justify-center rounded-full bg-[#0077ff]/30 font-bold" style={{ width: size, height: size }}>
      {a.fullName.slice(0, 1)}
    </div>
  )
}

type State = { status: 'idle' } | { status: 'loading' } | { status: 'done'; result: VkResolved } | { status: 'error'; error: string }

export function VkSearch() {
  const openAccount = useAudience((s) => s.openAccount)
  const [q, setQ] = useState('')
  const [state, setState] = useState<State>({ status: 'idle' })
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [recent, setRecent] = useState<Account[]>(loadRecent)

  useEffect(() => {
    void vkAvailable().then(setConfigured)
  }, [])

  useEffect(() => {
    const s = q.trim()
    if (s.length < 2 || configured === false) {
      setState({ status: 'idle' })
      return
    }
    const ctl = new AbortController()
    const t = setTimeout(async () => {
      setState({ status: 'loading' })
      try {
        setState({ status: 'done', result: await resolveVk(s, ctl.signal) })
      } catch (e) {
        if (!ctl.signal.aborted) setState({ status: 'error', error: e instanceof Error ? e.message : String(e) })
      }
    }, 550)
    return () => {
      clearTimeout(t)
      ctl.abort()
    }
  }, [q, configured])

  const open = (a: Account) => {
    saveRecent(a)
    setRecent(loadRecent())
    openAccount(a)
  }

  return (
    <div>
      <div className="glass flex h-14 items-center gap-3 rounded-2xl px-3 focus-within:shadow-[0_0_0_2px_#0077ff,0_20px_60px_-20px_rgba(0,119,255,0.6)]">
        <VkLogo className="h-8 w-8 shrink-0 text-[11px]" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && state.status === 'done' && state.result.available) open(state.result.account)
          }}
          placeholder="vk.com/… или короткое имя"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          inputMode="url"
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-faint"
          aria-label="Ссылка на сообщество или страницу ВКонтакте"
        />
        {q ? (
          <button onClick={() => setQ('')} className="rounded-full p-1.5 text-faint hover:text-ink" aria-label="Очистить">
            <X className="h-4 w-4" />
          </button>
        ) : (
          <Search className="h-5 w-5 shrink-0 text-faint" />
        )}
      </div>

      {configured === false && (
        <div className="mt-2 flex gap-3 rounded-2xl border border-unknown/40 bg-unknown/10 px-4 py-3 text-sm text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            ВКонтакте ещё не подключён на сервере: не задан ключ <code className="rounded bg-black/30 px-1">VK_TOKEN</code>. Пока можно посмотреть демо или загрузить файл.
          </div>
        </div>
      )}

      <div className="mt-2" aria-live="polite">
        {state.status === 'loading' && (
          <div className="glass flex items-center gap-3 rounded-2xl p-4 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Ищу во ВКонтакте…
          </div>
        )}

        {state.status === 'error' && (
          <div className="glass flex items-start gap-3 rounded-2xl p-4 text-sm text-muted">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-unknown" />
            {state.error}
          </div>
        )}

        {state.status === 'done' && (
          <div className="glass overflow-hidden rounded-2xl">
            <div className="flex items-center gap-3 p-4">
              <CommunityPhoto a={state.result.account} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[16px] font-bold text-ink">{state.result.account.fullName}</span>
                  {state.result.account.isVerified && <BadgeCheck className="h-4 w-4 shrink-0 text-[#4a9dff]" />}
                </div>
                <div className="truncate text-[13px] text-muted">
                  vk.com/{state.result.account.username} · {state.result.account.category}
                  {state.result.account.city ? ` · ${state.result.account.city}` : ''}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink">
                  <Users className="h-3.5 w-3.5 text-faint" />
                  <span className="font-semibold tabular-nums">{formatNumber(state.result.account.followersCount)}</span>
                  <span className="text-muted">
                    {state.result.account.sourceId?.startsWith('user:')
                      ? plural(state.result.account.followersCount, ['подписчик', 'подписчика', 'подписчиков'])
                      : plural(state.result.account.followersCount, ['участник', 'участника', 'участников'])}
                  </span>
                </div>
              </div>
            </div>
            {state.result.available ? (
              <div className="border-t border-line p-3">
                <button
                  onClick={() => open(state.result.account)}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0077ff] text-[15px] font-bold text-white hover:bg-[#0069e0]"
                >
                  Показать подписчиков <ArrowRight className="h-4 w-4" />
                </button>
                {state.result.account.loadLimit && state.result.account.followersCount > state.result.account.loadLimit && (
                  <p className="mt-2 text-center text-xs text-faint">
                    Загрузим первые {formatCompact(state.result.account.loadLimit)} — больше телефон не потянет.
                  </p>
                )}
              </div>
            ) : (
              <div className="flex gap-2 border-t border-line px-4 py-3 text-sm text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-unknown" />
                {state.result.reason ?? 'Подписчики недоступны.'}
              </div>
            )}
          </div>
        )}

        {state.status === 'idle' && recent.length > 0 && (
          <div className="glass overflow-hidden rounded-2xl">
            <div className="flex items-center gap-1.5 px-4 pt-3 pb-1 text-[11px] font-bold tracking-wider text-faint uppercase">
              <Clock className="h-3 w-3" /> Недавние
            </div>
            {recent.map((a) => (
              <button key={a.sourceId} onClick={() => open(a)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.06]">
                <CommunityPhoto a={a} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold text-ink">{a.fullName}</div>
                  <div className="truncate text-[13px] text-muted">vk.com/{a.username}</div>
                </div>
                <div className="text-sm font-bold text-ink tabular-nums">{formatCompact(a.followersCount)}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="mt-3 px-1 text-[13px] leading-relaxed text-muted">
        Вставьте ссылку на <b className="text-ink">открытое сообщество</b> или <b className="text-ink">личную страницу</b>. Пол, возраст и город берутся прямо из профилей VK
        (если человек их не скрыл). Данные загружаются только в ваш браузер и нигде не сохраняются.
      </p>
    </div>
  )
}
