import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuestionDto, TrainingStarted, TrainingSummary } from '../api/client'
import { click, flush, render } from '../test/render'
import { TrainingScreen } from './TrainingScreen'

const apiMock = vi.hoisted(() => ({
  answer: vi.fn(),
  markKnown: vi.fn(),
  finish: vi.fn(),
  retry: vi.fn(),
  startNewBatch: vi.fn(),
}))

vi.mock('../api/client', () => ({ api: apiMock }))

const playAnswerSound = vi.hoisted(() => vi.fn())

vi.mock('../training/answerSound', async (original) => ({
  ...(await original<typeof import('../training/answerSound')>()),
  playAnswerSound,
}))

const questionOne: QuestionDto = {
  id: 100,
  wordPairId: 1,
  direction: 'enToNative',
  prompt: 'abide',
  options: [
    { wordPairId: 2, label: 'силос' },
    { wordPairId: 1, label: 'дотримуватися' },
    { wordPairId: 3, label: 'зненацька' },
  ],
}

const questionTwo: QuestionDto = { ...questionOne, id: 101, wordPairId: 2, prompt: 'silo' }

const started: TrainingStarted = {
  trainingId: 5,
  mode: 'newBatch',
  words: [
    { wordPairId: 1, word: 'abide', translation: 'дотримуватися', isNew: true },
    { wordPairId: 2, word: 'silo', translation: 'силос', isNew: true },
  ],
  questions: [questionOne, questionTwo, { ...questionOne, id: 102 }, { ...questionTwo, id: 103 }],
}

const summary: TrainingSummary = {
  correct: 3,
  total: 4,
  ratio: 0.75,
  passed: false,
  words: [
    { word: 'silo', translation: 'силос', correct: 2, total: 2, box: 2, dueAt: '2026-09-10T12:00:00Z', isLearned: false },
    { word: 'abide', translation: 'дотримуватися', correct: 1, total: 2, box: 1, dueAt: '2026-09-08T12:00:00Z', isLearned: false },
  ],
}

function screen(overrides: Partial<Parameters<typeof TrainingScreen>[0]> = {}) {
  return (
    <TrainingScreen
      dictionaryId={7}
      dictionaryName="Wool"
      scopeTitle="Holston"
      chapterIds={[11]}
      batchSize={10}
      started={started}
      onBack={() => {}}
      {...overrides}
    />
  )
}

function buttons(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLButtonElement>('button')]
}

function press(key: string) {
  return act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  apiMock.answer.mockResolvedValue({ isCorrect: false, correctWordPairId: 1, word: 'abide', translation: 'дотримуватися' })
  apiMock.markKnown.mockResolvedValue({ word: 'abide' })
  apiMock.finish.mockResolvedValue(summary)
})

describe('TrainingScreen — cards', () => {
  it('a new batch starts with cards; "Start quiz" shows the first question', async () => {
    const { container } = await render(screen())

    expect(container.textContent).toContain('New words')
    expect(container.textContent).toContain('abide')
    expect(container.textContent).toContain('дотримуватися')

    await click(buttons(container).find((b) => b.textContent?.includes('Start quiz'))!)
    await flush()

    expect(container.querySelector('.quiz-prompt')?.textContent).toBe('abide')
  })

  it('Enter on the cards starts the quiz', async () => {
    const { container } = await render(screen())

    await press('Enter')
    await flush()

    expect(container.querySelector('.quiz-prompt')?.textContent).toBe('abide')
  })

  it('a review also shows the words first, under "Words to review"', async () => {
    const { container } = await render(screen({ started: { ...started, mode: 'review' }, batchSize: null }))

    expect(container.textContent).toContain('Words to review')
    expect(container.textContent).not.toContain('New words')
    expect(container.textContent).toContain('abide')
    expect(container.textContent).toContain('дотримуватися')

    await press('Enter')
    await flush()

    expect(container.querySelector('.quiz-prompt')?.textContent).toBe('abide')
  })
})

