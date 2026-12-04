import type { Streak } from '../api/client'

/** The home card's one line about where the streak stands today. */
export function streakStatusLine(streak: Streak): string {
  const today = streak.days[streak.days.length - 1]?.status
  const yesterday = streak.days[streak.days.length - 2]?.status

  if (today === 'done') return 'Done for today'
  if (yesterday === 'open') return 'Yesterday is still open — until 12:00'
  if (today === 'paused' || (!streak.wordsAvailable && !streak.verbsAvailable)) return 'Paused — nothing to learn'

  return 'Today is still open'
}
