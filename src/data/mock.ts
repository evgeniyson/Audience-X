import type { Account, DeviceGroup, Gender, RawFollower } from '../types'
import { Rng } from '../lib/rng'
import { hashString, plural, translit } from '../lib/text'
import { EN_SURNAMES, NAMES, SURNAMES, feminineSurname, type NameEntry } from './names'

/**
 * ДЕМО-источник. Генерирует правдоподобную, но полностью вымышленную аудиторию.
 * Детерминирован: один и тот же @username всегда даёт одних и тех же «людей».
 */

export const DEMO_ACCOUNTS: Account[] = [
  {
    username: 'cofecafe',
    fullName: 'Cofe Cafe ☕️ Кофейня',
    category: 'Кофейня',
    bio: 'Спешелти-кофе и десерты · Москва, Покровка 12 · каждый день 8:00–22:00',
    city: 'Москва',
    followersCount: 20000,
    followingCount: 312,
    postsCount: 846,
    isVerified: false,
    isDemo: true,
    platform: 'demo',
    hue: 28,
  },
  {
    username: 'coffee_lab_msk',
    fullName: 'Coffee Lab',
    category: 'Обжарщик кофе',
    bio: 'Обжариваем зерно с 2016 · доставка по Москве',
    city: 'Москва',
    followersCount: 12800,
    followingCount: 140,
    postsCount: 1204,
    isVerified: true,
    isDemo: true,
    platform: 'demo',
    hue: 18,
  },
  {
    username: 'cofecafe.spb',
    fullName: 'Cofe Cafe Петербург',
    category: 'Кофейня',
    bio: 'Та самая кофейня — теперь на Рубинштейна',
    city: 'Санкт-Петербург',
    followersCount: 6400,
    followingCount: 98,
    postsCount: 233,
    isVerified: false,
    isDemo: true,
    platform: 'demo',
    hue: 36,
  },
  {
    username: 'urban.fitness',
    fullName: 'Urban Fitness Club',
    category: 'Фитнес-клуб',
    bio: 'Тренажёрный зал, йога и бокс · Казань',
    city: 'Казань',
    followersCount: 15200,
    followingCount: 410,
    postsCount: 1530,
    isVerified: false,
    isDemo: true,
    platform: 'demo',
    hue: 200,
  },
  {
    username: 'bookbar.spb',
    fullName: 'Книжный бар «Полка»',
    category: 'Книжный магазин',
    bio: 'Книги, вино и лекции по четвергам',
    city: 'Санкт-Петербург',
    followersCount: 4800,
    followingCount: 520,
    postsCount: 690,
    isVerified: false,
    isDemo: true,
    platform: 'demo',
    hue: 140,
  },
  {
    username: 'moscow.afisha',
    fullName: 'Афиша Москвы · куда сходить',
    category: 'Городской паблик',
    bio: 'Концерты, выставки, бары и кофейни — каждый день',
    city: 'Москва',
    followersCount: 240000,
    followingCount: 12,
    postsCount: 15400,
    isVerified: true,
    isDemo: true,
    platform: 'demo',
    hue: 265,
  },
  {
    username: 'flower.lab',
    fullName: 'Flower Lab · цветы',
    category: 'Цветочная мастерская',
    bio: 'Букеты за 60 минут по Екатеринбургу',
    city: 'Екатеринбург',
    followersCount: 7300,
    followingCount: 210,
    postsCount: 980,
    isVerified: false,
    isDemo: true,
    platform: 'demo',
    hue: 320,
  },
]

const CITIES = ['Москва', 'Санкт-Петербург', 'Казань', 'Екатеринбург', 'Новосибирск', 'Краснодар', 'Сочи', 'Нижний Новгород', 'Самара', 'Ростов-на-Дону', 'Тбилиси', 'Ереван', 'Минск', 'Алматы']

const BIO_COMMON = [
  '☕️ coffee lover', 'travel ✈️ food 🍜', 'Живу в моменте ✨', 'photo 📸', 'IT · frontend', 'Маркетолог',
  'SMM | контент', 'Йога и кофе 🧘', 'Книги, кофе, котики', 'Бегаю марафоны 🏃', 'UX/UI designer', 'Музыка — это всё',
  'Москва ⇄ Питер', 'Пишу тексты', 'Product manager', 'Люблю горы ⛰', 'Фотограф · съёмки', 'Архитектор',
  'Повар 👨‍🍳', 'Врач', 'Юрист', 'Предприниматель', 'Работаю в банке', 'Учусь жить медленно', '',
  '', '', '', '', '',
]
const BIO_F = ['Мама двух сорванцов', 'Студентка', 'Визажист 💄', 'Бариста ☕️', 'Мастер маникюра', 'Дизайнер интерьеров', 'Стилист', 'Танцую 💃']
const BIO_M = ['Папа', 'Студент', 'Бариста ☕️', 'Разработчик', 'Футбол ⚽️', 'Механик', 'Бизнес', 'Велосипед 🚴']

