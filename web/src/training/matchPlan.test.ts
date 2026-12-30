import { describe, expect, it } from 'vitest'
import type { BatchWord } from '../api/client'
import { isMatchDue, pickMatchWords, shuffled } from './matchPlan'

const w = (id: number): BatchWord => ({ wordPairId: id, word: `w${id}`, translation: `t${id}`, isNew: true })
const old = (id: number): BatchWord => ({ ...w(id), isNew: false })
const ids = (words: BatchWord[]) => words.map((x) => x.wordPairId).sort((a, b) => a - b)

describe('isMatchDue', () => {
  it('the first round is due before any answer', () => {
    expect(isMatchDue(0, null)).toBe(true)
  })

  it('is not due again until five more answers', () => {
    expect(isMatchDue(4, 0)).toBe(false)
    expect(isMatchDue(5, 0)).toBe(true)
    expect(isMatchDue(12, 7)).toBe(true)
  })
})

describe('pickMatchWords', () => {
  it('picks no words from fewer than three', () => {
    expect(pickMatchWords([w(1), w(2)], new Set())).toEqual([])
  })

  it('picks every word of a three-word session', () => {
    expect(ids(pickMatchWords([w(1), w(2), w(3)], new Set()))).toEqual([1, 2, 3])
  })

  it('picks five, words not asked yet first', () => {
    const words = [1, 2, 3, 4, 5, 6, 7, 8].map(w)
    const picked = pickMatchWords(words, new Set([1, 2, 3, 4]))

    expect(picked).toHaveLength(5)
    expect(ids(picked).filter((id) => id >= 5)).toEqual([5, 6, 7, 8])
  })

  it('never picks a word already in progress, asked or not', () => {
    const words = [w(1), w(2), w(3), old(4), old(5), old(6)]

    expect(ids(pickMatchWords(words, new Set()))).toEqual([1, 2, 3])
    expect(ids(pickMatchWords(words, new Set([1, 2, 3, 4])))).toEqual([1, 2, 3])
  })

  it('picks nothing when fewer than three words are new', () => {
    expect(pickMatchWords([w(1), w(2), old(3), old(4), old(5)], new Set())).toEqual([])
  })
})

describe('shuffled', () => {
  it('keeps the items and leaves the input alone', () => {
    const input = [1, 2, 3, 4]

    expect(shuffled(input, () => 0).sort()).toEqual([1, 2, 3, 4])
    expect(input).toEqual([1, 2, 3, 4])
  })
})
