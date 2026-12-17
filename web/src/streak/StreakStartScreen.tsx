import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Streak, type TrainingStarted } from '../api/client'
import './StreakStartScreen.css'

interface Props {
  onStart: (started: TrainingStarted) => void
  onBack: () => void
}

/**
 * Where the streak's button leads, from the bot or the home card: straight into today's word
 * exercise. The screen itself is only seen while that loads, when there is nothing to learn, or
 * when starting failed.
 */
export function StreakStartScreen({ onStart, onBack }: Props) {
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

  const start = useCallback(async () => {
    setBusy(true)
    setError(null)

    try {
      const started = await api.startStreakSession()

      if (!mounted.current) return

      if (started) {
        onStart(started)
      } else {
        // Nothing left after all — learned or removed since the screen loaded.
        setStreak((s) => s && { ...s, wordsAvailable: false })
      }
    } catch (e) {
      if (mounted.current) setError(String(e))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }, [onStart])

  const available = streak?.wordsAvailable === true

  useEffect(() => {
    if (!available || startedItself.current) {
      return
    }

    startedItself.current = true
    // A tick later, so the effect itself sets no state.
    void Promise.resolve().then(() => start())
  }, [available, start])

  const subscribe = async () => {
    try {
      await api.setStreakSubscription(true)
      setStreak((s) => s && { ...s, subscribed: true })
    } catch (e) {
      setError(String(e))
    }
  }

  const paused = streak !== null && !streak.wordsAvailable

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

      {available && (
        <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={() => void start()}>
          Learn words
        </button>
      )}

      {(paused || error) && (
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Go home
        </button>
      )}
    </section>
  )
}
