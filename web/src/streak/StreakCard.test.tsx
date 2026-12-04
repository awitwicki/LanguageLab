import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Streak, StreakDayStatus } from '../api/client'
import { click, flush, render } from '../test/render'
import { StreakCard } from './StreakCard'

const apiMock = vi.hoisted(() => ({ getStreak: vi.fn(), setStreakSubscription: vi.fn() }))
vi.mock('../api/client', () => ({ api: apiMock }))

/** Fourteen days ending on Friday 4 December 2026, all done but today. */
function streak(today: StreakDayStatus = 'open', overrides: Partial<Streak> = {}): Streak {
  const days = Array.from({ length: 14 }, (_, i) => ({
    day: new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10),
    status: (i === 13 ? today : 'done') as StreakDayStatus,
  }))

  return {
    subscribed: true,
    currentRun: 13,
    bestRun: 31,
    yesterdayOpenUntilUtc: null,
    days,
    wordsAvailable: true,
    verbsAvailable: true,
    ...overrides,
  }
}

async function show(...answers: Streak[]) {
  for (const answer of answers) apiMock.getStreak.mockResolvedValueOnce(answer)
  const onStart = vi.fn()
  const { container } = await render(<StreakCard onStart={onStart} />)
  await flush()

  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent === label) ?? null

  return { container, button, onStart }
}

beforeEach(() => {
  vi.resetAllMocks()
  apiMock.setStreakSubscription.mockResolvedValue(null)
})

describe('StreakCard', () => {
  it('shows the run, the best run and fourteen day marks', async () => {
    const card = await show(streak())

    expect(card.container.querySelector('.streak-run')?.textContent).toBe('13 days')
    expect(card.container.textContent).toContain('Best: 31')
    const marks = [...card.container.querySelectorAll('.streak-day')]
    expect(marks).toHaveLength(14)
    expect(marks[0].querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Sat 21 Nov: done')
    expect(marks[13].querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Fri 4 Dec: open')
  })

  it('hides Start exercise once today is done', async () => {
    const card = await show(streak('done'))

    expect(card.container.textContent).toContain('Done for today')
    expect(card.button('Start exercise')).toBeNull()
  })

  // A verbs round on a paused day still counts, so the way in stays while there is one.
  it('keeps Start exercise on a paused day that still has something to start', async () => {
    const card = await show(streak('paused', { wordsAvailable: false }))

    expect(card.button('Start exercise')).not.toBeNull()
  })

  it('hides Start exercise when there is nothing to start', async () => {
    const card = await show(streak('paused', { wordsAvailable: false, verbsAvailable: false }))

    expect(card.button('Start exercise')).toBeNull()
  })

  it('Start exercise calls onStart', async () => {
    const card = await show(streak())

    await click(card.button('Start exercise')!)

    expect(card.onStart).toHaveBeenCalled()
  })

  it('Turn streak off unsubscribes and shows the compact card', async () => {
    const card = await show(streak(), streak('none', { subscribed: false }))

    await click(card.button('Turn streak off')!)
    await flush()

    expect(apiMock.setStreakSubscription).toHaveBeenCalledWith(false)
    expect(card.container.textContent).toContain('Keep a daily streak')
  })

  it('Turn streak on subscribes and shows the full card', async () => {
    const card = await show(streak('none', { subscribed: false }), streak())
    expect(card.container.textContent).toContain('start it once so it can write to you')

    await click(card.button('Turn streak on')!)
    await flush()

    expect(apiMock.setStreakSubscription).toHaveBeenCalledWith(true)
    expect(card.button('Start exercise')).not.toBeNull()
  })

  it('says so when switching fails, and stays as it was', async () => {
    apiMock.setStreakSubscription.mockRejectedValue(new Error('offline'))
    const card = await show(streak())

    await click(card.button('Turn streak off')!)
    await flush()

    expect(card.container.textContent).toContain('offline')
    expect(card.button('Start exercise')).not.toBeNull()
  })

  it('renders nothing when the request fails', async () => {
    apiMock.getStreak.mockRejectedValue(new Error('offline'))
    const { container } = await render(<StreakCard onStart={vi.fn()} />)
    await flush()

    expect(container.textContent).toBe('')
  })
})
