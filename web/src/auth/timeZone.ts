import { api, type CurrentUser } from '../api/client'

/** The IANA zone this browser runs in, or null where it cannot say. */
export function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    return null
  }
}

/**
 * Tells the server the learner's zone when it differs from the one on the account, so the daily
 * streak's days and reminders follow them. Best-effort: the next visit tries again.
 */
export async function syncTimeZone(user: CurrentUser): Promise<void> {
  const zone = browserTimeZone()

  if (!zone || zone === user.timeZone) {
    return
  }

  try {
    await api.setTimeZone(zone)
  } catch {
    // The streak keeps counting in the old zone until a later visit gets through.
  }
}
