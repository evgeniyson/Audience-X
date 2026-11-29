import { fold } from '../lib/text'

/**
 * Словарь имён: каноническое имя → пол, популярность и все формы,
 * в которых оно встречается в профилях (уменьшительные, транслит).
 * Используется для: определения пола, фильтра «по имени» и умного поиска
 * («Катя» находит «Екатерина», «katya_s», «Kate»).
 */
type Def = [canonical: string, gender: 'f' | 'm', weight: number, forms: string]

const RU_FEMALE: Def[] = [
  ['Анастасия', 'f', 10, 'Настя, Настёна, Стася, Nastya, Nastia, Anastasia, Anastasiya'],
  ['Мария', 'f', 10, 'Маша, Маруся, Машенька, Masha, Maria, Mariya, Marie'],
  ['Анна', 'f', 9, 'Аня, Анюта, Нюта, Anya, Anna, Ann, Ania'],
  ['Екатерина', 'f', 9, 'Катя, Катюша, Катерина, Кэт, Katya, Katia, Kate, Katerina, Ekaterina, Yekaterina, Kat'],
  ['Дарья', 'f', 8, 'Даша, Дашенька, Dasha, Daria, Darya, Dariya'],
  ['Полина', 'f', 7, 'Поля, Polina, Polya'],
  ['Елизавета', 'f', 7, 'Лиза, Лизавета, Liza, Lisa, Elizaveta'],
  ['Виктория', 'f', 7, 'Вика, Vika, Viktoria, Victoria, Viktoriya'],
  ['Алина', 'f', 6, 'Аля, Alina'],
  ['Ксения', 'f', 6, 'Ксюша, Ксю, Ksusha, Ksenia, Kseniya, Xenia, Ksu'],
  ['Елена', 'f', 6, 'Лена, Леночка, Lena, Elena, Yelena'],
  ['Юлия', 'f', 6, 'Юля, Юленька, Yulia, Yuliya, Julia, Julie, Yulya'],
  ['Софья', 'f', 6, 'София, Соня, Sonya, Sofia, Sophia, Sofya, Sophie'],
  ['Ольга', 'f', 5, 'Оля, Olya, Olga'],
  ['Алёна', 'f', 5, 'Алена, Alena, Alyona'],
  ['Татьяна', 'f', 5, 'Таня, Tanya, Tatiana, Tatyana'],
  ['Наталья', 'f', 5, 'Наталия, Наташа, Natasha, Natalia, Natalya'],
  ['Ирина', 'f', 5, 'Ира, Ирочка, Ira, Irina'],
  ['Александра', 'f', 5, 'Саша, Сашенька, Шура, Sasha, Alexandra, Aleksandra, Sandra'],
  ['Светлана', 'f', 4, 'Света, Sveta, Svetlana'],
  ['Марина', 'f', 4, 'Marina'],
  ['Валерия', 'f', 4, 'Лера, Lera, Valeria, Valeriya'],
  ['Вероника', 'f', 4, 'Ника, Nika, Veronika, Veronica'],
  ['Кристина', 'f', 4, 'Kristina, Christina'],
  ['Диана', 'f', 4, 'Diana'],
  ['Арина', 'f', 4, 'Arina'],
  ['Алиса', 'f', 4, 'Alisa, Alice'],
  ['Евгения', 'f', 3, 'Женя, Zhenya, Evgenia, Evgeniya, Eugenia'],
  ['Яна', 'f', 3, 'Yana'],
  ['Карина', 'f', 3, 'Karina'],
  ['Милана', 'f', 3, 'Milana'],
  ['Ангелина', 'f', 3, 'Геля, Angelina'],
  ['Ульяна', 'f', 3, 'Уля, Ulyana, Uliana'],
  ['Варвара', 'f', 3, 'Варя, Varya, Varvara'],
  ['Маргарита', 'f', 3, 'Рита, Марго, Rita, Margo, Margarita'],
  ['Людмила', 'f', 2, 'Люда, Мила, Lyuda, Mila, Lyudmila'],
  ['Надежда', 'f', 2, 'Надя, Nadya, Nadezhda'],
  ['Валентина', 'f', 2, 'Валя, Valya, Valentina'],
  ['Вера', 'f', 2, 'Vera'],
  ['Любовь', 'f', 2, 'Люба, Lyuba'],
  ['Василиса', 'f', 2, 'Vasilisa'],
  ['Таисия', 'f', 2, 'Тая, Taya, Taisia'],
  ['Эвелина', 'f', 2, 'Evelina'],
  ['Регина', 'f', 2, 'Regina'],
  ['Камила', 'f', 2, 'Камилла, Kamila, Kamilla'],
  ['Оксана', 'f', 2, 'Oksana'],
  ['Злата', 'f', 1, 'Zlata'],
  ['Галина', 'f', 1, 'Галя, Galya, Galina'],
]

