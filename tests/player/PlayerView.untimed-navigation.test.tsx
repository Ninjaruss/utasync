import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PlayerView } from '../../src/player/PlayerView'
import { usePlayerStore } from '../../src/player/PlayerStore'
import { useLyricsStore } from '../../src/lyrics/LyricsStore'
import { db } from '../../src/core/db/schema'
import type { TimedLine } from '../../src/core/types'

const audio = vi.hoisted(() => ({ seek: vi.fn(), play: vi.fn(), pause: vi.fn(), tick: (_pos: number) => {} }))
vi.mock('../../src/core/opfs/audio', () => ({ getAudioFile: vi.fn(async () => new File([], 'test.mp3')) }))
vi.mock('../../src/player/AudioEngine', () => ({ AudioEngine: class {
  duration = 20; position = 3
  seek = audio.seek; play = audio.play; pause = audio.pause
  async load() {} destroy() {} setRate() {} setVolume() {}
  onTimeUpdate(callback: (position: number) => void) { audio.tick = callback }
  onEnd() {}
} }))
const lines: TimedLine[] = [
  { original: 'First', translation: '', startTime: 2, endTime: 4 },
  { original: 'Untimed A', translation: '', startTime: 0, endTime: 0 },
  { original: 'Untimed B', translation: '', startTime: 0, endTime: 0 },
  { original: 'Last', translation: '', startTime: 8, endTime: 10 },
]
beforeEach(async () => {
  vi.clearAllMocks()
  usePlayerStore.setState({ currentSongId: null, position: 0, duration: 0, playbackState: 'idle', abLoop: { a: null, b: null }, armingAB: null })
  useLyricsStore.setState({ lines: [], activeLine: -1, selectedLine: null, clozeMode: false })
  await db.songs.clear()
  await db.songs.put({ id: 'test', title: 'Synthetic', artist: 'Test', audioStoredPath: 'test.mp3', sources: [], createdAt: new Date(), lyrics: { lines, sourceLanguage: 'en', translationLanguage: 'en', alignmentMode: 'manual' } })
})
afterEach(() => act(() => useLyricsStore.setState({ selectedLine: null })))
async function open() {
  render(<PlayerView songId="test" onBack={vi.fn()} />)
  await screen.findByText('Untimed A')
  await waitFor(() => expect(usePlayerStore.getState().duration).toBe(20))
  act(() => audio.tick(3))
  audio.seek.mockClear()
}
function swipe() {
  const region = screen.getByRole('region', { name: 'Lyrics' })
  fireEvent.touchStart(region, { touches: [{ identifier: 1, clientX: 250, clientY: 100 }] })
  fireEvent.touchEnd(region, { touches: [], changedTouches: [{ identifier: 1, clientX: 100, clientY: 100 }] })
}
describe('untimed navigation', () => {
  it.each(['playing', 'paused'] as const)('keeps position and loops while browsing with playback %s', async (playbackState) => {
    await open()
    act(() => usePlayerStore.setState({ playbackState, abLoop: { a: 2, b: 4 } }))
    fireEvent.click(screen.getByRole('button', { name: 'Select untimed lyric: Untimed A' }))
    expect(useLyricsStore.getState().selectedLine).toBe(1)
    expect(usePlayerStore.getState()).toMatchObject({ position: 3, playbackState, abLoop: { a: 2, b: 4 } })
    expect(audio.seek).not.toHaveBeenCalled()
    swipe()
    expect(useLyricsStore.getState().selectedLine).toBe(2)
    expect(audio.seek).not.toHaveBeenCalled()
    act(() => audio.tick(2.1)) // A loop wraps while the reader stays on their selected words.
    expect(useLyricsStore.getState().selectedLine).toBe(2)
    const selected = screen.getByText('Untimed B').closest('[data-line-index]')!
    expect(selected).toHaveAttribute('data-selected', 'true')
    expect(selected).not.toHaveAttribute('aria-current')
    expect(screen.getByText('First').closest('[data-line-index]')).toHaveAttribute('aria-current', 'true')
    expect(audio.play).not.toHaveBeenCalled()
    expect(audio.pause).not.toHaveBeenCalled()
  })
  it('browses a wholly untimed sheet without seeking or marking a lyric current', async () => {
    await db.songs.update('test', { 'lyrics.lines': lines.map(l => ({ ...l, startTime: 0, endTime: 0 })) })
    await open()
    swipe()
    expect(useLyricsStore.getState()).toMatchObject({ selectedLine: 0, activeLine: -1 })
    swipe()
    expect(useLyricsStore.getState().selectedLine).toBe(1)
    expect(usePlayerStore.getState().position).toBe(3)
    expect(document.querySelector('[aria-current="true"]')).toBeNull()
    expect(audio.seek).not.toHaveBeenCalled()
  })
  it('resumes timed navigation from the manual cursor and clears selection on transport seeks', async () => {
    await open()
    fireEvent.click(screen.getByText('Untimed B'))
    swipe()
    expect(audio.seek.mock.calls.at(-1)?.[0]).toBeCloseTo(7.82)
    expect(useLyricsStore.getState().selectedLine).toBeNull()
    fireEvent.click(screen.getByText('Untimed A'))
    fireEvent.click(screen.getByRole('button', { name: 'Forward 5 seconds' }))
    expect(useLyricsStore.getState().selectedLine).toBeNull()
  })
  it('lets the user return to the current line without seeking', async () => {
    await open()
    fireEvent.click(screen.getByText('Untimed A'))
    fireEvent.click(screen.getByRole('button', { name: /jump to current line/i }))
    expect(useLyricsStore.getState().selectedLine).toBeNull()
    expect(audio.seek).not.toHaveBeenCalled()
  })
  it('uses playback position for next/previous inside a gap', async () => {
    await open()
    act(() => audio.tick(6))
    fireEvent.keyDown(window, { key: 'ArrowDown' })
    expect(audio.seek.mock.calls.at(-1)?.[0]).toBeCloseTo(7.82)
    act(() => audio.tick(6))
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(audio.seek.mock.calls.at(-1)?.[0]).toBeCloseTo(1.82)
  })
  it('rejects an untimed loop endpoint without replacing existing points', async () => {
    await open()
    act(() => usePlayerStore.setState({ abLoop: { a: 2, b: null }, armingAB: 'b' }))
    fireEvent.click(screen.getByRole('button', { name: 'Set loop point B at Untimed A' }))
    expect(usePlayerStore.getState()).toMatchObject({ abLoop: { a: 2, b: null }, armingAB: 'b', position: 3 })
    expect(audio.seek).not.toHaveBeenCalled()
  })
})
