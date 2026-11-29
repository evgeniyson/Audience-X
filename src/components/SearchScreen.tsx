import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { ArrowRight, AtSign, FileUp, Filter, Info, Loader2, Search, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { DEMO_ACCOUNTS, demoAccountFor } from '../data/mock'
import { importFile } from '../data/importer'
import { useAudience } from '../store/useAudience'
import { fold, formatCompact } from '../lib/text'
import type { Account, Gender, RawFollower } from '../types'
import { AudienceStore } from '../engine/store'
import { computeColors, computeLayout } from '../engine/layout'
import { VkLogo, VkSearch } from './VkSearch'

const Galaxy = lazy(() => import('./three/Galaxy').then((m) => ({ default: m.Galaxy })))

/** Декоративная галактика на главном экране: несколько тысяч случайных «людей». */
function useBackgroundGalaxy(n: number) {
  return useMemo(() => {
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
    const raws: RawFollower[] = []
    for (let i = 0; i < n; i++) {
      const r = rnd()
      const gender: Gender = r < 0.55 ? 'female' : r < 0.92 ? 'male' : 'unknown'
      const age = rnd() < 0.8 ? Math.round(16 + Math.abs(rnd() + rnd() + rnd() - 1.2) * 18) : undefined
      raws.push({ id: String(i), username: '', fullName: '', bio: '', isPrivate: false, isVerified: false, hasAvatar: false, gender, age })
    }
    const store = new AudienceStore()
    store.append(raws)
    return { positions: computeLayout(store, 'galaxy').positions, colors: computeColors(store, 'gender').colors }
  }, [n])
}

function AccountRow({ a, onOpen, hint }: { a: Account; onOpen: () => void; hint?: string }) {
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.06]">
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
        style={{ background: `conic-gradient(from 200deg, hsl(${a.hue} 80% 60%), hsl(${(a.hue + 60) % 360} 75% 55%), hsl(${a.hue} 80% 60%))` }}
        aria-hidden
      >
        <div className="flex h-[38px] w-[38px] items-center justify-center rounded-full bg-panel-solid text-sm font-bold">{a.username[0]?.toUpperCase()}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold text-ink">@{a.username}</div>
        <div className="truncate text-[13px] text-muted">{hint ?? `${a.fullName} · ${a.category}`}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-sm font-bold text-ink tabular-nums">{formatCompact(a.followersCount)}</div>
        <div className="text-[11px] text-faint">подписчиков</div>
      </div>
    </button>
  )
}

