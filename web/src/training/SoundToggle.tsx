import { useState } from 'react'
import { isMuted, setMuted } from './answerSound'
import './SoundToggle.css'

/** The speaker in the corner of an exercise: turns the answer sounds off and on, remembered on this device. */
export function SoundToggle() {
  const [muted, setMutedState] = useState(isMuted)
  const label = muted ? 'Turn sound on' : 'Mute sound'

  const toggle = () => {
    setMuted(!muted)
    setMutedState(!muted)
  }

  return (
    <button type="button" className="btn btn-quiet sound-toggle" aria-label={label} title={label} onClick={toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
        {muted ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />}
      </svg>
    </button>
  )
}
