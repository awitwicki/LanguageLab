const KEY = 'training.muted'

interface Note {
  /** Hz */
  frequency: number
  /** Seconds after the sound starts. */
  at: number
}

// Quiet sine notes: a rising fifth for a right answer, a low falling third for a wrong one —
// told apart by direction, without the wrong one sounding like a buzzer.
const NOTES: Record<'correct' | 'wrong', Note[]> = {
  correct: [
    { frequency: 659.25, at: 0 },
    { frequency: 987.77, at: 0.09 },
  ],
  wrong: [
    { frequency: 311.13, at: 0 },
    { frequency: 246.94, at: 0.11 },
  ],
}

const VOLUME = 0.12
const ATTACK = 0.008
const DECAY = 0.28

let context: AudioContext | null = null
let muted = readMuted()

function readMuted(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(value: boolean) {
  muted = value

  try {
    localStorage.setItem(KEY, value ? '1' : '0')
  } catch {
    // Storage is blocked: the choice still holds until the page is reloaded.
  }
}

/** Call it from the click or key press itself: browsers keep audio locked until a user gesture. */
export function playAnswerSound(isCorrect: boolean) {
  if (muted || typeof AudioContext === 'undefined') {
    return
  }

  // A sound is a nicety: whatever goes wrong with it must not break answering.
  try {
    context ??= new AudioContext()
    const ctx = context
    const notes = NOTES[isCorrect ? 'correct' : 'wrong']

    if (ctx.state === 'running') {
      schedule(ctx, notes)
    } else {
      // Not started yet, or suspended by the phone while the app was in the background.
      ctx.resume().then(
        () => schedule(ctx, notes),
        () => {},
      )
    }
  } catch {
    // No audio device, or too many contexts: stay silent.
  }
}

function schedule(ctx: AudioContext, notes: Note[]) {
  for (const { frequency, at } of notes) {
    const start = ctx.currentTime + at
    const end = start + ATTACK + DECAY
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()

    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    // The ramps keep the note from clicking at either end.
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(VOLUME, start + ATTACK)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)

    oscillator.connect(gain).connect(ctx.destination)
    oscillator.start(start)
    oscillator.stop(end)
  }
}