describe('TrainingScreen — quiz', () => {
  // A review opens on its word list too, so the quiz is one Enter away.
  async function openQuiz(questions = started.questions) {
    const result = await render(screen({ started: { ...started, mode: 'review', questions }, batchSize: null }))
    await press('Enter')
    await flush()
    return result
  }

  it('numbered options; the counter reads "Question 1 of 4"', async () => {
    const { container } = await openQuiz()

    const options = [...container.querySelectorAll<HTMLButtonElement>('.option')]
    expect(options.map((o) => o.querySelector('kbd')?.textContent)).toEqual(['1', '2', '3'])
    expect(options.map((o) => o.querySelector('.option-label')?.textContent)).toEqual(['силос', 'дотримуватися', 'зненацька'])
    expect(container.querySelector('.quiz-counts')?.textContent).toBe('Question 1 of 4')
  })

  it('a wrong answer: highlight, a line with the right translation, "Next" shows the next one', async () => {
    const { container } = await openQuiz()

    const options = [...container.querySelectorAll<HTMLButtonElement>('.option')]
    await click(options[0]) // силос — wrong
    await flush()

    expect(apiMock.answer).toHaveBeenCalledWith(5, 100, 2)
    expect(options[0].classList.contains('is-wrong')).toBe(true)
    expect(options[1].classList.contains('is-correct')).toBe(true)
    expect(options.every((o) => o.disabled)).toBe(true)
    expect(container.querySelector('.quiz-result')?.textContent).toBe('abide — дотримуватися')

    await click(buttons(container).find((b) => b.textContent?.includes('Next'))!)
    await flush()

    expect(container.querySelector('.quiz-prompt')?.textContent).toBe('silo')
    expect(container.querySelector('.quiz-counts')?.textContent).toBe('Question 2 of 4')
    expect(container.querySelector('.quiz-result')).toBeNull()
  })

  it('each answer plays its sound once', async () => {
    await openQuiz()

    await press('1') // силос — wrong
    await press('2') // already answered
    await flush()
    expect(playAnswerSound.mock.calls).toEqual([[false]])

    await press('Enter')
    await flush()
    await press('1') // силос — right for "silo"
    expect(playAnswerSound.mock.calls).toEqual([[false], [true]])
  })

  it('the speaker in the corner toggles between mute and unmute', async () => {
    const { container } = await openQuiz()
    const toggle = container.querySelector<HTMLButtonElement>('.sound-toggle')!

    expect(toggle.getAttribute('aria-label')).toBe('Mute sound')
    await click(toggle)
    expect(toggle.getAttribute('aria-label')).toBe('Turn sound on')
    await click(toggle)
    expect(toggle.getAttribute('aria-label')).toBe('Mute sound')
  })

  it('a right answer shows "Correct"', async () => {
    const { container } = await openQuiz()

    await click([...container.querySelectorAll<HTMLButtonElement>('.option')][1])
    await flush()

    expect(container.querySelector('.quiz-result')?.textContent).toBe('Correct')
  })

  it('no question waits for the network: the quiz runs to its end while no answer has been recorded', async () => {
    const recorded: (() => void)[] = []
    apiMock.answer.mockImplementation(() => new Promise<null>((resolve) => recorded.push(() => resolve(null))))
    const { container } = await openQuiz()

    for (const prompt of ['abide', 'silo', 'abide', 'silo']) {
      expect(container.querySelector('.quiz-prompt')?.textContent).toBe(prompt)
      await press('1')
      expect(container.querySelector('.quiz-result')).not.toBeNull()
      await press('Enter')
    }

    // Only the grade waits, and it is asked for after the last answer has landed.
    expect(apiMock.answer.mock.calls.map(([, questionId]) => questionId)).toEqual([100, 101, 102, 103])
    expect(container.textContent).toContain('Saving your answers…')
    expect(apiMock.finish).not.toHaveBeenCalled()

    await act(async () => recorded.forEach((resolve) => resolve()))
    await flush()

    expect(apiMock.finish).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.summary')).not.toBeNull()
  })

  it('a question answered in the other direction grades from its own prompt and labels', async () => {
    const { container } = await openQuiz([
      {
        ...questionOne,
        direction: 'nativeToEn',
        prompt: 'дотримуватися',
        options: [
          { wordPairId: 2, label: 'silo' },
          { wordPairId: 1, label: 'abide' },
        ],
      },
    ])

    await click([...container.querySelectorAll<HTMLButtonElement>('.option')][0])

    expect(container.querySelector('.quiz-result')?.textContent).toBe('abide — дотримуватися')
  })

  it('offline at the end: the answers are kept, and "Try again" sends them and finishes', async () => {
    vi.useFakeTimers()
    try {
      apiMock.answer.mockRejectedValue(new Error('offline'))
      const { container } = await render(screen({ started: { ...started, questions: [questionOne] } }))
      await press('Enter')
      await press('1')
      expect(container.querySelector('.error')).toBeNull()
      await press('Enter')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000)
      })

      expect(container.querySelector('.error')?.textContent).toContain('Couldn’t save your answers')
      expect(apiMock.finish).not.toHaveBeenCalled()

      apiMock.answer.mockResolvedValue(null)
      await click(buttons(container).find((b) => b.textContent === 'Try again')!)

      expect(apiMock.answer).toHaveBeenLastCalledWith(5, 100, 2)
      expect(apiMock.finish).toHaveBeenCalledWith(5)
      expect(container.querySelector('.error')).toBeNull()
      expect(container.querySelector('.summary')).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keys: 1 picks the first option, Enter is "Next"; digits are ignored after answering', async () => {
    const { container } = await openQuiz()

    await press('1')
    await flush()
    expect(apiMock.answer).toHaveBeenCalledWith(5, 100, 2)

    await press('2')
    await flush()
    expect(apiMock.answer).toHaveBeenCalledTimes(1)

    await press('Enter')
    await flush()
    expect(container.querySelector('.quiz-prompt')?.textContent).toBe('silo')
  })

  it('204 on an answer (the question was already gone) — the local result stands, "Next" moves on', async () => {
    apiMock.answer.mockResolvedValue(null)
    const { container } = await openQuiz()

    await click([...container.querySelectorAll<HTMLButtonElement>('.option')][0])
    await flush()

    expect(container.querySelector('.quiz-result')?.textContent).toBe('abide — дотримуватися')

    await click(buttons(container).find((b) => b.textContent?.includes('Next'))!)
    await flush()

    expect(container.querySelector('.quiz-prompt')?.textContent).toBe('silo')
  })

  it('"Know" drops the word and shows a notice on the next question', async () => {
    const { container } = await openQuiz()

    await click(buttons(container).find((b) => b.textContent?.includes('I know this word'))!)
    await flush()

    expect(apiMock.markKnown).toHaveBeenCalledWith(5, 100)
    expect(container.textContent).toContain('abide won’t come up again')
    expect(container.querySelector('.quiz-prompt')?.textContent).toBe('silo')
    // Both questions about "abide" are gone.
    expect(container.querySelector('.quiz-counts')?.textContent).toBe('Question 1 of 2')
  })

  it('"Know" after an answered question about the word takes that one back out of the count', async () => {
    const { container } = await openQuiz()
    for (let i = 0; i < 2; i++) {
      await press('1')
      await press('Enter')
    }

    await click(buttons(container).find((b) => b.textContent?.includes('I know this word'))!)

    expect(container.querySelector('.quiz-prompt')?.textContent).toBe('silo')
    expect(container.querySelector('.quiz-counts')?.textContent).toBe('Question 2 of 2')
  })

  it('an empty queue → finish → summary', async () => {
    const { container } = await openQuiz([])

    expect(apiMock.finish).toHaveBeenCalledWith(5)
    expect(container.querySelector('.summary-score')?.textContent).toBe('3 of 4 · 75%')
    expect(container.querySelector('.summary-badge')?.textContent).toBe('Not passed')
  })
})

