import { describe, expect, it } from 'vitest'
import type { Streak, StreakDayStatus } from '../api/client'
import { streakStatusLine } from './streakStatus'

function streak(yesterday: StreakDayStatus, today: StreakDayStatus, overrides: Partial<Streak> = {}): Streak {
  return {
    subscribed: true,
    currentRun: 1,
    bestRun: 1,
    yesterdayOpenUntilUtc: null,
    days: [
      { day: '2026-12-03', status: yesterday },
      { day: '2026-12-04', status: today },
    ],
    wordsAvailable: true,
    verbsAvailable: false,
    ...overrides,
  }
}

describe('streakStatusLine', () => {
  it('says today is done', () => {
    expect(streakStatusLine(streak('done', 'done'))).toBe('Done for today')
  })

  it('says yesterday can still be made up', () => {
    expect(streakStatusLine(streak('open', 'open'))).toBe('Yesterday is still open — until 12:00')
  })

  it('says a paused day is paused', () => {
    expect(streakStatusLine(streak('done', 'paused'))).toBe('Paused — nothing to learn')
  })

  it('says paused when there is nothing to start', () => {
    expect(streakStatusLine(streak('done', 'open', { wordsAvailable: false }))).toBe('Paused — nothing to learn')
  })

  it('says today is still open otherwise', () => {
    expect(streakStatusLine(streak('done', 'open'))).toBe('Today is still open')
  })
})
