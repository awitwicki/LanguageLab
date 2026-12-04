import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from '../api/client'
import { syncTimeZone } from './timeZone'

const apiMock = vi.hoisted(() => ({ setTimeZone: vi.fn() }))
vi.mock('../api/client', () => ({ api: apiMock }))

const user = (timeZone: string | null) => ({ id: 1, timeZone }) as CurrentUser

function browserReports(timeZone: string | undefined) {
  vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
    resolvedOptions: () => ({ timeZone }),
  } as unknown as Intl.DateTimeFormat)
}

beforeEach(() => {
  vi.clearAllMocks()
  apiMock.setTimeZone.mockResolvedValue(undefined)
})

afterEach(() => vi.restoreAllMocks())

describe('syncTimeZone', () => {
  it('puts the browser zone when the account has none', async () => {
    browserReports('Europe/Warsaw')

    await syncTimeZone(user(null))

    expect(apiMock.setTimeZone).toHaveBeenCalledWith('Europe/Warsaw')
  })

  it('puts it when the account has a different one', async () => {
    browserReports('Europe/Kyiv')

    await syncTimeZone(user('Europe/Warsaw'))

    expect(apiMock.setTimeZone).toHaveBeenCalledWith('Europe/Kyiv')
  })

  it('does nothing when they match', async () => {
    browserReports('Europe/Warsaw')

    await syncTimeZone(user('Europe/Warsaw'))

    expect(apiMock.setTimeZone).not.toHaveBeenCalled()
  })

  it('does nothing when the browser reports no zone', async () => {
    browserReports(undefined)

    await syncTimeZone(user(null))

    expect(apiMock.setTimeZone).not.toHaveBeenCalled()
  })

  it('swallows a failed request', async () => {
    browserReports('Europe/Warsaw')
    apiMock.setTimeZone.mockRejectedValue(new Error('offline'))

    await expect(syncTimeZone(user(null))).resolves.toBeUndefined()
  })
})