const RU_MALE: Def[] = [
  ['Александр', 'm', 10, 'Саша, Шура, Санёк, Саня, Sasha, Sanya, Alexander, Aleksandr, Alexandr, Alex'],
  ['Дмитрий', 'm', 9, 'Дима, Митя, Dima, Dmitry, Dmitriy, Dmitrii'],
  ['Максим', 'm', 9, 'Макс, Max, Maxim, Maksim'],
  ['Иван', 'm', 8, 'Ваня, Vanya, Ivan'],
  ['Артём', 'm', 8, 'Артем, Тёма, Artem, Artyom, Tema'],
  ['Михаил', 'm', 7, 'Миша, Misha, Mikhail, Mihail'],
  ['Никита', 'm', 7, 'Nikita'],
  ['Даниил', 'm', 6, 'Данила, Даня, Danya, Daniil, Danila, Danil'],
  ['Кирилл', 'm', 6, 'Kirill'],
  ['Андрей', 'm', 6, 'Андрюша, Andrey, Andrei'],
  ['Алексей', 'm', 6, 'Лёша, Леша, Lesha, Alexey, Aleksey, Alexei'],
  ['Илья', 'm', 6, 'Ilya, Ilia'],
  ['Сергей', 'm', 6, 'Серёжа, Серега, Sergey, Sergei, Serega'],
  ['Егор', 'm', 5, 'Egor, Yegor'],
  ['Роман', 'm', 5, 'Рома, Roma, Roman'],
  ['Владимир', 'm', 4, 'Вова, Володя, Vova, Vladimir'],
  ['Николай', 'm', 4, 'Коля, Kolya, Nikolay, Nikolai'],
  ['Евгений', 'm', 4, 'Женя, Zhenya, Evgeny, Evgeniy, Eugene'],
  ['Павел', 'm', 4, 'Паша, Pasha, Pavel'],
  ['Денис', 'm', 4, 'Denis'],
  ['Антон', 'm', 4, 'Anton'],
  ['Матвей', 'm', 4, 'Matvey, Matvei'],
  ['Тимур', 'm', 3, 'Timur'],
  ['Марк', 'm', 3, 'Mark'],
  ['Лев', 'm', 3, 'Лёва, Lev, Leva'],
  ['Владислав', 'm', 3, 'Влад, Vlad, Vladislav'],
  ['Ярослав', 'm', 3, 'Ярик, Yaroslav'],
  ['Вячеслав', 'm', 2, 'Слава, Slava, Vyacheslav'],
  ['Олег', 'm', 3, 'Oleg'],
  ['Игорь', 'm', 3, 'Igor'],
  ['Константин', 'm', 3, 'Костя, Kostya, Konstantin'],
  ['Арсений', 'm', 3, 'Сеня, Arseny, Arseniy, Senya'],
  ['Тимофей', 'm', 3, 'Тима, Tima, Timofey'],
  ['Георгий', 'm', 2, 'Гоша, Жора, Gosha, Georgy'],
  ['Фёдор', 'm', 2, 'Федор, Федя, Fedor, Fyodor, Fedya'],
  ['Степан', 'm', 2, 'Стёпа, Stepan, Styopa'],
  ['Глеб', 'm', 2, 'Gleb'],
  ['Виктор', 'm', 2, 'Витя, Vitya, Viktor'],
  ['Юрий', 'm', 2, 'Юра, Yura, Yuri, Yuriy'],
  ['Руслан', 'm', 2, 'Ruslan'],
  ['Григорий', 'm', 1, 'Гриша, Grisha, Grigory'],
  ['Василий', 'm', 1, 'Вася, Vasya, Vasiliy'],
  ['Пётр', 'm', 1, 'Петр, Петя, Petya, Pyotr, Petr'],
  ['Валентин', 'm', 1, 'Валя, Valentin'],
]

