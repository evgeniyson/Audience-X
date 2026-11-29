/**
 * Возраст в Instagram нигде не публикуется. Единственный честный способ узнать его
 * без внешних данных — когда человек сам написал его в био: «23 y.o.», «25 лет», «2001 г.р.».
 */
const PATTERNS: Array<{ re: RegExp; kind: 'age' | 'year' }> = [
  { re: /(?:^|[^\d])(\d{2})\s?(?:y\.?\s?o\.?|yo|years?\s?old)(?![a-z])/i, kind: 'age' },
  { re: /(?:^|[^\d])(\d{2})\s?(?:лет|года?)(?![а-я])/i, kind: 'age' },
  { re: /(?:^|[^\d])(19[4-9]\d|20[0-2]\d)\s?(?:г\.?\s?р\.?|года рождения)/i, kind: 'year' },
  { re: /(?:born|b\.)\s?(?:in\s)?(19[4-9]\d|20[0-2]\d)/i, kind: 'year' },
  { re: /🎂\s?(19[4-9]\d|20[0-2]\d)/u, kind: 'year' },
  { re: /🎂\s?(\d{2})(?!\d)/u, kind: 'age' },
]

export function parseAgeFromBio(bio: string, now = new Date()): number | undefined {
  if (!bio) return undefined
  for (const { re, kind } of PATTERNS) {
    const m = bio.match(re)
    if (!m) continue
    const n = Number(m[1])
    const age = kind === 'age' ? n : now.getFullYear() - n
    if (age >= 12 && age <= 90) return age
  }
  return undefined
}

/** Возраст из даты рождения / года рождения / числа — для импорта CSV. */
export function parseAgeValue(value: unknown, now = new Date()): number | undefined {
  if (value === null || value === undefined) return undefined
  const s = String(value).trim()
  if (!s) return undefined
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s)
    return n >= 10 && n <= 100 ? n : undefined
  }
  if (/^(19|20)\d{2}$/.test(s)) {
    const age = now.getFullYear() - Number(s)
    return age >= 10 && age <= 100 ? age : undefined
  }
  // ДД.ММ.ГГГГ или ГГГГ-ММ-ДД
  let y: number, mo: number, d: number
  const ru = s.match(/^(\d{1,2})[./-](\d{1,2})[./-]((?:19|20)\d{2})$/)
  const iso = s.match(/^((?:19|20)\d{2})-(\d{1,2})-(\d{1,2})/)
  if (ru) [d, mo, y] = [Number(ru[1]), Number(ru[2]), Number(ru[3])]
  else if (iso) [y, mo, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])]
  else return undefined
  let age = now.getFullYear() - y
  if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) age--
  return age >= 10 && age <= 100 ? age : undefined
}
