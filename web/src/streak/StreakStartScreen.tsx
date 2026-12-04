import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type DrillQuery, type Streak, type TrainingStarted } from '../api/client'
import './StreakStartScreen.css'

interface Props {
  onStartWords: (started: TrainingStarted) => void
  onStartVerbs: (query: DrillQuery, title: string) => void
  onBack: () => void
}

type Exercise = 'words' | 'verbs'

/**
 * Where the streak's button leads, from the bot or the home card: words or irregular verbs, and
 * straight into the exercise. With only one of them available there is nothing to choose, so it
 * starts by itself.
 */
export function StreakStartScreen({ onStartWords, onStartVerbs, onBack }: Props) {
  const [streak, setStreak] = useState<Streak | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // One automatic start per visit, StrictMode's second effect run included.
  const startedItself = useRef(false)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true

    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let live = true

    api
      .getStreak()
      .then((s) => {
        if (live) setStreak(s)
      })
      .catch((e) => {
        if (live) setError(String(e))
      })

    return () => {
      live = false
    }
  }, [])

  const start = useCallback(
    async (exercise: Exercise) => {
      setBusy(true)
      setError(null)

      try {
        if (exercise === 'words') {
          const started = await api.startStreakSession()

          if (!mounted.current) return

          if (started) {
            onStartWords(started)
          } else {
            // Nothing left after all — learned or removed since the screen loaded.
            setStreak((s) => s && { ...s, wordsAvailable: false })
          }
        } else {
          const { stages } = await api.getVerbsProgress()
          // The first stage with something left; with all passed, the last one offers a free run.
          const stage = stages.find((s) => s.passed < s.total) ?? stages[stages.length - 1]

          if (mounted.current) onStartVerbs({ mode: 'batch', group: stage.group }, stage.title)
        }
      } catch (e) {
        if (mounted.current) setError(String(e))
      } finally {
        if (mounted.current) setBusy(false)
      }
    },
    [onStartWords, onStartVerbs],
  )

  const only: Exercise | null =
    streak && streak.wordsAvailable !== streak.verbsAvailable ? (streak.wordsAvailable ? 'words' : 'verbs') : null

  useEffect(() => {
    if (only === null || startedItself.current) {
      return
    }

    startedItself.current = true
    // A tick later, so the effect itself sets no state.
    void Promise.resolve().then(() => start(only))
  }, [only, start])

  const subscribe = async () => {
    try {
      await api.setStreakSubscription(true)
      setStreak((s) => s && { ...s, subscribed: true })
    } catch (e) {
      setError(String(e))
    }
  }

  const paused = streak !== null && !streak.wordsAvailable && !streak.verbsAvailable

  return (
    <section className="streak-start">
      <h1 className="large-title">Daily streak</h1>

      {error && <p className="error">{error}</p>}
      {!streak && !error && <p className="footnote">Loading…</p>}

      {streak && !streak.subscribed && (
        <button type="button" className="btn btn-quiet" onClick={() => void subscribe()}>
          Turn streak on
        </button>
      )}

      {paused && <p>Your streak is paused — there is nothing to learn right now.</p>}

      {streak && !paused && (
        <div className="streak-choices">
          {streak.wordsAvailable && (
            <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={() => void start('words')}>
              Learn words
            </button>
          )}
          {streak.verbsAvailable && (
            <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={() => void start('verbs')}>
              Practise irregular verbs
            </button>
          )}
        </div>
      )}

      {(paused || error) && (
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Go home
        </button>
      )}
    </section>
  )
}
