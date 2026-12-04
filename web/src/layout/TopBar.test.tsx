import { describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from '../api/client'
import { appVersion } from '../lib/version'
import { click, render } from '../test/render'
import type { AppMode } from './mode'
import { TopBar } from './TopBar'

const user: CurrentUser = { id: 1, telegramUserId: 1, displayName: 'Ada', username: null, photoUrl: null, role: 'user',
  language: 'uk', suggestedLanguage: null, verbsWordCount: null, grammarGoal: 'A1', timeZone: null }

function topBar(mode: AppMode | null, onSelectMode: (mode: AppMode) => void = () => {}, who: CurrentUser = user) {
  return (
    <TopBar
      user={who}
      mode={mode}
      onSelectMode={onSelectMode}
      onHome={() => {}}
      onAdmin={() => {}}
      onLanguage={() => {}}
      languageName="Українська"
      onSignOut={() => {}}
      onDeleteAccount={() => Promise.resolve()}
    />
  )
}

function tabs(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLButtonElement>('.mode-tab')]
}

describe('TopBar — brand', () => {
  it('shows the build version next to the app name', async () => {
    const { container } = await render(topBar(null))

    const version = container.querySelector('.brand .brand-version')
    expect(version?.textContent).toBe(appVersion)
    // The number comes from Directory.Build.props; TeamCity appends a fourth part.
    expect(appVersion).toMatch(/^\d+\.\d+\.\d+(\.\d+)?$/)
  })
})

describe('TopBar — mode tabs', () => {
  it('offers the five modes in order and marks the current one', async () => {
    const { container } = await render(topBar('pronunciation'))

    expect(tabs(container).map((t) => t.textContent)).toEqual([
      'Words',
      'Reading',
      'Pronunciation',
      'Irregular verbs',
      'Grammar',
    ])
    expect(tabs(container).map((t) => t.getAttribute('aria-current'))).toEqual([null, null, 'page', null, null])
  })

  it('marks no tab when the screen belongs to no mode', async () => {
    const { container } = await render(topBar(null))

    expect(tabs(container).map((t) => t.getAttribute('aria-current'))).toEqual([null, null, null, null, null])
  })

  it('reports the chosen mode', async () => {
    const onSelectMode = vi.fn()
    const { container } = await render(topBar('words', onSelectMode))

    await click(tabs(container)[3])

    expect(onSelectMode).toHaveBeenCalledWith('verbs')
  })

  // The verb catalog's translations are Ukrainian, so nobody else is offered the trainer.
  it('hides irregular verbs from a learner of another language', async () => {
    const { container } = await render(topBar('words', () => {}, { ...user, language: 'pl' }))

    expect(tabs(container).map((t) => t.textContent)).toEqual(['Words', 'Reading', 'Pronunciation', 'Grammar'])
  })
})