const EN_FEMALE: Def[] = [
  ['Emma', 'f', 3, ''], ['Olivia', 'f', 3, 'Liv'], ['Emily', 'f', 2, ''], ['Jessica', 'f', 2, 'Jess'],
  ['Sarah', 'f', 2, ''], ['Hannah', 'f', 2, ''], ['Chloe', 'f', 2, ''], ['Grace', 'f', 2, ''],
  ['Lily', 'f', 2, ''], ['Amelia', 'f', 2, ''], ['Mia', 'f', 2, ''], ['Isabella', 'f', 2, 'Bella'],
  ['Charlotte', 'f', 2, ''], ['Lucy', 'f', 2, ''], ['Laura', 'f', 2, ''], ['Jennifer', 'f', 1, 'Jenny'],
  ['Elizabeth', 'f', 1, 'Beth'], ['Rachel', 'f', 1, ''], ['Megan', 'f', 1, ''], ['Natalie', 'f', 1, ''],
]

const EN_MALE: Def[] = [
  ['James', 'm', 3, ''], ['John', 'm', 3, 'Johnny'], ['Michael', 'm', 3, 'Mike'], ['David', 'm', 3, ''],
  ['Daniel', 'm', 2, 'Dan'], ['Thomas', 'm', 2, 'Tom'], ['William', 'm', 2, 'Will'], ['Oliver', 'm', 2, 'Ollie'],
  ['Jack', 'm', 2, ''], ['Harry', 'm', 2, ''], ['George', 'm', 2, ''], ['Noah', 'm', 2, ''],
  ['Liam', 'm', 2, ''], ['Ethan', 'm', 2, ''], ['Lucas', 'm', 2, ''], ['Ryan', 'm', 2, ''],
  ['Adam', 'm', 2, ''], ['Christopher', 'm', 1, 'Chris'], ['Matthew', 'm', 1, 'Matt'], ['Robert', 'm', 1, 'Rob'],
]

export interface NameEntry {
  id: number
  canonical: string
  gender: 'female' | 'male'
  weight: number
  /** Формы для отображения (как пишут люди). */
  forms: string[]
  /** Русские уменьшительные (первая — самая частая), для генерации и подсказок. */
  diminutives: string[]
  /** Латинские написания (для ников). */
  latin: string[]
  origin: 'ru' | 'en'
}

function build(defs: Def[], origin: 'ru' | 'en', startId: number): NameEntry[] {
  return defs.map(([canonical, g, weight, forms], i) => {
    const list = forms
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    return {
      id: startId + i,
      canonical,
      gender: g === 'f' ? 'female' : 'male',
      weight,
      forms: list,
      diminutives: list.filter((s) => /[а-яё]/i.test(s)),
      latin: [canonical, ...list].filter((s) => /^[a-z]+$/i.test(s)),
      origin,
    }
  })
}

let nextId = 0
const all: NameEntry[] = []
for (const [defs, origin] of [
  [RU_FEMALE, 'ru'],
  [RU_MALE, 'ru'],
  [EN_FEMALE, 'en'],
  [EN_MALE, 'en'],
] as const) {
  const built = build(defs, origin, nextId)
  nextId += built.length
  all.push(...built)
}

export const NAMES: readonly NameEntry[] = all
export const NAME_BY_ID: ReadonlyMap<number, NameEntry> = new Map(all.map((n) => [n.id, n]))

