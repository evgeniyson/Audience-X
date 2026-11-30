import { AGE_MAX, AGE_MIN, type DeviceGroup, type Filters, type Follower } from '../types'

export const AGE_GROUPS: Array<[number, number, string]> = [
  [14, 17, 'до 18'],
  [18, 24, '18–24'],
  [25, 34, '25–34'],
  [35, 44, '35–44'],
  [45, 54, '45–54'],
  [55, AGE_MAX, '55+'],
]

/** Семейное положение VK (коды 1…8). */
export const RELATION_LABEL: Record<number, string> = {
  1: 'Не в отношениях',
  2: 'Встречается',
  3: 'Помолвлен(а)',
  4: 'В браке',
  5: 'Всё сложно',
  6: 'В активном поиске',
  7: 'Влюблён(а)',
  8: 'Гражданский брак',
}

export const DEVICE_LABEL: Record<DeviceGroup, string> = {
  ios: 'iPhone / iPad',
  android: 'Android',
  'mobile-web': 'Мобильный сайт',
  desktop: 'Компьютер',
}

export const DEVICES: DeviceGroup[] = ['ios', 'android', 'mobile-web', 'desktop']

export function displayName(f: Pick<Follower, 'fullName' | 'username'>): string {
  return f.fullName.trim() || f.username
}

export function activeFilterCount(f: Filters): number {
  let c = 0
  if (f.query.trim()) c++
  if (f.genders.length) c++
  if (f.ageMin > AGE_MIN || f.ageMax < AGE_MAX || !f.includeUnknownAge) c++
  if (f.nameIds.length) c++
  if (f.cities.length) c++
  if (f.countries.length) c++
  if (f.relations.length) c++
  if (f.devices.length) c++
  if (f.lastSeenWithinDays) c++
  if (f.occupations.length) c++
  if (f.birthdayWithinDays) c++
  if (f.minFollowers) c++
  if (f.privacy !== 'all') c++
  if (f.withAvatarOnly) c++
  if (f.followedWithinDays) c++
  c += f.overlaps.length
  const ex = f.exclude
  if (ex) c += [ex.nameIds, ex.cities, ex.countries, ex.relations, ex.devices, ex.occupations].filter((a) => a.length).length
  return c
}

const rtf = new Intl.RelativeTimeFormat('ru', { numeric: 'auto' })

/** «5 минут назад», «вчера», «3 месяца назад». */
export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.round((ms - now) / 1000)
  const a = Math.abs(s)
  if (a < 60) return 'только что'
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (a < 86_400) return rtf.format(Math.round(s / 3600), 'hour')
  if (a < 86_400 * 30) return rtf.format(Math.round(s / 86_400), 'day')
  if (a < 86_400 * 365) return rtf.format(Math.round(s / (86_400 * 30)), 'month')
  return rtf.format(Math.round(s / (86_400 * 365)), 'year')
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
export function formatBirthday(day: number, month: number): string {
  return `${day} ${MONTHS[month - 1]}`
}