const NICK_ACCOUNTS: Array<[string, string]> = [
  ['coffee.addict', 'Coffee Addict'], ['moscow_vibes', 'Moscow Vibes'], ['latte.art.daily', 'Latte Art'],
  ['foodie_msk', 'Foodie'], ['nail.studio.888', 'Nail Studio 💅'], ['urban_sketcher', ''], ['the_dreamer', '✨'],
  ['sunny_day', 'sunny'], ['bookworm.club', 'Book Club'], ['travel.bug', ''], ['cats_and_coffee', 'Cats & Coffee'],
  ['street.photo', 'Street Photo'], ['hello.world', ''], ['night_owl', '🦉'], ['retro.wave', 'Retro'],
  ['brunch.time', 'Brunch Time'], ['vinyl.lover', ''], ['plants.mom', '🌿'], ['espresso.shot', 'Espresso'],
]

const COUNTRY_BY_CITY: Record<string, string> = { Тбилиси: 'Грузия', Ереван: 'Армения', Минск: 'Беларусь', Алматы: 'Казахстан' }

const WORK = ['Яндекс', 'Сбер', 'Т-Банк', 'VK', 'Ozon', 'Wildberries', 'МТС', 'Авито', 'Kaspersky', 'Аэрофлот', 'Фриланс', 'Своё дело', 'Школа №57', 'Больница №1', 'Кофейня Cofe Cafe']
const UNIVERSITIES = ['МГУ', 'ВШЭ', 'МФТИ', 'СПбГУ', 'РУДН', 'МГИМО', 'Бауманка', 'РАНХиГС', 'КФУ', 'УрФУ']
const DEVICES: Array<[DeviceGroup, number]> = [['android', 0.46], ['ios', 0.34], ['mobile-web', 0.06], ['desktop', 0.14]]

/** Дополнительные «профильные» поля, как во ВКонтакте: устройство, визит, работа/учёба, семейное положение, ДР. */
function extras(rng: Rng, now: number, age: number | undefined, kind: Gender) {
  const daysAgo = rng.chance(0.35) ? rng.next() * 1 : rng.chance(0.6) ? rng.next() * 30 : rng.next() * 700
  const lastSeen = rng.chance(0.92) ? now - Math.round(daysAgo * 86_400_000) : undefined
  const device = lastSeen ? rng.weighted(DEVICES, ([, w]) => w)[0] : undefined
  let occupation: string | undefined
  let occupationType: RawFollower['occupationType']
  if (kind !== 'unknown' && rng.chance(0.32)) {
    const student = age !== undefined && age < 23 ? rng.chance(0.75) : rng.chance(0.1)
    occupation = student ? rng.pick(UNIVERSITIES) : rng.pick(WORK)
    occupationType = student ? 'university' : 'work'
  }
  let relation: number | undefined
  if (kind !== 'unknown' && rng.chance(0.38)) {
    const young = age !== undefined && age < 25
    relation = rng.weighted([1, 2, 3, 4, 5, 6, 7, 8], (r) => ({ 1: young ? 5 : 3, 2: 3, 3: 0.6, 4: young ? 1 : 5, 5: 1, 6: 1.5, 7: 1, 8: 1 })[r] ?? 1)
  }
  const bd = kind !== 'unknown' && rng.chance(0.85) ? { birthDay: rng.int(1, 28), birthMonth: rng.int(1, 12) } : {}
  return { lastSeen, device, occupation, occupationType, relation, ...bd }
}

const EMOJI = ['🌸', '✨', '☕️', '🌿', '🤍', '🦋', '🌙', '🔥', '⚡️', '🎧']

