/**
 * Нормализация текста для поиска «как человек»:
 *  - кириллица → латиница (Катя → katya),
 *  - затем «складывание» вариантов транслита (katya / katia, dmitriy / dmitry,
 *    xenia / ksenia, julia / yulia, mikhail / mihail, anna / ana).
 * Обе стороны сравнения (запрос и профиль) приводятся к одному ключу.
 */

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y',
  ь: '', э: 'e', ю: 'yu', я: 'ya',
  // украинский / белорусский
  і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ў: 'u',
}

/** Стандартная транслитерация (для генерации ников и отображения). */
export function translit(input: string): string {
  let out = ''
  for (const ch of input.toLowerCase()) {
    const t = CYR[ch]
    out += t === undefined ? ch : t
  }
  return out
}

const FOLD_RULES: Array<[RegExp, string]> = [
  [/x/g, 'ks'],
  [/w/g, 'v'],
  [/shch|sch/g, 'sh'],
  [/kh/g, 'h'],
  [/ph/g, 'f'],
  [/tz/g, 'ts'],
  [/iya/g, 'ia'],
  [/ya/g, 'ia'],
  [/yu/g, 'iu'],
  [/yo/g, 'io'],
  [/\bye/g, 'e'],
  [/iy|ii|yi/g, 'i'],
  [/y/g, 'i'],
  [/j/g, 'i'],
  [/([a-z])\1+/g, '$1'],
]

/** Убирает диакритику и всё, кроме букв/цифр, приводит варианты транслита к одному виду. */
export function fold(input: string): string {
  let s = translit(input)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  for (const [re, to] of FOLD_RULES) s = s.replace(re, to)
  return s
}

/** Разбивает строку на слова-токены (буквенные), уже сложенные через fold. */
export function tokens(input: string): string[] {
  return fold(input.replace(/[._\-\d]+/g, ' '))
    .split(' ')
    .filter((t) => t.length > 0)
}

const HAS_CYRILLIC = /[а-яё]/i
export function hasCyrillic(s: string): boolean {
  return HAS_CYRILLIC.test(s)
}

/** Склонение: plural(21, ['год','года','лет']) → «год». */
export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return forms[2]
  if (b > 1 && b < 5) return forms[1]
  if (b === 1) return forms[0]
  return forms[2]
}

const nf = new Intl.NumberFormat('ru-RU')
export function formatNumber(n: number): string {
  return nf.format(n)
}

export function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace('.', ',')} млн`
  if (n >= 10_000) return `${Math.round(n / 1000)} тыс.`
  if (n >= 1_000) return `${(n / 1000).toFixed(1).replace('.', ',')} тыс.`
  return String(n)
}

/** Быстрый детерминированный хэш строки (FNV-1a). */
export function hashString(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}
