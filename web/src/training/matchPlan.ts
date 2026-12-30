import type { BatchWord } from '../api/client'

/** The most pairs in one round. */
export const MATCH_SIZE = 5
/** A session with fewer new words than this gets no round — two pairs are not worth a screen. */
export const MATCH_MIN = 3
/** A round comes after this many answered questions. */
export const MATCH_EVERY = 5

/** The first round is due before any answer; the next ones every {@link MATCH_EVERY} answers. */
export function isMatchDue(answered: number, lastRoundAt: number | null): boolean {
  return lastRoundAt === null || answered - lastRoundAt >= MATCH_EVERY
}

/** Fisher–Yates on a copy. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items]

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }

  return copy
}

/**
 * The words of a round, new ones only: a round shows the translation, so a word in progress
 * would get a hint right before the question that decides its box. Words the session has not
 * asked about yet come first, the rest top it up; each group in random order. Fewer than
 * {@link MATCH_MIN} new words in the session means no round.
 */
export function pickMatchWords(
  words: BatchWord[],
  asked: ReadonlySet<number>,
  random: () => number = Math.random,
): BatchWord[] {
  const candidates = words.filter((w) => w.isNew)

  if (candidates.length < MATCH_MIN) {
    return []
  }

  const unasked = shuffled(candidates.filter((w) => !asked.has(w.wordPairId)), random)
  const seen = shuffled(candidates.filter((w) => asked.has(w.wordPairId)), random)

  return [...unasked, ...seen].slice(0, MATCH_SIZE)
}
