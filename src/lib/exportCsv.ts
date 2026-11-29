import type { Follower } from '../types'

function esc(v: unknown): string {
  const s = v === undefined || v === null ? '' : String(v)
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV с BOM, чтобы Excel правильно открыл кириллицу. */
export function exportCsv(followers: readonly Follower[], indices: ArrayLike<number>, filename: string) {
  const header = ['username', 'full_name', 'gender', 'gender_confidence', 'first_name', 'age', 'age_source', 'city', 'private', 'followed_at', 'bio']
  const rows = [header.join(',')]
  for (let k = 0; k < indices.length; k++) {
    const f = followers[indices[k]]
    rows.push(
      [
        f.username,
        f.fullName,
        f.gender,
        f.gender === 'unknown' ? '' : f.genderConfidence.toFixed(2),
        f.firstName ?? '',
        f.age ?? '',
        f.ageSource ?? '',
        f.city ?? '',
        f.isPrivate ? 'yes' : 'no',
        f.followedAt ? new Date(f.followedAt).toISOString().slice(0, 10) : '',
        f.bio,
      ]
        .map(esc)
        .join(','),
    )
  }
  const blob = new Blob(['﻿' + rows.join('\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