const ruFemale = NAMES.filter((n) => n.origin === 'ru' && n.gender === 'female')
const ruMale = NAMES.filter((n) => n.origin === 'ru' && n.gender === 'male')
const enFemale = NAMES.filter((n) => n.origin === 'en' && n.gender === 'female')
const enMale = NAMES.filter((n) => n.origin === 'en' && n.gender === 'male')

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function slug(s: string): string {
  return translit(s).replace(/[^a-z]/g, '')
}

function makeUsername(rng: Rng, first: string, last: string, age: number): string {
  const f = slug(first)
  const l = slug(last)
  const year = String(new Date().getFullYear() - age)
  const yy = year.slice(2)
  const n = rng.int(1, 999)
  switch (rng.int(0, 9)) {
    case 0: return `${f}_${l}`
    case 1: return `${f}.${l}`
    case 2: return `${f}${l}${yy}`
    case 3: return `${l}_${f[0]}`
    case 4: return `${f[0]}.${l}`
    case 5: return `${f}_${n}`
    case 6: return `${f}${l}`
    case 7: return `${f}.${l.slice(0, 1)}_${yy}`
    case 8: return `its_${f}`
    default: return `${l}.${f}${rng.chance(0.5) ? year : ''}`
  }
}

function ageBioSnippet(rng: Rng, age: number): string {
  const year = new Date().getFullYear() - age
  switch (rng.int(0, 3)) {
    case 0: return `${age} y.o.`
    case 1: return `${age} ${plural(age, ['год', 'года', 'лет'])}`
    case 2: return `${year} г.р.`
    default: return `🎂 ${year}`
  }
}

function sampleAge(rng: Rng, profile: AudienceProfile): number {
  const young = rng.chance(profile.youngShare)
  const a = young ? rng.normal(profile.youngMean, 5.5) : rng.normal(profile.olderMean, 9)
  return Math.max(14, Math.min(70, Math.round(a)))
}

interface AudienceProfile {
  femaleShare: number
  maleShare: number
  youngShare: number
  youngMean: number
  olderMean: number
  homeCity: string
}

function profileFor(account: Account, rng: Rng): AudienceProfile {
  const presets: Record<string, Partial<AudienceProfile>> = {
    'Фитнес-клуб': { femaleShare: 0.48, maleShare: 0.45, youngMean: 26, olderMean: 37 },
    'Цветочная мастерская': { femaleShare: 0.7, maleShare: 0.23, youngMean: 28, olderMean: 41 },
    'Книжный магазин': { femaleShare: 0.62, maleShare: 0.31, youngMean: 27, olderMean: 42 },
  }
  const p = presets[account.category] ?? {}
  return {
    femaleShare: p.femaleShare ?? 0.56 + rng.next() * 0.06,
    maleShare: p.maleShare ?? 0.35 + rng.next() * 0.04,
    youngShare: p.youngShare ?? 0.72,
    youngMean: p.youngMean ?? 25,
    olderMean: p.olderMean ?? 39,
    homeCity: account.city || 'Москва',
  }
}

