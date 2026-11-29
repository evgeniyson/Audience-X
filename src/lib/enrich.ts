import type { Follower, RawFollower } from '../types'
import { parseAgeFromBio } from './age'
import { guessGender } from './gender'
import { NAME_BY_ID } from '../data/names'
import { fold } from './text'

/** Превращает «сырой» профиль в подписчика с распознанным полом, именем, возрастом и поисковым ключом. */
export function enrich(raw: RawFollower, index: number, now = new Date()): Follower {
  const guess = guessGender(raw.fullName, raw.username)
  const explicitGender = raw.gender && raw.gender !== 'unknown' ? raw.gender : undefined

  let age = raw.age
  let ageSource: Follower['ageSource'] = age !== undefined ? 'data' : undefined
  if (age === undefined) {
    age = parseAgeFromBio(raw.bio, now)
    if (age !== undefined) ageSource = 'bio'
  }

  const nameId = guess.nameId
  const searchKey = ` ${fold(raw.fullName)} ${fold(raw.username.replace(/[._\-\d]+/g, ' '))} ${raw.username.toLowerCase()} | ${fold(raw.bio)} ${fold(raw.city ?? '')}`

  return {
    ...raw,
    index,
    gender: explicitGender ?? guess.gender,
    genderConfidence: explicitGender ? 1 : guess.confidence,
    genderSource: explicitGender ? 'data' : guess.source,
    nameId,
    firstName: nameId !== undefined ? NAME_BY_ID.get(nameId)!.canonical : undefined,
    age,
    ageSource,
    searchKey,
  }
}
