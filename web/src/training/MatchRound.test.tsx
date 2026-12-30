import { describe, expect, it, vi } from 'vitest'
import type { BatchWord } from '../api/client'
import { click, render } from '../test/render'
import { MatchRound } from './MatchRound'
import css from './MatchRound.css?raw'

const words: BatchWord[] = [
  { wordPairId: 1, word: 'now', translation: 'зараз', isNew: true },
  { wordPairId: 2, word: 'house', translation: 'будинок', isNew: true },
  // The same translation as "house": either right-hand tile is a right pair for either word.
  { wordPairId: 3, word: 'home', translation: 'будинок', isNew: true },
]

function tiles(container: HTMLElement, text: string) {
  return [...container.querySelectorAll<HTMLButtonElement>('.match-tile')].filter((b) => b.textContent === text)
}

const pressed = (container: HTMLElement) => container.querySelectorAll('.match-tile[aria-pressed="true"]')

async function show() {
  const onDone = vi.fn()
  const { container } = await render(<MatchRound words={words} onDone={onDone} />)

  return { container, onDone }
}

describe('MatchRound', () => {
  it('shows every word and every translation', async () => {
    const { container } = await show()

    expect(container.querySelectorAll('.match-col')).toHaveLength(2)
    expect(container.querySelectorAll('.match-tile')).toHaveLength(6)
    expect(tiles(container, 'now')).toHaveLength(1)
    expect(tiles(container, 'будинок')).toHaveLength(2)
  })

  it('has no skip button', async () => {
    const { container } = await show()

    expect([...container.querySelectorAll('button')].every((b) => b.classList.contains('match-tile'))).toBe(true)
  })

  it('a right pair dims both tiles', async () => {
    const { container } = await show()
    const [now] = tiles(container, 'now')
    const [translation] = tiles(container, 'зараз')

    await click(now)
    await click(translation)

    for (const tile of [now, translation]) {
      expect(tile.disabled).toBe(true)
      expect(tile.classList.contains('is-matched')).toBe(true)
    }
  })

  it('takes the right-hand tile first', async () => {
    const { container } = await show()
    const [now] = tiles(container, 'now')
    const [translation] = tiles(container, 'зараз')

    await click(translation)
    await click(now)

    expect(now.classList.contains('is-matched')).toBe(true)
    expect(translation.classList.contains('is-matched')).toBe(true)
  })

  it('a wrong pair flashes, clears the selection and costs nothing', async () => {
    const { container, onDone } = await show()
    const [now] = tiles(container, 'now')
    const [wrong] = tiles(container, 'будинок')

    await click(now)
    await click(wrong)

    expect(now.classList.contains('is-wrong')).toBe(true)
    expect(wrong.classList.contains('is-wrong')).toBe(true)
    expect(now.disabled).toBe(false)
    expect(wrong.disabled).toBe(false)
    expect(pressed(container)).toHaveLength(0)

    await click(now)

    expect(now.classList.contains('is-wrong')).toBe(false)
    expect(wrong.classList.contains('is-wrong')).toBe(false)
    expect(onDone).not.toHaveBeenCalled()
  })

  it('a second tap in one column moves the selection', async () => {
    const { container } = await show()
    const [now] = tiles(container, 'now')
    const [house] = tiles(container, 'house')

    await click(now)
    await click(house)

    expect([...pressed(container)]).toEqual([house])
  })

  it('either tile of a shared translation is a right pair', async () => {
    const { container, onDone } = await show()
    const [house] = tiles(container, 'house')
    const [home] = tiles(container, 'home')
    const [first, second] = tiles(container, 'будинок')

    await click(house)
    await click(second)
    await click(home)
    await click(first)

    expect(house.classList.contains('is-matched')).toBe(true)
    expect(home.classList.contains('is-matched')).toBe(true)
    expect(first.disabled && second.disabled).toBe(true)
    expect(onDone).not.toHaveBeenCalled()
  })

  it('calls onDone once, as soon as the last pair is matched', async () => {
    const { container, onDone } = await show()

    for (const [word, translation, nth] of [
      ['now', 'зараз', 0],
      ['house', 'будинок', 0],
      ['home', 'будинок', 1],
    ] as const) {
      await click(tiles(container, word)[0])
      await click(tiles(container, translation)[nth])
    }

    expect(onDone).toHaveBeenCalledTimes(1)
  })
})

describe('MatchRound styles', () => {
  it('lets a long translation break inside a narrow tile', () => {
    expect(css).toMatch(/\.match-tile\s*\{[^}]*overflow-wrap:\s*anywhere/)
  })

  it('keeps the wrong-pair tint over the hover background of .btn-secondary', () => {
    expect(css).toMatch(/\.match-tile\.is-wrong:not\(:disabled\)/)
  })
})
