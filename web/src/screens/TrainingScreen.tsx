import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type BatchWord, type QuestionDto, type TrainingStarted, type TrainingSummary } from '../api/client'
import { ProgressBar } from '../components/ProgressBar'
import { formatDue, percentOf } from '../lib/format'
import { MatchRound } from '../training/MatchRound'
import { SoundToggle } from '../training/SoundToggle'
import { playAnswerSound } from '../training/answerSound'
import { isMatchDue, pickMatchWords } from '../training/matchPlan'
import { createSendQueue } from '../training/sendQueue'
import './TrainingScreen.css'

type Phase = 'cards' | 'quiz' | 'summary'

/** The verdict on the current question, worked out in the browser the moment an option is picked. */
interface Verdict {
  isCorrect: boolean
  word: string
  translation: string
}

interface Props {
  /** null for a review across every book: it starts from the home screen and goes back there. */
  dictionaryId: number | null
  dictionaryName: string
  scopeTitle: string
  chapterIds: number[] | null
  /** null for a review — then "One more batch" is not shown. */
  batchSize: number | null
  started: TrainingStarted
  onBack: () => void
}

export function TrainingScreen({ dictionaryId, dictionaryName, scopeTitle, chapterIds, batchSize, started, onBack }: Props) {
  const backLabel = dictionaryId === null ? 'Home' : dictionaryName
  // The session lives here, not in the route: "Retry mistakes" and "One more batch" start
  // a new session in place, without jumping between screens.
  const [session, setSession] = useState(started)
  // Every mode opens on the word list: a review's words may be long forgotten, and
  // Enter skips the list at once for anyone who wants pure recall.
  const [phase, setPhase] = useState<Phase>('cards')
  // The whole exercise came with the session, and the quiz walks it here: no question waits for
  // the network. `index` is also how many are answered; past the end the session is finishing.
  const [questions, setQuestions] = useState(started.questions)
  const [index, setIndex] = useState(0)
  const [sends] = useState(createSendQueue)
  const [pickedId, setPickedId] = useState<number | null>(null)
  const [answer, setAnswer] = useState<Verdict | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [summary, setSummary] = useState<TrainingSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const nextButtonRef = useRef<HTMLButtonElement>(null)
  // The warm-up: a matching round before the first question and after every fifth answer. It is
  // drawn here from the session's own words and never reaches the server (see matchPlan.ts).
  const [match, setMatch] = useState<{ words: BatchWord[]; at: number } | null>(null)
  const lastRoundAt = useRef<number | null>(null)
  const asked = useRef(new Set<number>())

  const question = questions.at(index) ?? null

  // The one place the quiz waits for the network: the grade needs every answer on the server.
  const finish = useCallback(async () => {
    setBusy(true)
    setError(null)

    try {
      await sends.flush()
      setSummary(await api.finish(session.trainingId))
      setPhase('summary')
    } catch {
      setError('Couldn’t save your answers. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }, [sends, session.trainingId])

  // Puts a question on screen, or ends the session once the queue is through.
  const show = useCallback(
    (queue: QuestionDto[], at: number) => {
      setQuestions(queue)
      setIndex(at)
      setPickedId(null)
      setAnswer(null)

      if (at >= queue.length) {
        // Do not keep the note ("won't come up again") from the previous question — it
        // referred to the quiz card, not the summary screen.
        setNotice(null)
        void finish()
        return
      }

      if (isMatchDue(at, lastRoundAt.current)) {
        lastRoundAt.current = at
        const picked = pickMatchWords(session.words, asked.current)
        setMatch(picked.length > 0 ? { words: picked, at } : null)
      }

      asked.current.add(queue[at].wordPairId)
    },
    [finish, session.words],
  )

  const restart = (nextSession: TrainingStarted) => {
    setSession(nextSession)
    setPhase('cards')
    setQuestions(nextSession.questions)
    setIndex(0)
    setPickedId(null)
    setAnswer(null)
    setNotice(null)
    setSummary(null)
    setError(null)
    setMatch(null)
    lastRoundAt.current = null
    asked.current = new Set()
  }

  const startQuiz = useCallback(() => {
    setPhase('quiz')
    show(questions, 0)
  }, [questions, show])

  // The options become disabled right after the answer, so focus falls off the chosen button
  // onto <body>; move it to "Next" — that is where the next keyboard action goes.
  useEffect(() => {
    if (answer) {
      nextButtonRef.current?.focus()
    }
  }, [answer])

  const pick = useCallback(
    (wordPairId: number) => {
      if (!question || answer) {
        return
      }

      const enToNative = question.direction === 'enToNative'
      const correctLabel = question.options.find((o) => o.wordPairId === question.wordPairId)?.label ?? ''

      // Graded right here: the question carries its own answer, and a round trip between the
      // click and the colour is exactly the delay a learner feels on a slow link.
      setNotice(null)
      setPickedId(wordPairId)
      playAnswerSound(wordPairId === question.wordPairId)
      setAnswer({
        isCorrect: wordPairId === question.wordPairId,
        word: enToNative ? question.prompt : correctLabel,
        translation: enToNative ? correctLabel : question.prompt,
      })

      // The server still records the answer — it grades the session at the end — but nothing on
      // screen waits for that. A 204 (the question was already gone) is as good as a success.
      sends.add(() => api.answer(session.trainingId, question.id, wordPairId))
    },
    [question, answer, sends, session.trainingId],
  )

  const goNext = useCallback(() => {
    if (!answer) {
      return
    }

    setNotice(null)
    show(questions, index + 1)
  }, [answer, questions, index, show])

  const markKnown = () => {
    if (!question || answer) {
      return
    }

    const { id, wordPairId, prompt, direction, options } = question
    const word = direction === 'enToNative' ? prompt : options.find((o) => o.wordPairId === wordPairId)?.label
    sends.add(() => api.markKnown(session.trainingId, id))
    setNotice(`${word} won’t come up again`)

    // The server drops every question about the word, the answered ones included; so does this.
    const isKept = (q: QuestionDto) => q.wordPairId !== wordPairId
    show(questions.filter(isKept), questions.slice(0, index).filter(isKept).length)
  }

  const retry = async () => {
    setBusy(true)
    setNotice(null)

    try {
      const nextSession = await api.retry(session.trainingId)

      if (!nextSession) {
        setNotice('No mistakes to review.')
        return
      }

      restart(nextSession)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  const anotherBatch = async () => {
    if (batchSize === null || dictionaryId === null) {
      return
    }

    setBusy(true)
    setNotice(null)

    try {
      const nextSession = await api.startNewBatch(dictionaryId, chapterIds, batchSize)

      if (!nextSession) {
        setNotice('No more words in this set.')
        return
      }

      restart(nextSession)
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // preventDefault() only when the branch actually does something — otherwise in a real browser
      // (unlike jsdom) it cancels the native Enter activation of the focused button.
      let handled = true

      if (phase === 'cards' && event.key === 'Enter') {
        startQuiz()
      } else if (phase === 'quiz' && match !== null) {
        // The question behind a round is not answerable yet.
        handled = false
      } else if (phase === 'quiz' && event.key === 'Enter' && answer) {
        goNext()
      } else if (phase === 'quiz' && !answer && event.key >= '1' && event.key <= '6') {
        const option = question?.options[Number(event.key) - 1]
        if (option) pick(option.wordPairId)
        else handled = false
      } else {
        handled = false
      }

      if (handled) {
        event.preventDefault()
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, question, answer, match, startQuiz, goNext, pick])

  return (
    <>
      <div className="training-nav">
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          ‹ {backLabel}
        </button>
        {phase === 'quiz' && question && <SoundToggle />}
      </div>

      {error && <p className="error">{error}</p>}

      {phase === 'cards' && (
        <section className="cards">
          <p className="footnote">
            {dictionaryName} · {scopeTitle}
          </p>
          <h1 className="large-title">{session.mode === 'review' ? 'Words to review' : 'New words'}</h1>
          <ol className="cards-list">
            {session.words.map((w, index) => (
              <li key={w.wordPairId} className="cards-row">
                <span className="cards-rank num">{index + 1}</span>
                <span className="cards-entry">
                  <span className="cards-word">{w.word}</span>
                  <span className="footnote">{w.translation}</span>
                </span>
              </li>
            ))}
          </ol>
          <div>
            <button type="button" className="btn btn-primary btn-lg" onClick={startQuiz}>
              Start quiz <kbd>Enter</kbd>
            </button>
          </div>
        </section>
      )}

      {phase === 'quiz' && question && match && (
        <MatchRound key={match.at} words={match.words} onDone={() => setMatch(null)} />
      )}

      {phase === 'quiz' && question && !match && (
        <>
          {notice && <p className="footnote quiz-notice">{notice}</p>}

          <div className="quiz-card">
            {/* Progress sits inside the card, on one line: a header card of its own pushed the
                options off a phone's screen. */}
            <div className="quiz-progress">
              <p className="quiz-counts num" aria-live="polite">
                Question {index + 1} of {questions.length}
              </p>
              <p className="quiz-percent num">{percentOf(index, questions.length)}%</p>
              <ProgressBar sorted={index} total={questions.length} showLabel={false} />
            </div>

            <p key={question.id} className="quiz-prompt">
              {question.prompt}
            </p>

            <div className="options">
              {question.options.map((option, optionIndex) => {
                const isCorrect = answer !== null && option.wordPairId === question.wordPairId
                const isWrong = answer !== null && option.wordPairId === pickedId && !answer.isCorrect
                const state = isCorrect ? ' is-correct' : isWrong ? ' is-wrong' : ''

                return (
                  <button
                    key={option.wordPairId}
                    type="button"
                    className={`btn btn-secondary option${state}`}
                    disabled={answer !== null}
                    onClick={() => pick(option.wordPairId)}
                  >
                    <kbd>{optionIndex + 1}</kbd>
                    <span className="option-label">{option.label}</span>
                  </button>
                )
              })}
            </div>

            {answer ? (
              <>
                <p className={`quiz-result${answer.isCorrect ? ' is-correct' : ' is-wrong'}`} aria-live="polite">
                  {answer.isCorrect ? 'Correct' : `${answer.word} — ${answer.translation}`}
                </p>
                <div className="quiz-actions">
                  <button
                    ref={nextButtonRef}
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={goNext}
                  >
                    Next <kbd>Enter</kbd>
                  </button>
                </div>
              </>
            ) : (
              <div className="quiz-actions">
                <button type="button" className="btn btn-quiet" onClick={markKnown}>
                  I know this word
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {phase === 'quiz' &&
        !question &&
        (busy ? (
          <p className="footnote">Saving your answers…</p>
        ) : (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => void finish()}>
            Try again
          </button>
        ))}

      {phase === 'summary' && summary && (
        <section className="summary">
          <p className="footnote">
            {dictionaryName} · {scopeTitle}
          </p>

          {summary.total === 0 ? (
            <h1 className="large-title">No questions left</h1>
          ) : (
            <>
              <h1 className="large-title summary-score num">
                {summary.correct} of {summary.total} · {percentOf(summary.correct, summary.total)}%
              </h1>
              <p className={`summary-badge${summary.passed ? ' pass' : ' fail'}`}>
                {summary.passed ? 'Passed' : 'Not passed'}
              </p>

              <ul className="summary-table">
                {[...summary.words]
                  .sort((a, b) => {
                    const cleanA = a.correct === a.total ? 0 : 1
                    const cleanB = b.correct === b.total ? 0 : 1
                    return cleanA - cleanB || a.word.localeCompare(b.word, 'en')
                  })
                  .map((w) => (
                    <li key={w.word} className={`summary-row${w.correct === w.total ? ' clean' : ''}`}>
                      <span className="summary-word">{w.word}</span>
                      <span className="summary-translation">{w.translation}</span>
                      <span className="summary-score-cell num">{w.correct === w.total ? '' : `${w.correct}/${w.total}`}</span>
                      <span className="summary-box num">box {w.box}</span>
                      <span className="summary-due num">{formatDue(w.dueAt, w.isLearned, new Date())}</span>
                    </li>
                  ))}
              </ul>
            </>
          )}

          {notice && <p className="footnote">{notice}</p>}

          <div className="summary-actions">
            {summary.words.some((w) => w.correct < w.total) && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={retry}>
                Review mistakes
              </button>
            )}
            {batchSize !== null && (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={anotherBatch}>
                Another batch
              </button>
            )}
            <button type="button" className="btn btn-quiet" onClick={onBack}>
              {dictionaryId === null ? 'Back home' : 'Back to dictionary'}
            </button>
          </div>
        </section>
      )}
    </>
  )
}
