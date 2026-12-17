import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Streak, TrainingStarted } from '../api/client'
import { click, flush, render } from '../test/render'
import { StreakStartScreen } from './StreakStartScreen'

const apiMock = vi.hoisted(() => ({
  getStreak: vi.fn(),
  startStreakSession: vi.fn(),
  setStreakSubscription: vi.fn(),
}))
vi.mock('../api/client', () => ({ api: apiMock }))

const streak = (overrides: Partial<Streak> = {}): Streak => ({
  subscribed: true,
  currentRun: 2,
  bestRun: 5,
  yesterdayOpenUntilUtc: null,
  days: [],
  wordsAvailable: true,
  ...overrides,
})

const started = { trainingId: 7, mode: 'streak', words: [], totalQuestions: 10 } as TrainingStarted

function props() {
  return { onStart: vi.fn(), onBack: vi.fn() }
}

async function show(overrides: Partial<Streak> = {}) {
  apiMock.getStreak.mockResolvedValue(streak(overrides))
  const handlers = props()
  const { container } = await render(
    <StrictMode>
      <StreakStartScreen {...handlers} />
    </StrictMode>,
  )
  await flush()
  await flush()

  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent === label) ?? null

  return { container, button, ...handlers }
}

beforeEach(() => {
  vi.clearAllMocks()
  apiMock.startStreakSession.mockResolvedValue(started)
  apiMock.setStreakSubscription.mockResolvedValue(null)
})

describe('StreakStartScreen', () => {
  // StrictMode runs effects twice: one session, not two.
  it('starts the word exercise at once, with nothing to choose', async () => {
    const screen = await show()

    expect(apiMock.startStreakSession).toHaveBeenCalledTimes(1)
    expect(screen.onStart).toHaveBeenCalledWith(started)
    expect(screen.button('Practise irregular verbs')).toBeNull()
  })

  it('says the streak is paused when there are no words', async () => {
    const screen = await show({ wordsAvailable: false })

    expect(apiMock.startStreakSession).not.toHaveBeenCalled()
    expect(screen.container.textContent).toContain('Your streak is paused — there is nothing to learn right now.')
    await click(screen.button('Go home')!)
    expect(screen.onBack).toHaveBeenCalled()
  })

  it('falls back to paused when the words are gone by the time they start', async () => {
    apiMock.startStreakSession.mockResolvedValue(null)

    const screen = await show()

    expect(screen.onStart).not.toHaveBeenCalled()
    expect(screen.container.textContent).toContain('Your streak is paused')
  })

  it('offers to turn the streak on to someone not subscribed', async () => {
    const screen = await show({ subscribed: false })

    await click(screen.button('Turn streak on')!)
    await flush()

    expect(apiMock.setStreakSubscription).toHaveBeenCalledWith(true)
    expect(screen.button('Turn streak on')).toBeNull()
  })

  it('keeps a way to retry when starting fails', async () => {
    apiMock.startStreakSession.mockRejectedValue(new Error('offline'))

    const screen = await show()

    expect(screen.container.textContent).toContain('offline')

    apiMock.startStreakSession.mockResolvedValue(started)
    await click(screen.button('Learn words')!)
    await flush()

    expect(screen.onStart).toHaveBeenCalledWith(started)
  })
})
