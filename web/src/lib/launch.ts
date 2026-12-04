export type LaunchTarget = 'streak'

/**
 * Where the page was asked to open, from `?start=` — the bot's streak button uses it. Read once
 * and stripped from the address bar, so a reload does not fire it again; other parameters and
 * the hash (Telegram's launch data) stay.
 */
export function takeLaunchTarget(): LaunchTarget | null {
  const url = new URL(window.location.href)
  const start = url.searchParams.get('start')

  if (start === null) {
    return null
  }

  url.searchParams.delete('start')
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)

  return start === 'streak' ? 'streak' : null
}
