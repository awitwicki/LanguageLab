import { useEffect, useState } from 'react'
import type { BatchWord } from '../api/client'
import { playAnswerSound } from './answerSound'
import { shuffled } from './matchPlan'
import './MatchRound.css'

interface Props {
  words: BatchWord[]
  /** Called once, as soon as the last pair is matched. */
  onDone: () => void
}

type Column = 'left' | 'right'

/**
 * A warm-up between questions: the session's new words on the left, their translations on the right,
 * matched by tapping one of each. It records nothing — no grading, no request — so a wrong pair
 * only flashes. A tile is keyed by the word it belongs to; a pair is right when the translations
 * are equal, so two words sharing a translation accept either tile.
 */
export function MatchRound({ words, onDone }: Props) {
  // Each column is shuffled once, on its own.
  const [left] = useState(() => shuffled(words))
  const [right] = useState(() => shuffled(words))
  const [selected, setSelected] = useState<{ left: number | null; right: number | null }>({ left: null, right: null })
  const [matched, setMatched] = useState<{ left: Set<number>; right: Set<number> }>({ left: new Set(), right: new Set() })
  const [wrong, setWrong] = useState<{ left: number; right: number } | null>(null)

  const done = matched.left.size === words.length

  useEffect(() => {
    if (done) {
      onDone()
    }
  }, [done, onDone])

  const tap = (column: Column, id: number) => {
    const next = { ...selected, [column]: id }
    setWrong(null)

    if (next.left === null || next.right === null) {
      setSelected(next)
      return
    }

    const translationOf = (wordPairId: number) => words.find((w) => w.wordPairId === wordPairId)?.translation

    const isPair = translationOf(next.left) === translationOf(next.right)
    playAnswerSound(isPair)

    if (isPair) {
      setMatched({ left: new Set(matched.left).add(next.left), right: new Set(matched.right).add(next.right) })
    } else {
      setWrong({ left: next.left, right: next.right })
    }

    setSelected({ left: null, right: null })
  }

  const tile = (column: Column, word: BatchWord) => {
    const id = word.wordPairId
    const isMatched = matched[column].has(id)
    const isSelected = selected[column] === id
    const isWrong = wrong?.[column] === id
    const state = isMatched ? ' is-matched' : isSelected ? ' is-selected' : isWrong ? ' is-wrong' : ''

    return (
      <li key={id}>
        <button
          type="button"
          className={`btn btn-secondary match-tile${state}`}
          aria-pressed={isSelected}
          disabled={isMatched}
          onClick={() => tap(column, id)}
        >
          {column === 'left' ? word.word : word.translation}
        </button>
      </li>
    )
  }

  return (
    <section className="match-round">
      <h1 className="title">Match the pairs</h1>
      <p className="footnote">Warm-up — it doesn’t change your progress</p>

      <div className="match-cols">
        <ul className="match-col">{left.map((w) => tile('left', w))}</ul>
        <ul className="match-col">{right.map((w) => tile('right', w))}</ul>
      </div>
    </section>
  )
}
