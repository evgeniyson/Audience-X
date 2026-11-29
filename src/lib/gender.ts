import { NAME_BY_ID, lookupName, lookupNamePrefix } from '../data/names'
import type { Gender, GenderSource } from '../types'
import { fold, translit } from './text'

export interface GenderGuess {
  gender: Gender
  confidence: number
  source: GenderSource
  nameId?: number
}

// Работают и для обычного транслита (skaya, skiy), и для «сложенного» (skaia, ski).
const FEMALE_SURNAME = /(ova|eva|iova|ina|yna|skaya|skaia|aya|aia)$/
const MALE_SURNAME = /(ov|ev|in|yn|skiy|skii|sky|ski)$/
/** Слова, которые выглядят как фамилии, но ими не являются. */
const NOT_SURNAMES = new Set(['coffee', 'latin', 'berlin', 'cousin', 'vegan', 'dragon', 'cabin', 'origin', 'login', 'admin', 'design', 'marketing', 'kitchen'])

/** Слова в нижнем регистре в транслите, без цифр и символов. */
function rawTokens(s: string): string[] {
  return translit(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z]+/)
    .filter((t) => t.length > 1)
}

interface Evidence {
  sign: 1 | -1 // 1 — женский, -1 — мужской
  weight: number
  source: GenderSource
}

function namesGender(ids: number[]): Gender {
  const genders = new Set(ids.map((id) => NAME_BY_ID.get(id)!.gender))
  return genders.size === 1 ? [...genders][0] : 'unknown'
}

function surnameEvidence(token: string): Evidence | undefined {
  if (token.length < 5 || NOT_SURNAMES.has(token)) return undefined
  if (FEMALE_SURNAME.test(token)) return { sign: 1, weight: 0.7, source: 'surname' }
  if (MALE_SURNAME.test(token)) return { sign: -1, weight: 0.65, source: 'surname' }
  return undefined
}

/**
 * Определяет пол по имени профиля и нику.
 * Порядок доверия: имя в «Имени профиля» → имя в нике → фамилия → окончание русского имени.
 * Никаких фото и биометрии — только текст, который человек сам указал публично.
 */
export function guessGender(fullName: string, username: string): GenderGuess {
  const evidence: Evidence[] = []
  let nameIds: number[] | undefined
  let nameFromFull = false

  const fullTokens = rawTokens(fullName)
  for (const t of fullTokens) {
    const ids = lookupName(fold(t))
    if (ids) {
      if (!nameIds) {
        nameIds = ids
        nameFromFull = true
      }
      const g = namesGender(ids)
      if (g !== 'unknown') evidence.push({ sign: g === 'female' ? 1 : -1, weight: 0.95, source: 'first-name' })
      continue
    }
    const s = surnameEvidence(t)
    if (s) evidence.push(s)
  }

  const userTokens = rawTokens(username)
  for (const t of userTokens) {
    const folded = fold(t)
    const ids = lookupName(folded)
    if (ids) {
      if (!nameIds) nameIds = ids
      const g = namesGender(ids)
      if (g !== 'unknown') evidence.push({ sign: g === 'female' ? 1 : -1, weight: 0.85, source: 'username' })
      continue
    }
    const prefix = lookupNamePrefix(folded)
    if (prefix && folded.length - prefix.length >= 4) {
      if (!nameIds) nameIds = prefix.ids
      const g = namesGender(prefix.ids)
      if (g !== 'unknown') evidence.push({ sign: g === 'female' ? 1 : -1, weight: 0.75, source: 'username' })
      const rest = folded.slice(prefix.length)
      const s = surnameEvidence(rest)
      if (s) evidence.push({ ...s, weight: s.weight * 0.9 })
      continue
    }
    const s = surnameEvidence(t)
    if (s) evidence.push({ ...s, weight: s.weight * 0.9 })
  }

  // Последний шанс: незнакомое русское имя, написанное кириллицей с заглавной буквы.
  if (evidence.length === 0) {
    const first = fullName.trim().split(/\s+/)[0] ?? ''
    if (/^[А-ЯЁ][а-яё]{2,}$/.test(first)) {
      const last = first.at(-1)!
      const maleExceptions = /^(Никита|Илья|Кузьма|Фома|Лука|Савва|Данила|Гаврила|Миша|Саша|Женя|Валя)$/
      if (/[ая]/.test(last) && !maleExceptions.test(first)) evidence.push({ sign: 1, weight: 0.55, source: 'first-name' })
      else if (/[бвгджзклмнпрстфхцчшщ]/.test(last)) evidence.push({ sign: -1, weight: 0.5, source: 'first-name' })
    }
  }

  let score = 0
  let best: Evidence | undefined
  for (const e of evidence) {
    score += e.sign * e.weight
    if (!best || e.weight > best.weight) best = e
  }

  let gender: Gender = 'unknown'
  if (score >= 0.45) gender = 'female'
  else if (score <= -0.45) gender = 'male'

  // Неоднозначное имя (Саша, Женя) уточняем полом, найденным по фамилии.
  let nameId: number | undefined
  if (nameIds) {
    const matching = nameIds.filter((id) => gender === 'unknown' || NAME_BY_ID.get(id)!.gender === gender)
    nameId = matching.length === 1 ? matching[0] : nameIds.length === 1 ? nameIds[0] : undefined
  }

  if (gender === 'unknown' || !best) {
    return { gender: 'unknown', confidence: 0, source: 'none', nameId }
  }

  const agreeing = evidence.filter((e) => e.sign === (gender === 'female' ? 1 : -1))
  const disagreeing = evidence.length - agreeing.length
  const confidence = Math.min(0.99, best.weight + 0.03 * (agreeing.length - 1) - 0.2 * disagreeing)
  const source = nameFromFull && best.source === 'first-name' ? 'first-name' : best.source
  return { gender, confidence: Math.max(0.5, confidence), source, nameId }
}
