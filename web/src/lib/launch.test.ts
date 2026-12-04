import { beforeEach, describe, expect, it } from 'vitest'
import { takeLaunchTarget } from './launch'

const open = (url: string) => window.history.replaceState({}, '', url)

beforeEach(() => open('/'))

describe('takeLaunchTarget', () => {
  it('returns streak for ?start=streak and strips it', () => {
    open('/?start=streak')

    expect(takeLaunchTarget()).toBe('streak')
    expect(window.location.search).toBe('')
    expect(takeLaunchTarget()).toBeNull()
  })

  // Telegram hands the Mini App its launch parameters in the hash; they must survive.
  it('keeps other parameters and the hash', () => {
    open('/?x=1&start=streak#tgWebAppData=abc%3D1')

    expect(takeLaunchTarget()).toBe('streak')
    expect(window.location.search).toBe('?x=1')
    expect(window.location.hash).toBe('#tgWebAppData=abc%3D1')
  })

  it('returns null for no parameter', () => {
    expect(takeLaunchTarget()).toBeNull()
  })

  it('returns null for an unknown value, and still strips it', () => {
    open('/?start=nonsense')

    expect(takeLaunchTarget()).toBeNull()
    expect(window.location.search).toBe('')
  })
})
