import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Streak, TrainingStarted, VerbsProgress } from '../api/client'
import { click, flush, render } from '../test/render'
import { StreakStartScreen } from './StreakStartScreen'

const apiMock = vi.hoisted(() => ({
  getStreak: vi.fn(),
  startStreakSession: vi.fn(),
  setStreakSubscription: vi.fn(),
  getVerbsProgress: vi.fn(),
}))
vi.mock('../api/client', () => ({ api: apiMock }))

const streak = (overrides: Partial<Streak> = {}): Streak => ({
  subscribed: true,
  currentRun: 2,
  bestRun: 5,
  yesterdayOpenUntilUtc: null,
  days: [],
  wordsAvailable: true,
  verbsAvailable: true,
  ...overrides,
})

const started = { trainingId: 7, mode: 'streak', words: [], totalQuestions: 10 } as TrainingStarted

const progress: VerbsProgress = {
  learnedPercent: 30,
  stages: [
    { group: 1, title: 'Same all three', total: 20, passed: 20, mastery: 1 },
    { group: 2, title: 'Same past forms', total: 40, passed: 3, mastery: 0.2 },
  ],
  verbs: [],
}

function props() {
  return { onStartWords: vi.fn(), onStartVerbs: vi.fn(), onBack: vi.fn() }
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
  apiMock.getVerbsProgress.mockResolvedValue(progress)
})

describe('StreakStartScreen', () => {
  it('offers both exercises when both are available, and starts none by itself', async () => {
    const screen = await show()

    expect(screen.button('Learn words')).not.toBeNull()
    expect(screen.button('Practise irregular verbs')).not.toBeNull()
    expect(apiMock.startStreakSession).not.toHaveBeenCalled()
  })

  it('starts words on click', async () => {
    const screen = await show()

    await click(screen.button('Learn words')!)
    await flush()

    expect(screen.onStartWords).toHaveBeenCalledWith(started)
  })

  it('starts verbs on the first stage not yet passed', async () => {
    const screen = await show()

    await click(screen.button('Practise irregular verbs')!)
    await flush()

    expect(screen.onStartVerbs).toHaveBeenCalledWith({ mode: 'batch', group: 2 }, 'Same past forms')
  })

  // StrictMode runs effects twice: one session, not two.
  it('starts words at once when verbs are unavailable', async () => {
    const screen = await show({ verbsAvailable: false })

    expect(apiMock.startStreakSession).toHaveBeenCalledTimes(1)
    expect(screen.onStartWords).toHaveBeenCalledWith(started)
  })

  it('starts verbs at once when there are no words', async () => {
    const screen = await show({ wordsAvailable: false })

    expect(screen.onStartVerbs).toHaveBeenCalledTimes(1)
  })

  it('says the streak is paused when neither is available', async () => {
    const screen = await show({ wordsAvailable: false, verbsAvailable: false })

    expect(screen.container.textContent).toContain('Your streak is paused — there is nothing to learn right now.')
    await click(screen.button('Go home')!)
    expect(screen.onBack).toHaveBeenCalled()
  })

  it('falls back to paused when the words are gone by the time they start', async () => {
    apiMock.startStreakSession.mockResolvedValue(null)

    const screen = await show({ verbsAvailable: false })

    expect(screen.onStartWords).not.toHaveBeenCalled()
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

    const screen = await show({ verbsAvailable: false })

    expect(screen.container.textContent).toContain('offline')
    expect(screen.button('Learn words')).not.toBeNull()
  })
})