/** fold(форма) → id канонических имён. Одна форма может вести к нескольким именам (Саша, Женя, Валя). */
const FORM_INDEX = new Map<string, number[]>()
for (const n of all) {
  for (const form of [n.canonical, ...n.forms]) {
    const key = fold(form)
    if (!key || key.includes(' ')) continue
    const ids = FORM_INDEX.get(key) ?? []
    if (!ids.includes(n.id)) ids.push(n.id)
    FORM_INDEX.set(key, ids)
  }
}

/** Самая длинная форма — для поиска имени-префикса внутри слитного ника (katyasmirnova). */
const FORM_KEYS_BY_LENGTH = [...FORM_INDEX.keys()].filter((k) => k.length >= 4).sort((a, b) => b.length - a.length)

export function lookupName(foldedToken: string): number[] | undefined {
  return FORM_INDEX.get(foldedToken)
}

/** Ищет имя в начале слитного токена: «katiasmirnova» → Екатерина. */
export function lookupNamePrefix(foldedToken: string): { ids: number[]; length: number } | undefined {
  if (foldedToken.length < 5) return undefined
  for (const key of FORM_KEYS_BY_LENGTH) {
    if (key.length < foldedToken.length && foldedToken.startsWith(key)) {
      return { ids: FORM_INDEX.get(key)!, length: key.length }
    }
  }
  return undefined
}

/** Подсказки для поля «Имя»: по началу любой формы (кириллица или латиница). */
export function suggestNames(query: string, limit = 8): NameEntry[] {
  const q = fold(query)
  if (!q) return []
  const scored: Array<[NameEntry, number]> = []
  for (const n of all) {
    let best = Infinity
    for (const form of [n.canonical, ...n.forms]) {
      const k = fold(form)
      if (k === q) best = Math.min(best, 0)
      else if (k.startsWith(q)) best = Math.min(best, 1)
    }
    if (best < Infinity) scored.push([n, best * 100 - n.weight])
  }
  return scored
    .sort((a, b) => a[1] - b[1])
    .slice(0, limit)
    .map(([n]) => n)
}

/** Русские фамилии (мужская форма). Женская получается автоматически. */
export const SURNAMES = (
  'Иванов Смирнов Кузнецов Попов Васильев Петров Соколов Михайлов Новиков Фёдоров Морозов Волков ' +
  'Алексеев Лебедев Семёнов Егоров Павлов Козлов Степанов Николаев Орлов Андреев Макаров Никитин ' +
  'Захаров Зайцев Соловьёв Борисов Яковлев Григорьев Романов Воробьёв Сергеев Кузьмин Фролов ' +
  'Александров Дмитриев Королёв Гусев Киселёв Ильин Максимов Поляков Сорокин Виноградов Ковалёв ' +
  'Белов Медведев Антонов Тарасов Жуков Баранов Филиппов Комаров Давыдов Беляев Герасимов Богданов ' +
  'Осипов Сидоров Матвеев Титов Марков Миронов Крылов Куликов Карпов Власов Мельников Денисов ' +
  'Гаврилов Тихонов Казаков Данилов Савельев Фомин Чернов Абрамов Мартынов Ефимов Назаров Калинин ' +
  'Исаев Быков Маслов Родионов Лазарев Воронин Климов Голубев Прохоров Наумов Журавлёв Леонов ' +
  'Соболев Ермаков Гончаров Котов Громов Кириллов Панов Румянцев Галкин Скворцов Цветков Левин ' +
  'Воронцов Зверев Покровский Никольский Островский Вишневский Высоцкий Савицкий Троицкий'
).split(' ')

export function feminineSurname(s: string): string {
  if (s.endsWith('ский') || s.endsWith('цкий')) return s.slice(0, -2) + 'ая'
  if (/(ов|ев|ёв|ин|ын)$/.test(s)) return s + 'а'
  return s
}

export const EN_SURNAMES = 'Smith Johnson Williams Brown Jones Miller Davis Wilson Taylor Clark Lewis Walker Hall Young King Wright Green Baker Adams Nelson'.split(' ')
