import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useLyricsStore } from '../../src/lyrics/LyricsStore'

describe('LyricsStore display prefs', () => {
  beforeEach(() => {
    useLyricsStore.setState({
      showTranslation: true,
      lyricsLayout: 'stacked',
    })
  })

  it('resets lyricsLayout to stacked when translation is turned off', () => {
    useLyricsStore.setState({ lyricsLayout: 'sideBySide' })
    useLyricsStore.getState().setShowTranslation(false)
    expect(useLyricsStore.getState().showTranslation).toBe(false)
    expect(useLyricsStore.getState().lyricsLayout).toBe('stacked')
  })

  it('preserves side-by-side layout when translation stays on', () => {
    useLyricsStore.setState({ lyricsLayout: 'sideBySide' })
    useLyricsStore.getState().setShowTranslation(true)
    expect(useLyricsStore.getState().lyricsLayout).toBe('sideBySide')
  })
})

describe('manual lyric selection', () => {
  const line = { original: 'Untimed', translation: '', startTime: 0, endTime: 0 }
  afterEach(() => useLyricsStore.setState({ selectedLine: null }))
  it('survives playback ticks and enrichment without claiming to be current', () => {
    useLyricsStore.getState().setLines([line])
    useLyricsStore.setState({ selectedLine: 0 })
    useLyricsStore.getState().syncPosition(12)
    expect(useLyricsStore.getState()).toMatchObject({ selectedLine: 0, activeLine: -1 })
    useLyricsStore.getState().setLines([{ ...line, reading: 'reading' }])
    expect(useLyricsStore.getState().selectedLine).toBe(0)
  })
  it('resets when text, timing or order changes', () => {
    for (const replacement of [{ ...line, original: 'Different' }, { ...line, startTime: 3 }]) {
      useLyricsStore.getState().setLines([line])
      useLyricsStore.setState({ selectedLine: 0 })
      useLyricsStore.getState().setLines([replacement])
      expect(useLyricsStore.getState().selectedLine).toBeNull()
    }
  })
})
