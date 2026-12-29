/** How long a failed request waits before its one automatic retry. */
export const RetryDelayMs = 2000
/** A request with no reply by now counts as failed: a dropped mobile connection can hang for minutes. */
export const TimeoutMs = 15_000

/** One write to the server. It must be safe to repeat: a lost reply sends it again. */
export type Send = () => Promise<unknown>

export interface SendQueue {
  /** Sends in the background, along with anything that failed earlier. */
  add: (send: Send) => void
  /** Resolves once everything has reached the server; rejects if something could not. */
  flush: () => Promise<void>
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function withTimeout(send: Send) {
  return new Promise<unknown>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The request timed out')), TimeoutMs)
    send()
      .then(resolve, reject)
      .finally(() => clearTimeout(timer))
  })
}

/**
 * A quiz's writes, sent behind the learner's back so no question waits for the network. They go
 * out side by side rather than one after another — on a slow link a sequence would pile up into
 * one long wait at the end — so they must not depend on each other's order. A write leaves the
 * queue only once the server has taken it.
 */
export function createSendQueue(): SendQueue {
  const waiting = new Set<Send>()
  const inFlight = new Map<Send, Promise<void>>()

  async function deliver(send: Send) {
    try {
      await withTimeout(send)
    } catch {
      await wait(RetryDelayMs)
      await withTimeout(send)
    }

    waiting.delete(send)
  }

  function attempt(send: Send): Promise<void> {
    let running = inFlight.get(send)

    if (!running) {
      running = deliver(send).finally(() => inFlight.delete(send))
      inFlight.set(send, running)
    }

    return running
  }

  return {
    add(send) {
      waiting.add(send)
      // A background failure is for flush() to report, not an unhandled rejection.
      waiting.forEach((s) => void attempt(s).catch(() => {}))
    },
    async flush() {
      await Promise.all([...waiting].map(attempt))
    },
  }
}
