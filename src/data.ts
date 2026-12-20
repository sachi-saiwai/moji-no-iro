import joyo from '../joyo-kanji.json'

export type Kind = 'kanji' | 'hiragana'
export type Character = { id: string; text: string }
export type Entry = { nickname: string; count: number }
export type Round = { character: Character | null; count: number }
export type ColorRow = { id: string; hex: string }

export const master = {
  kanji: joyo.characters,
  hiragana: Array.from({ length: 86 }, (_, index) => String.fromCodePoint(0x3041 + index)),
}
export const source = joyo.source
export const characterId = (text: string) => 'u' + (text.codePointAt(0) ?? 0).toString(16)
