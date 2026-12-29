import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSendQueue, RetryDelayMs, TimeoutMs } from './sendQueue'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createSendQueue', () => {
  it('sends side by side, not one after another', async () => {
    const queue = createSendQueue()
    const first = vi.fn(() => new Promise(() => {}))
    const second = vi.fn(async () => {})

    queue.add(first)
    queue.add(second)

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('retries a failure by itself, and flush waits for that', async () => {
    const queue = createSendQueue()
    const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(null)
    queue.add(send)

    const flushed = queue.flush()
    await vi.advanceTimersByTimeAsync(RetryDelayMs)
    await flushed

    expect(send).toHaveBeenCalledTimes(2)
    await queue.flush()
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('keeps what failed twice: flush rejects, and the next flush sends it again', async () => {
    const queue = createSendQueue()
    const send = vi.fn().mockRejectedValue(new Error('offline'))
    queue.add(send)

    const flushed = expect(queue.flush()).rejects.toThrow('offline')
    await vi.advanceTimersByTimeAsync(RetryDelayMs)
    await flushed

    send.mockResolvedValue(null)
    await queue.flush()
    expect(send).toHaveBeenCalledTimes(3)
  })

  it('a later send takes the failed ones along', async () => {
    const queue = createSendQueue()
    const failed = vi.fn().mockRejectedValue(new Error('offline'))
    queue.add(failed)
    await vi.advanceTimersByTimeAsync(RetryDelayMs)
    expect(failed).toHaveBeenCalledTimes(2)

    failed.mockResolvedValue(null)
    queue.add(async () => {})
    expect(failed).toHaveBeenCalledTimes(3)
  })

  it('a request that never answers is sent again', async () => {
    const queue = createSendQueue()
    const send = vi.fn().mockReturnValueOnce(new Promise(() => {})).mockResolvedValue(null)
    queue.add(send)

    const flushed = queue.flush()
    await vi.advanceTimersByTimeAsync(TimeoutMs + RetryDelayMs)
    await flushed

    expect(send).toHaveBeenCalledTimes(2)
  })
})