function generateOne(rng: Rng, i: number, profile: AudienceProfile, now: number, used: Set<string>): RawFollower {
  const r = rng.next()
  const kind: Gender = r < profile.femaleShare ? 'female' : r < profile.femaleShare + profile.maleShare ? 'male' : 'unknown'
  const city = rng.chance(0.08)
    ? undefined
    : rng.chance(0.68)
      ? profile.homeCity
      : rng.pick(CITIES)
  const daysAgo = Math.floor((1 - Math.sqrt(rng.next())) * 365 * 3)
  const followedAt = now - daysAgo * 86_400_000 - rng.int(0, 86_399) * 1000
  const followers = Math.round(Math.exp(rng.normal(5.4, 1.2)))
  const following = Math.round(Math.exp(rng.normal(5.9, 0.8)))
  const base = {
    id: `f${i}`,
    isPrivate: rng.chance(0.36),
    isVerified: rng.chance(0.003),
    hasAvatar: rng.chance(0.88),
    city,
    country: city ? (COUNTRY_BY_CITY[city] ?? 'Россия') : undefined,
    followedAt,
    followers,
    following,
  }

  if (kind === 'unknown') {
    const [nick, title] = rng.pick(NICK_ACCOUNTS)
    let username = rng.chance(0.6) ? `${nick}${rng.int(1, 99)}` : nick
    while (used.has(username)) username = `${nick}_${rng.int(100, 9999)}`
    used.add(username)
    const bio = rng.pick(BIO_COMMON)
    const nickAge = rng.chance(0.15) ? sampleAge(rng, profile) : undefined
    return { ...base, username, fullName: title, bio, age: nickAge, ...extras(rng, now, nickAge, 'unknown') }
  }

  const foreign = rng.chance(0.05)
  const entry: NameEntry = foreign
    ? rng.weighted(kind === 'female' ? enFemale : enMale, (n) => n.weight)
    : rng.weighted(kind === 'female' ? ruFemale : ruMale, (n) => n.weight)
  const maleSurname = foreign ? rng.pick(EN_SURNAMES) : rng.pick(SURNAMES)
  const surname = kind === 'female' && !foreign ? feminineSurname(maleSurname) : maleSurname
  const age = sampleAge(rng, profile)

  // Как человек подписан в профиле: полное имя, уменьшительное, латиница, с эмодзи или вообще пусто.
  const dim = entry.diminutives.length ? rng.pick(entry.diminutives.slice(0, 2)) : entry.canonical
  const latinFirst = entry.latin.length ? rng.pick(entry.latin.slice(0, 3)) : slug(entry.canonical)
  let fullName: string
  const style = rng.next()
  if (foreign) fullName = `${entry.canonical} ${surname}`
  else if (style < 0.4) fullName = `${entry.canonical} ${surname}`
  else if (style < 0.55) fullName = rng.chance(0.5) ? dim : entry.canonical
  else if (style < 0.7) fullName = `${cap(latinFirst)} ${cap(slug(surname))}`
  else if (style < 0.8) fullName = `${rng.chance(0.5) ? dim : entry.canonical} ${rng.pick(EMOJI)}`
  else if (style < 0.9) fullName = `${dim} ${surname.charAt(0)}.`
  else fullName = ''

  const firstForNick = rng.chance(0.5) && entry.latin.length ? rng.pick(entry.latin) : rng.chance(0.4) ? dim : entry.canonical
  let username = makeUsername(rng, firstForNick, surname, age).toLowerCase()
  while (used.has(username)) username = `${username}${rng.int(1, 99)}`
  used.add(username)

  // Возраст: часть «знает» источник (как CRM/анкета), часть люди пишут в био, остальное неизвестно.
  const ageRoll = rng.next()
  const ageKnown = ageRoll < 0.5
  const ageInBio = !ageKnown && ageRoll < 0.64

  let bio = rng.chance(0.25) ? rng.pick(kind === 'female' ? BIO_F : BIO_M) : rng.pick(BIO_COMMON)
  if (ageInBio) bio = bio ? `${bio} · ${ageBioSnippet(rng, age)}` : ageBioSnippet(rng, age)
  if (city && bio && rng.chance(0.15)) bio += ` · ${city}`

  return { ...base, username, fullName, bio, age: ageKnown ? age : undefined, ...extras(rng, now, age, kind) }
}

export function demoAccountFor(username: string): Account {
  const clean = username.replace(/^@/, '').trim().toLowerCase()
  const known = DEMO_ACCOUNTS.find((a) => a.username === clean)
  if (known) return known
  const rng = new Rng(hashString(clean))
  return {
    username: clean,
    fullName: clean.replace(/[._]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    category: 'Аккаунт',
    bio: 'Демо-профиль: подписчики сгенерированы для показа возможностей',
    city: 'Москва',
    followersCount: Math.round(1500 + rng.next() * 28000),
    followingCount: rng.int(50, 900),
    postsCount: rng.int(20, 1500),
    isVerified: false,
    isDemo: true,
    platform: 'demo',
    hue: rng.int(0, 360),
  }
}

/** Генерирует подписчиков порциями — так интерфейс показывает прогресс и не подвисает. */
export async function* generateFollowers(account: Account, chunk = 2000, signal?: AbortSignal, delayMs = 70, limit = 300_000): AsyncGenerator<RawFollower[]> {
  const rng = new Rng(hashString(account.username) ^ 0x9e3779b9)
  const profile = profileFor(account, rng)
  const total = Math.min(account.followersCount, limit)
  const now = Date.now()
  const used = new Set<string>()
  for (let start = 0; start < total; start += chunk) {
    if (signal?.aborted) return
    const batch: RawFollower[] = []
    const end = Math.min(total, start + chunk)
    for (let i = start; i < end; i++) batch.push(generateOne(rng, i, profile, now, used))
    yield batch
    // Имитация сетевой подгрузки страницами.
    await new Promise((r) => setTimeout(r, delayMs))
  }
}
