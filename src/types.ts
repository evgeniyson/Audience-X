export type Gender = 'female' | 'male' | 'unknown'

/** Откуда взялся возраст: из данных источника (CRM, импорт, VK) или распознан в био. */
export type AgeSource = 'data' | 'bio'

/** Как определили пол. */
export type GenderSource = 'data' | 'first-name' | 'surname' | 'username' | 'none'

export type Platform = 'demo' | 'vk' | 'import'

/** С какого устройства человек заходил последний раз. */
export type DeviceGroup = 'ios' | 'android' | 'mobile-web' | 'desktop'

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
  /** Id в источнике, например `group:123` или `user:1`. */
  sourceId?: string
  /** Сколько подписчиков максимум можно загрузить (лимит сервера). */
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
  country?: string
  /** Unix ms — когда подписался. */
  followedAt?: number
  /** Возраст, если источник его знает (CRM, анкета, VK). */
  age?: number
  /** Пол, если источник его знает явно. */
  gender?: Gender
  followers?: number
  following?: number
  /** Настоящее фото профиля (для реальных источников). */
  photoUrl?: string
  /** Ссылка на профиль человека в источнике. */
  profileUrl?: string
  /** Числовой id VK — для пересечения сообществ. */
  vkId?: number
  /** Семейное положение VK: 1…8. */
  relation?: number
  /** Unix ms — когда был(а) в сети последний раз. */
  lastSeen?: number
  device?: DeviceGroup
  /** Место работы или учёбы. */
  occupation?: string
  occupationType?: 'work' | 'school' | 'university'
  /** День и месяц рождения (известны, даже если год скрыт). */
  birthDay?: number
  birthMonth?: number
}

/** Подписчик после обогащения: распознаны пол, имя, возраст. */
export interface Follower extends RawFollower {
  index: number
  gender: Gender
  genderConfidence: number
  genderSource: GenderSource
  /** Каноническое имя (например «Екатерина» для «Катя», «katya_s»). */
  firstName?: string
  nameId?: number
  age?: number
  ageSource?: AgeSource
  /** Нормализованная строка для поиска (заполняется в движке). */
  searchKey?: string
}

export type SortKey = 'relevance' | 'name' | 'age-asc' | 'age-desc' | 'recent' | 'online' | 'popular'

/** Пересечение с другим сообществом: «тоже состоят» или «не состоят». */
export interface Overlap {
  sourceId: string
  title: string
  mode: 'in' | 'out'
}

/** Исключения: «кроме Москвы», «кроме Android» и т. п. */
export interface ExcludeFilters {
  nameIds: number[]
  cities: string[]
  countries: string[]
  relations: number[]
  devices: DeviceGroup[]
  occupations: string[]
}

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
  countries: string[]
  relations: number[]
  devices: DeviceGroup[]
  /** Был(а) в сети за последние N дней; 0 — неважно. */
  lastSeenWithinDays: number
  occupations: string[]
  /** День рождения в ближайшие N дней; 0 — неважно. */
  birthdayWithinDays: number
  /** Минимум подписчиков у самого человека; 0 — неважно. */
  minFollowers: number
  privacy: 'all' | 'public' | 'private'
  withAvatarOnly: boolean
  /** Подписался за последние N дней; 0 — без ограничений. */
  followedWithinDays: number
  overlaps: Overlap[]
  exclude: ExcludeFilters
  sort: SortKey
}

export const EMPTY_EXCLUDE: ExcludeFilters = { nameIds: [], cities: [], countries: [], relations: [], devices: [], occupations: [] }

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
  countries: [],
  relations: [],
  devices: [],
  lastSeenWithinDays: 0,
  occupations: [],
  birthdayWithinDays: 0,
  minFollowers: 0,
  privacy: 'all',
  withAvatarOnly: false,
  followedWithinDays: 0,
  overlaps: [],
  exclude: EMPTY_EXCLUDE,
  sort: 'relevance',
}

/** По каким признакам раскладывать аудиторию на пузыри. */
export type BubbleDim = 'gender' | 'age' | 'city' | 'device' | 'activity' | 'relation' | 'occupation' | 'country'
/** Чем раскрашивать точки-людей внутри пузырей. */
export type DotColor = 'mono' | 'gender' | 'age' | 'city' | 'activity'