describe('TrainingScreen — summary', () => {
  async function openSummary(overrides: Partial<Parameters<typeof TrainingScreen>[0]> = {}) {
    const result = await render(screen({ started: { ...started, mode: 'review', questions: [] }, batchSize: null, ...overrides }))
    await press('Enter')
    await flush()
    return result
  }

  it('clean words first; due dates in words', async () => {
    const { container } = await openSummary()

    const rows = [...container.querySelectorAll('.summary-row')]
    expect(rows.map((r) => r.querySelector('.summary-word')?.textContent)).toEqual(['silo', 'abide'])
    expect(rows[0].querySelector('.summary-score-cell')?.textContent).toBe('')
    expect(rows[1].querySelector('.summary-score-cell')?.textContent).toBe('1/2')
    expect(rows.map((r) => r.querySelector('.summary-box')?.textContent)).toEqual(['box 2', 'box 1'])
    expect(rows.map((r) => r.querySelector('.summary-due')?.textContent)).toEqual([
      expect.stringMatching(/^\d{2}\.\d{2}$|^tomorrow$|^today$/),
      expect.stringMatching(/^\d{2}\.\d{2}$|^tomorrow$|^today$/),
    ])
  })

  it('"Review mistakes" → retry → cards again', async () => {
    apiMock.retry.mockResolvedValue({ ...started, trainingId: 6 })
    const { container } = await openSummary()

    await click(buttons(container).find((b) => b.textContent?.includes('Review mistakes'))!)
    await flush()

    expect(apiMock.retry).toHaveBeenCalledWith(5)
    expect(container.textContent).toContain('New words')
  })

  it('"Another batch" only for a new batch, with the route parameters', async () => {
    apiMock.startNewBatch.mockResolvedValue({ ...started, trainingId: 7 })

    const { container: review } = await openSummary()
    expect(buttons(review).find((b) => b.textContent?.includes('Another batch'))).toBeUndefined()

    // A new batch opens on the cards — reaching the summary means going through "Start quiz".
    const { container } = await render(screen({ started: { ...started, questions: [] } }))
    await click(buttons(container).find((b) => b.textContent?.includes('Start quiz'))!)
    await flush()
    await click(buttons(container).find((b) => b.textContent?.includes('Another batch'))!)
    await flush()

    expect(apiMock.startNewBatch).toHaveBeenCalledWith(7, [11], 10)
    expect(container.textContent).toContain('New words')
  })

  it('no questions at all — a separate state', async () => {
    apiMock.finish.mockResolvedValue({ correct: 0, total: 0, ratio: 0, passed: false, words: [] })
    const { container } = await openSummary()

    expect(container.textContent).toContain('No questions left')
    expect(buttons(container).find((b) => b.textContent?.includes('Review mistakes'))).toBeUndefined()
  })

  it('"Back to dictionary" → onBack', async () => {
    const onBack = vi.fn()
    const { container } = await openSummary({ onBack })

    await click(buttons(container).find((b) => b.textContent?.includes('Back to dictionary'))!)

    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('a review across every book has no dictionary: both back buttons lead home', async () => {
    const onBack = vi.fn()
    const { container } = await openSummary({
      dictionaryId: null,
      dictionaryName: 'All dictionaries',
      scopeTitle: 'Review',
      chapterIds: null,
      onBack,
    })

    expect(buttons(container)[0].textContent).toBe('‹ Home')
    expect(container.textContent).toContain('All dictionaries · Review')
    expect(buttons(container).find((b) => b.textContent?.includes('Back to dictionary'))).toBeUndefined()

    await click(buttons(container).find((b) => b.textContent === 'Back home')!)

    expect(onBack).toHaveBeenCalledTimes(1)
  })
})

describe('TrainingScreen — matching rounds', () => {
  const startedThree: TrainingStarted = {
    ...started,
    words: [...started.words, { wordPairId: 3, word: 'gale', translation: 'буревій', isNew: true }],
    questions: Array.from({ length: 12 }, (_, i) => ({ ...questionOne, id: 100 + i })),
  }

  async function openQuiz(length = 12) {
    const questions = startedThree.questions.slice(0, length)
    const result = await render(screen({ started: { ...startedThree, questions } }))
    await press('Enter')
    await flush()
    return result
  }

  const tile = (container: HTMLElement, text: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('.match-tile')].find((b) => b.textContent === text)!

  async function matchAll(container: HTMLElement) {
    for (const [word, translation] of [
      ['abide', 'дотримуватися'],
      ['silo', 'силос'],
      ['gale', 'буревій'],
    ]) {
      await click(tile(container, word))
      await click(tile(container, translation))
    }
    await flush()
  }

  /** Answers the question on screen (the right option) and moves on. */
  async function answerAndNext(container: HTMLElement) {
    await click([...container.querySelectorAll<HTMLButtonElement>('.option')][1])
    await flush()
    await click(buttons(container).find((b) => b.textContent?.includes('Next'))!)
    await flush()
  }

  it('a session of three words opens its quiz on a matching round', async () => {
    const { container } = await openQuiz()

    expect(container.querySelector('.match-round')).not.toBeNull()
    expect(container.querySelector('.quiz-card')).toBeNull()
    expect(apiMock.answer).not.toHaveBeenCalled()
  })

  it('finishing the round brings up question 1, its counter untouched', async () => {
    const { container } = await openQuiz()

    await matchAll(container)

    expect(playAnswerSound.mock.calls).toEqual([[true], [true], [true]])
    expect(container.querySelector('.match-round')).toBeNull()
    expect(container.querySelector('.quiz-card')).not.toBeNull()
    expect(container.querySelector('.quiz-counts')?.textContent).toBe('Question 1 of 12')
    expect(apiMock.answer).not.toHaveBeenCalled()
  })

  it('the next round comes after five answers, not before', async () => {
    const { container } = await openQuiz()
    await matchAll(container)

    for (let answered = 1; answered <= 4; answered++) {
      await answerAndNext(container)
      expect(container.querySelector('.match-round')).toBeNull()
    }

    await answerAndNext(container)

    expect(container.querySelector('.match-round')).not.toBeNull()
  })

  it('a two-word session has no round', async () => {
    const { container } = await render(screen())
    await press('Enter')
    await flush()

    expect(container.querySelector('.quiz-card')).not.toBeNull()
    expect(container.querySelector('.match-round')).toBeNull()
  })

  it('digit keys and Enter do nothing during a round', async () => {
    const { container } = await openQuiz()

    await press('1')
    await press('Enter')

    expect(apiMock.answer).not.toHaveBeenCalled()
    expect(container.querySelector('.match-round')).not.toBeNull()
  })

  it('no round comes before the summary', async () => {
    const { container } = await openQuiz(5)
    await matchAll(container)

    for (let answered = 1; answered <= 4; answered++) {
      await answerAndNext(container)
    }
    await answerAndNext(container)

    expect(container.querySelector('.summary')).not.toBeNull()
    expect(container.querySelector('.match-round')).toBeNull()
  })

  it('words already in progress are asked but never shown in a round', async () => {
    const old = { wordPairId: 4, word: 'ledge', translation: 'виступ', isNew: false }
    const { container } = await render(
      screen({ started: { ...startedThree, mode: 'streak', words: [old, ...startedThree.words] } }),
    )
    await press('Enter')
    await flush()

    expect(container.querySelectorAll('.match-tile')).toHaveLength(6)
    expect(tile(container, 'ledge')).toBeUndefined()
    expect(tile(container, 'виступ')).toBeUndefined()
  })

  it('"Review mistakes" has no round: its words are in progress by then', async () => {
    apiMock.retry.mockResolvedValue({ ...startedThree, words: startedThree.words.map((w) => ({ ...w, isNew: false })) })
    const { container } = await openQuiz(5)
    await matchAll(container)
    for (let answered = 1; answered <= 5; answered++) {
      await answerAndNext(container)
    }

    await click(buttons(container).find((b) => b.textContent === 'Review mistakes')!)
    await flush()
    await press('Enter')
    await flush()

    expect(container.querySelector('.quiz-card')).not.toBeNull()
    expect(container.querySelector('.match-round')).toBeNull()
  })
})