export function SearchScreen() {
  const openAccount = useAudience((s) => s.openAccount)
  const openImported = useAudience((s) => s.openImported)
  const [tab, setTab] = useState<'vk' | 'demo'>('vk')
  const [q, setQ] = useState('')
  const [focused, setFocused] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const bg = useBackgroundGalaxy(5000)

  const clean = q.trim().replace(/^@/, '').toLowerCase()
  const matches = useMemo(() => {
    if (!clean) return DEMO_ACCOUNTS
    const k = fold(clean)
    return DEMO_ACCOUNTS.filter((a) => fold(a.username).includes(k) || fold(a.fullName).includes(k) || fold(a.category).includes(k))
  }, [clean])
  const exact = DEMO_ACCOUNTS.some((a) => a.username === clean)
  const validHandle = /^[a-z0-9._]{2,30}$/.test(clean)

  const onFile = async (file?: File) => {
    if (!file) return
    setImporting(true)
    setImportError(null)
    try {
      const { account, followers } = await importFile(file)
      openImported(account, followers)
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div className="relative min-h-dvh overflow-x-hidden">
      <div className="pointer-events-none fixed inset-0 opacity-70" aria-hidden>
        <Suspense fallback={null}>
          <Galaxy className="h-full w-full" positions={bg.positions} colors={bg.colors} interactive={false} autoRotateSpeed={0.25} />
        </Suspense>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(7,6,13,0.55)_55%,#07060d_100%)]" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-2xl flex-col px-4 pt-[max(env(safe-area-inset-top),40px)] pb-10 sm:pt-20">
        <div className="mb-8 text-center">
          <div className="glass mx-auto mb-5 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold text-muted">
            <Sparkles className="h-3.5 w-3.5 text-accent" /> ВКонтакте · импорт файлов · демо
          </div>
          <h1 className="text-5xl font-extrabold tracking-tight sm:text-6xl">
            <span className="text-gradient">Audience X</span>
          </h1>
          <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-muted sm:text-base">
            Найдите нужного человека среди тысяч подписчиков. Фильтруйте по полу, возрасту, имени и городу — и комбинируйте фильтры.
          </p>
        </div>

        <div className="glass mb-3 flex rounded-2xl p-1" role="tablist" aria-label="Источник">
          {(
            [
              ['vk', 'ВКонтакте'],
              ['demo', 'Демо'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition-colors ${tab === k ? 'bg-white/12 text-ink' : 'text-muted hover:text-ink'}`}
            >
              {k === 'vk' ? <VkLogo className="h-5 w-6 text-[9px]" /> : <Sparkles className="h-4 w-4 text-accent" />}
              {label}
            </button>
          ))}
        </div>

        {tab === 'vk' ? (
          <VkSearch />
        ) : (
        <div className="relative">
          <div className={`glass flex h-14 items-center gap-2 rounded-2xl px-4 transition-shadow ${focused ? 'shadow-[0_0_0_2px_var(--color-accent),0_20px_60px_-20px_rgba(152,135,239,0.6)]' : ''}`}>
            <AtSign className="h-5 w-5 shrink-0 text-faint" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 150)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !clean) return
                if (exact || matches.length) openAccount(matches.find((a) => a.username === clean) ?? matches[0])
                else if (validHandle) openAccount(demoAccountFor(clean))
              }}
              placeholder="Аккаунт, например cofecafe"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-faint"
              aria-label="Найти аккаунт"
            />
            <Search className="h-5 w-5 shrink-0 text-faint" />
          </div>

          <div className="glass mt-2 overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between px-4 pt-3 pb-1 text-[11px] font-bold tracking-wider text-faint uppercase">
              <span>{clean ? 'Результаты' : 'Демо-аккаунты'}</span>
              <span className="normal-case">данные сгенерированы</span>
            </div>
            {matches.map((a) => (
              <AccountRow key={a.username} a={a} onOpen={() => openAccount(a)} />
            ))}
            {clean && !exact && validHandle && (
              <AccountRow a={demoAccountFor(clean)} onOpen={() => openAccount(demoAccountFor(clean))} hint="Показать демо-аудиторию для этого ника" />
            )}
            {clean && !matches.length && !validHandle && <div className="px-4 py-4 text-sm text-muted">Ник может содержать латиницу, цифры, точку и подчёркивание.</div>}
          </div>
        </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void onFile(e.dataTransfer.files[0])
            }}
            className="glass group flex items-start gap-3 rounded-2xl p-4 text-left transition-colors hover:border-line-strong"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/20 text-accent">
              {importing ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileUp className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[15px] font-semibold text-ink">
                Загрузить свой список <ArrowRight className="h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
              <div className="mt-0.5 text-[13px] leading-snug text-muted">CSV или JSON: выгрузка Instagram (followers_1.json), CRM, программа лояльности.</div>
            </div>
          </button>
          <input ref={fileRef} type="file" accept=".csv,.json,.txt,text/csv,application/json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />

          <div className="glass flex items-start gap-3 rounded-2xl p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="text-[13px] leading-snug text-muted">
              <div className="text-[15px] font-semibold text-ink">Всё считается на устройстве</div>
              Загруженные файлы никуда не отправляются — фильтрация идёт прямо в браузере.
            </div>
          </div>
        </div>
        {importError && <div className="mt-3 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{importError}</div>}

        <div className="mt-8 grid grid-cols-3 gap-2 text-center">
          {[
            [AtSign, 'Найдите аккаунт'],
            [Filter, 'Настройте фильтры'],
            [Users, 'Найдите человека'],
          ].map(([Icon, label], i) => {
            const I = Icon as typeof AtSign
            return (
              <div key={i} className="glass rounded-2xl px-2 py-4">
                <I className="mx-auto mb-2 h-5 w-5 text-accent" />
                <div className="text-xs font-semibold text-ink sm:text-sm">{label as string}</div>
              </div>
            )
          })}
        </div>

        <details className="glass group mt-4 rounded-2xl p-4 text-sm text-muted">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-ink">
            <Info className="h-4 w-4 text-accent" /> Откуда берутся данные
          </summary>
          <div className="mt-3 space-y-2 leading-relaxed">
            <p>
              <b className="text-ink">ВКонтакте.</b> Настоящие участники открытых сообществ и подписчики открытых страниц — через официальный VK API. Пол, дата рождения и город
              берутся из профилей; кто скрыл их настройками приватности, остаётся «не указан» (пол тогда определяется по имени).
            </p>
            <p>
              <b className="text-ink">Импорт.</b> Свой список можно загрузить файлом: выгрузка Instagram (followers_1.json), CRM, программа лояльности.
            </p>
            <p>
              <b className="text-ink">Демо.</b> Вымышленные аккаунты — чтобы посмотреть, как всё работает, без подключения.
            </p>
            <p>
              <b className="text-ink">Instagram.</b> Официальный API не отдаёт списки подписчиков чужих аккаунтов, а сбор парсингом нарушает правила Instagram, поэтому напрямую он
              не подключается — только через импорт выгрузки своего аккаунта.
            </p>
          </div>
        </details>
      </div>
    </div>
  )
}
