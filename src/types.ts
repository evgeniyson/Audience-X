export type Gender = 'female' | 'male' | 'unknown'

/** Откуда взялся возраст: из данных источника (CRM, импорт) или распознан в био. */
export type AgeSource = 'data' | 'bio'

/** Как определили пол. */
export type GenderSource = 'data' | 'first-name' | 'surname' | 'username' | 'none'

export type Platform = 'demo' | 'vk' | 'import'

export interface Account {
  platform: Platform
  username: string
  fullName: string
  category: string
  bio: string
  city: string
  followersCount: number
  followingCount: number
  postsCount: number
  isVerified: boolean
  /** Демо-аккаунт: подписчики сгенерированы, а не получены из реального источника. */
  isDemo: boolean
  /** Цвета градиента аватарки. */
  hue: number
  /** Аватар сообщества (для реальных источников). */
  photoUrl?: string
  /** Ссылка на страницу аккаунта/сообщества. */
  profileUrl?: string
  /** Id в источнике (например, числовой id сообщества VK). */
  sourceId?: string
  /** Сколько подписчиков реально можно загрузить (лимит приложения). */
  loadLimit?: number
}

/** Сырой профиль подписчика — то, что отдаёт источник данных. */
export interface RawFollower {
  id: string
  username: string
  fullName: string
  bio: string
  isPrivate: boolean
  isVerified: boolean
  hasAvatar: boolean
  city?: string
  /** Unix ms — когда подписался. */
  followedAt?: number
  /** Возраст, если источник его знает (CRM, анкета, импорт). */
  age?: number
  /** Пол, если источник его знает явно. */
  gender?: Gender
  followers?: number
  following?: number
  /** Настоящее фото профиля (для реальных источников). */
  photoUrl?: string
  /** Ссылка на профиль человека в источнике. */
  profileUrl?: string
}

/** Подписчик после обогащения: распознаны пол, имя, возраст, подготовлен поисковый индекс. */
export interface Follower extends RawFollower {
  index: number
  gender: Gender
  genderConfidence: number
  genderSource: GenderSource
  /** Каноническое имя (например «Екатерина» для «Катя», «katya_s»). */
  firstName?: string
  age?: number
  ageSource?: AgeSource
  /** Нормализованная (латиница, нижний регистр) строка для поиска. */
  searchKey: string
  /** Id канонического имени для быстрого фильтра по имени. */
  nameId?: number
}

export type SortKey = 'relevance' | 'name' | 'age-asc' | 'age-desc' | 'recent'

export interface Filters {
  query: string
  genders: Gender[]
  ageMin: number
  ageMax: number
  /** Показывать ли людей, у которых возраст неизвестен. */
  includeUnknownAge: boolean
  /** Id канонических имён (из словаря). Пусто — любые. */
  nameIds: number[]
  cities: string[]
  privacy: 'all' | 'public' | 'private'
  withAvatarOnly: boolean
  /** Подписался за последние N дней; 0 — без ограничений. */
  followedWithinDays: number
  sort: SortKey
}

export const AGE_MIN = 14
export const AGE_MAX = 70

export const DEFAULT_FILTERS: Filters = {
  query: '',
  genders: [],
  ageMin: AGE_MIN,
  ageMax: AGE_MAX,
  includeUnknownAge: true,
  nameIds: [],
  cities: [],
  privacy: 'all',
  withAvatarOnly: false,
  followedWithinDays: 0,
  sort: 'relevance',
}
