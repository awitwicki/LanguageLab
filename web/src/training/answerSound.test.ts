import { beforeEach, describe, expect, it, vi } from 'vitest'

const played: number[] = []
let state: string
const resume = vi.fn(async () => {})

class FakeAudioContext {
  state = state
  currentTime = 0
  destination = {}
  resume = resume
  createOscillator() {
    const frequency = { value: 0 }
    return {
      type: '',
      frequency,
      connect: (node: unknown) => node,
      start: () => played.push(frequency.value),
      stop: () => {},
    }
  }
  createGain() {
    return {
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: (node: unknown) => node,
    }
  }
}

// The module keeps its context and the mute flag, so every test loads it afresh.
async function load() {
  vi.resetModules()
  return import('./answerSound')
}

beforeEach(() => {
  localStorage.clear()
  played.length = 0
  state = 'running'
  resume.mockClear()
  vi.stubGlobal('AudioContext', FakeAudioContext)
})

describe('playAnswerSound', () => {
  it('rises for a right answer and falls for a wrong one', async () => {
    const { playAnswerSound } = await load()

    playAnswerSound(true)
    expect(played).toHaveLength(2)
    expect(played[1]).toBeGreaterThan(played[0])

    played.length = 0
    playAnswerSound(false)
    expect(played).toHaveLength(2)
    expect(played[1]).toBeLessThan(played[0])
  })

  it('wakes a suspended context before playing', async () => {
    state = 'suspended'
    const { playAnswerSound } = await load()

    playAnswerSound(true)
    expect(played).toHaveLength(0)
    await Promise.resolve()

    expect(resume).toHaveBeenCalledTimes(1)
    expect(played).toHaveLength(2)
  })

  it('is silent when muted, and the choice survives a reload', async () => {
    const first = await load()
    expect(first.isMuted()).toBe(false)
    first.setMuted(true)
    first.playAnswerSound(true)
    expect(played).toHaveLength(0)

    const second = await load()
    expect(second.isMuted()).toBe(true)
    second.setMuted(false)
    second.playAnswerSound(true)
    expect(played).toHaveLength(2)
  })

  it('does nothing in a browser without Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined)
    const { playAnswerSound } = await load()

    expect(() => playAnswerSound(true)).not.toThrow()
  })
})
