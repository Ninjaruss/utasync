import { beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { PlayerView } from '../../src/player/PlayerView'
import { usePlayerStore } from '../../src/player/PlayerStore'
import { useLyricsStore } from '../../src/lyrics/LyricsStore'
import { useSettingsStore } from '../../src/settings/SettingsStore'
import { db } from '../../src/core/db/schema'
import { LYRICS_ENRICHMENT_VERSION } from '../../src/lyrics/lyricsEnrichment'

const audio = vi.hoisted(() => ({ seek: vi.fn(), play: vi.fn(), pause: vi.fn(), tick: (_position: number) => {} }))
vi.mock('../../src/core/opfs/audio', () => ({ getAudioFile: vi.fn(async () => new File([], 'test.mp3')) }))
vi.mock('../../src/player/AudioEngine', () => ({ AudioEngine: class {
  duration = 20; position = 2
  seek = audio.seek; play = audio.play; pause = audio.pause
  async load() {} destroy() {} setRate() {} setVolume() {}
  onTimeUpdate(callback: (position: number) => void) { audio.tick = callback }
  onEnd() {}
} }))
vi.mock('../../src/language/japanese/wordLookup', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/language/japanese/wordLookup')>(),
  lookupWord: vi.fn(async () => ({ headword: '雪', reading: 'ゆき', pos: '名詞', glosses: ['snow'], dictionaryAvailable: true })),
}))
const lines = [
  { original: '雪', translation: '', reading: 'yuki', startTime: 1, endTime: 5, tokens: [{ surface: '雪', reading: 'ユキ', pos: '名詞', startIndex: 0, endIndex: 1 }] },
  { original: '雨', translation: '', reading: 'ame', startTime: 6, endTime: 10, tokens: [{ surface: '雨', reading: 'アメ', pos: '名詞', startIndex: 0, endIndex: 1 }] },
]
beforeEach(async () => {
  vi.clearAllMocks()
  usePlayerStore.setState({ currentSongId: null, playbackState: 'idle', position: 0, duration: 0, abLoop: { a: null, b: null }, armingAB: null })
  useLyricsStore.setState({ lines: [], activeLine: -1, selectedLine: null, clozeMode: false, furiganaMode: 'none', showTranslation: false })
  useSettingsStore.setState({ tapLookupEnabled: true })
  await db.songs.clear()
  await db.songs.put({ id: 'study', title: 'Synthetic study', artist: 'Test', sources: [], audioStoredPath: 'study.mp3', createdAt: new Date(), lyrics: { lines, sourceLanguage: 'ja', translationLanguage: 'en', alignmentMode: 'manual', enrichmentVersion: LYRICS_ENRICHMENT_VERSION } })
})
async function open(playbackState: 'paused' | 'playing') {
  render(<PlayerView songId="study" onBack={vi.fn()} />)
  await waitFor(() => expect(usePlayerStore.getState().duration).toBe(20))
  act(() => { audio.tick(2); usePlayerStore.setState({ playbackState, abLoop: { a: 1, b: 10 } }) })
  audio.seek.mockClear()
  fireEvent.click(screen.getByRole('button', { name: 'Look up 雪', exact: true }))
  return await screen.findByRole('dialog', { name: 'Dictionary entry for 雪' })
}
describe('word study playback transitions', () => {
  it('pauses without seeking or clearing loops, holds the line through a final tick, and resumes explicitly', async () => {
    const dialog = await open('playing')
    expect(audio.pause).toHaveBeenCalledOnce()
    expect(audio.seek).not.toHaveBeenCalled()
    expect(usePlayerStore.getState()).toMatchObject({ playbackState: 'paused', position: 2, abLoop: { a: 1, b: 10 } })
    act(() => audio.tick(6.1)) // A final player tick must not move the chosen study line.
    expect(screen.getByText('Studying this line').closest('[data-line-index]')).toHaveAttribute('data-line-index', '0')
    expect(screen.getByRole('button', { name: 'Look up 雪', exact: true })).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Resume song' }))
    expect(screen.queryByRole('dialog', { name: 'Dictionary entry for 雪' })).toBeNull()
    expect(audio.play).toHaveBeenCalledOnce()
    expect(usePlayerStore.getState().playbackState).toBe('playing')
  })
  it.each(['close', 'escape', 'outside'] as const)('%s dismissal leaves playback paused', async exit => {
    const dialog = await open('playing')
    if (exit === 'close') fireEvent.click(within(dialog).getByRole('button', { name: 'Close', exact: true }))
    if (exit === 'escape') fireEvent.keyDown(document, { key: 'Escape' })
    if (exit === 'outside') {
      fireEvent.pointerDown(document.body)
      fireEvent.click(document.body) // Complete the gesture consumed by the outside-click guard.
    }
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Dictionary entry for 雪' })).toBeNull())
    expect(usePlayerStore.getState().playbackState).toBe('paused')
    expect(audio.play).not.toHaveBeenCalled()
  })
  it('does not offer automatic resumption for a song that was already paused', async () => {
    const dialog = await open('paused')
    expect(audio.pause).not.toHaveBeenCalled()
    expect(within(dialog).queryByRole('button', { name: 'Resume song' })).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close', exact: true }))
    expect(usePlayerStore.getState().playbackState).toBe('paused')
    expect(audio.play).not.toHaveBeenCalled()
  })
  it('closes stale study content when words change and does not resurrect it on undo', async () => {
    await open('playing')
    act(() => useLyricsStore.getState().setLines([{ ...lines[0], original: 'Changed words' }, lines[1]]))
    expect(screen.queryByRole('dialog', { name: 'Dictionary entry for 雪' })).toBeNull()
    act(() => useLyricsStore.getState().setLines(lines))
    expect(screen.queryByRole('dialog', { name: 'Dictionary entry for 雪' })).toBeNull()
    expect(audio.play).not.toHaveBeenCalled()
  })
  it('does not carry a study popup or resume action into another song', async () => {
    const original = await db.songs.get('study')
    await db.songs.put({ ...original!, id: 'other', title: 'Other synthetic song' })
    const { rerender } = render(<PlayerView songId="study" onBack={vi.fn()} />)
    await waitFor(() => expect(usePlayerStore.getState().duration).toBe(20))
    act(() => { audio.tick(2); usePlayerStore.setState({ playbackState: 'playing' }) })
    fireEvent.click(screen.getByRole('button', { name: 'Look up 雪', exact: true }))
    await screen.findByRole('dialog', { name: 'Dictionary entry for 雪' })
    rerender(<PlayerView songId="other" onBack={vi.fn()} />)
    await screen.findByText('Other synthetic song')
    expect(screen.queryByRole('dialog', { name: 'Dictionary entry for 雪' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Resume song' })).toBeNull()
    expect(audio.play).not.toHaveBeenCalled()
  })
  it('supports study on a manually selected untimed lyric without seeking', async () => {
    await db.songs.update('study', { 'lyrics.lines': [{ ...lines[0], startTime: 0, endTime: 0 }, lines[1]] })
    render(<PlayerView songId="study" onBack={vi.fn()} />)
    await waitFor(() => expect(usePlayerStore.getState().duration).toBe(20))
    act(() => { audio.tick(2); usePlayerStore.setState({ playbackState: 'paused' }) })
    fireEvent.click(screen.getByRole('button', { name: 'Select untimed lyric: 雪', exact: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Look up 雪', exact: true }))
    await screen.findByRole('dialog', { name: 'Dictionary entry for 雪' })
    expect(useLyricsStore.getState()).toMatchObject({ selectedLine: 0, activeLine: -1 })
    expect(audio.seek).not.toHaveBeenCalled()
    expect(audio.play).not.toHaveBeenCalled()
  })
})
