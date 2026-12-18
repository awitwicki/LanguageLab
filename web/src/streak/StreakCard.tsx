import { useCallback, useEffect, useState } from 'react'
import { api, type Streak, type StreakDayStatus } from '../api/client'
import { formatInt, plural } from '../lib/format'
import { streakStatusLine } from './streakStatus'
import './StreakCard.css'

interface Props {
  onStart: () => void
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const STATUS_NAMES: Record<StreakDayStatus, string> = {
  none: 'not counted',
  done: 'done',
  paused: 'paused',
  missed: 'missed',
  open: 'open',
}

/**
 * The daily streak on the home screen: the run, the last fourteen days as a chain, and the way
 * into today's exercise. Best-effort like the screen's other blocks — without an answer from the
 * server there is no card.
 */
export function StreakCard({ onStart }: Props) {
  const [streak, setStreak] = useState<Streak | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(() => api.getStreak(), [])

  useEffect(() => {
    let cancelled = false

    load()
      .then((s) => {
        if (!cancelled) setStreak(s)
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [load])

  const setSubscribed = async (subscribed: boolean) => {
    setBusy(true)
    setNotice(null)

    try {
      await api.setStreakSubscription(subscribed)
      setStreak(await load())
    } catch (e) {
      setNotice(String(e))
    } finally {
      setBusy(false)
    }
  }

  if (!streak) {
    return null
  }

  if (!streak.subscribed) {
    return (
      <section className="streak-card streak-card-off">
        <p className="headline">Keep a daily streak — one exercise a day, with a reminder in Telegram</p>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void setSubscribed(true)}>
          Turn streak on
        </button>
        <p className="footnote">Reminders come from the Telegram bot; start it once so it can write to you.</p>
        {notice && <p className="error">{notice}</p>}
      </section>
    )
  }

  const today = streak.days[streak.days.length - 1]?.status
  const canStart = today !== 'done' && streak.wordsAvailable

  return (
    <section className="streak-card" aria-label="Daily streak">
      <div className="streak-head">
        <Flame lit={streak.currentRun > 0} />
        <p className="streak-run large-title num">
          {formatInt(streak.currentRun)} {plural(streak.currentRun, 'day', 'days')}
        </p>
        <p className="streak-best footnote num">Best: {formatInt(streak.bestRun)}</p>
      </div>

      <ol className="streak-days">
        {streak.days.map(({ day, status }) => (
          <DayMark key={day} day={day} status={status} />
        ))}
      </ol>

      <div className="streak-foot">
        <p className="streak-status">{streakStatusLine(streak)}</p>
        <button
          type="button"
          className="btn btn-quiet streak-off"
          aria-label="Turn streak off"
          disabled={busy}
          onClick={() => void setSubscribed(false)}
        >
          Turn off
        </button>
      </div>

      {canStart && (
        <button type="button" className="btn btn-primary streak-go" onClick={onStart}>
          Start exercise
        </button>
      )}

      {notice && <p className="error">{notice}</p>}
    </section>
  )
}

/** One day of the chain. The shape tells the status apart, not only the colour. */
function DayMark({ day, status }: { day: string; status: StreakDayStatus }) {
  // The server sends a calendar date; reading it as UTC keeps the browser's zone out of it.
  const date = new Date(`${day}T00:00:00Z`)
  const weekday = WEEKDAYS[date.getUTCDay()]
  const label = `${weekday} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}: ${STATUS_NAMES[status]}`

  return (
    <li className={`streak-day streak-day-${status}`}>
      <span className="streak-weekday" aria-hidden="true">
        {weekday[0]}
      </span>
      <span className="streak-mark" role="img" aria-label={label} title={label}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          {status === 'done' && <path d="M5.5 10.5l3 3 6-6.5" />}
          {status === 'paused' && <path d="M8 6.5v7M12 6.5v7" />}
          {status === 'missed' && <path d="M7 7l6 6M13 7l-6 6" />}
        </svg>
      </span>
    </li>
  )
}

function Flame({ lit }: { lit: boolean }) {
  return (
    <svg className={`streak-flame${lit ? ' lit' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <path
        className="streak-flame-outer"
        d="M12.6 2c.5 3.6 6.9 6.2 6.9 12.3A7.4 7.4 0 0 1 12 22a7.4 7.4 0 0 1-7.5-7.4c0-2.8 1.3-5 3.1-6.6.1 1.7.8 2.9 2 3.5C9.2 7.7 10.2 4.4 12.6 2z"
      />
      <path
        className="streak-flame-inner"
        d="M12.2 12c.4 2 3.1 3.1 3.1 5.7A3.3 3.3 0 0 1 12 21a3.3 3.3 0 0 1-3.3-3.3c0-2.3 2.7-3.2 3.5-5.7z"
      />
    </svg>
  )
}
