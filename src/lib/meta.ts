import type { AgeSource, Gender, GenderSource } from '../types'

export const GENDER_META: Record<Gender, { label: string; short: string; plural: string; color: string; glyph: string }> = {
  female: { label: 'Женский', short: 'Ж', plural: 'Женщины', color: '#e24d8b', glyph: '♀' },
  male: { label: 'Мужской', short: 'М', plural: 'Мужчины', color: '#338ced', glyph: '♂' },
  unknown: { label: 'Не определён', short: '?', plural: 'Не определён', color: '#d28e05', glyph: '?' },
}

export const GENDERS: Gender[] = ['female', 'male', 'unknown']

export const GENDER_SOURCE_LABEL: Record<GenderSource, string> = {
  data: 'указан в профиле или файле',
  'first-name': 'по имени в профиле',
  surname: 'по фамилии',
  username: 'по нику',
  none: 'не удалось определить',
}

export const AGE_SOURCE_LABEL: Record<AgeSource, string> = {
  data: 'из данных источника',
  bio: 'указан в био',
}

/** Одноцветная метрика (топ имён/городов) — светло-серый, чтобы не путать с цветами пола. */
export const SINGLE_SERIES = '#c7c9ce'
/** Выделение одного значения на графике (текущий период, пик). */
export const HIGHLIGHT = '#f2913d'
