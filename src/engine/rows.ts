/**
 * Кеш строк для интерфейса: список, карточка и подсказки в 3D запрашивают у воркера
 * только тех людей, которых сейчас видно.
 */
import { useSyncExternalStore } from 'react'
import type { Follower } from '../types'
import { call } from './client'

let cache = new Map<number, Follower>()
let version = 0
let session = 0
const listeners = new Set<() => void>()
let queued = new Set<number>()
let scheduled = false
const inflight = new Set<number>()

function notify() {
  version++
  for (const l of listeners) l()
}

export function getRow(i: number): Follower | undefined {
  return cache.get(i)
}

/** Запросить строки (пачкой в следующем микротаске). */
export function requestRows(indices: Iterable<number>) {
  for (const i of indices) if (!cache.has(i) && !inflight.has(i)) queued.add(i)
  if (scheduled || !queued.size) return
  scheduled = true
  queueMicrotask(async () => {
    scheduled = false
    const batch = [...queued]
    queued = new Set()
    for (const i of batch) inflight.add(i)
    const mySession = session
    try {
      const rows = await call('rows', { indices: batch })
      if (mySession !== session) return
      for (const r of rows) cache.set(r.index, r)
      notify()
    } finally {
      for (const i of batch) inflight.delete(i)
    }
  })
}

export function clearRows() {
  cache = new Map()
  session++
  inflight.clear()
  queued.clear()
  notify()
}

export function useRowsVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => version,
  )
}

/** Одна строка с автозапросом. */
export function useRow(i: number | null | undefined): Follower | undefined {
  useRowsVersion()
  if (i === null || i === undefined || i < 0) return undefined
  const r = cache.get(i)
  if (!r) requestRows([i])
  return r
}
